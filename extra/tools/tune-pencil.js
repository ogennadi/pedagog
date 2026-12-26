// Retunes engine.ts's LEVEL_SETTINGS onto the target ratings with no judgement calls, so a
// retune is one command (extra/variants/engine-pencil/TUNING.md). (--help)
//
//   bun extra/tools/tune-pencil.js [--tag NAME] [--write] [--gates] [--hours H] [--simulate]
//
// Progress: a line per chunk ("[Rating PATH 12/70 | 0:41 gone | ~1:20 left in phase] ..."), and
// extra/tools/out/tune-pencil/<tag>/progress.json, rewritten at each chunk, to check from elsewhere.
//
// Rounds:
//   0. Verify the current settings. If every level passes, stop: a small engine change
//      usually needs this round only.
//   1. Rate PATH: for each depth, a few settings from weakest to strongest. Each setting plays
//      the next two of its depth, the settings one ply deeper that are expected near it, and
//      every outside player (Maia) it might score 5-95% against. Results are cached by a hash of engine.ts without LEVEL_SETTINGS,
//      so a settings-only change reuses them.
//   2. Fit one rating per player. Maia-1900 is held at 1755. Pencil-vs-Pencil games get their
//      own scale factor k: two Pencils share their evaluation, so the stronger one wins more
//      often than its rating against outside players says (k > 1).
//   3. Place each level where the PATH curve meets its target, then verify as in round 0.
//      A level that misses is moved by its error along the curve; at most --rounds times.
// Every match runs in chunks of --chunk games, each its own match.js tag, so a stop loses one
// chunk at most and the same command resumes. A match stops early once more games cannot
// change its verdict. The two sides of a match have different Skill_Seeds (match.js
// --skill-seeds K,K+48, K from the chunk), so two Pencils do not share blind spots.
// --write puts the placed settings into engine.ts, rewrites the book's pencil-ladder.json from
// the verification games, runs the course key and lists the course tests whose numbers changed.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { exitOnError, parseCli, repoRoot as root, toolsDir as here, usageError } from "./cli.js";

exitOnError("tune-pencil.js");

// ---- Profile: everything specific to Pencil. Another engine would supply its own.
const PROFILE = {
  engine: resolve(root, "engine.ts"),
  row: /^(\s*)\{ depth: (\d+), vision: +(\d+), checkVision: +(\d+) \},(\s*\/\/\s+(\d+)\b.*)$/,
  format: ([depth, vision, check]) =>
    `{ depth: ${depth}, vision: ${String(vision).padStart(2)}, checkVision: ${String(check).padStart(2)} },`,
  seeds: (chunk) => { const k = 1 + chunk % 48; return [k, k + 48]; }, // one per side; Skill_Seed runs 1..96
  slot: 9,                 // a PATH setting plays as level 9 of its copy
  levels: [2, 3, 4, 5, 6, 7, 8, 9, 10],
  target: (level) => Math.round(945 + (level - 2) * 101.25),
  // One segment per depth, weakest first within it: [vision, checkVision], each out of 97.
  // Segments overlap: a deeper search at low vision can be weaker than a shallower one at full
  // vision, and a ply adds more Elo than any one step should. A target inside two segments
  // goes to the shallower one, which plays faster (a ply costs about 9 times the time).
  path: {
    2: [[40, 25], [55, 35], [70, 45], [85, 55], [97, 65]],
    3: [[55, 35], [70, 45], [85, 60], [97, 70]],
    4: [[55, 40], [70, 50], [85, 65], [97, 80]],
    5: [[55, 40], [70, 55], [85, 70], [97, 85]],
    6: [[75, 60], [90, 75], [97, 86]],
  },
  // A first guess at a setting's rating. It only chooses which outside players and which other
  // settings a setting plays first; the games decide its rating.
  prior: ([depth, vision]) => ({ 2: 900, 3: 1150, 4: 1450, 5: 1650, 6: 1800 })[depth] + 8 * (vision - 97),
  anchors: { "maia-1900": 1755 },                   // held fixed
  outside: { "maia-1100": 1520, "maia-1500": 1690 }, // fitted; the number is only a first guess
};

// ---- Command line
const HELP = `Usage: bun extra/tools/tune-pencil.js [options]

  --tag NAME       Run name (default: the engine hash); files go to extra/tools/out/tune-pencil
  --chunk N        Games per chunk, even (default 28: two per worker)
  --games N        Most games per match (default 400)
  --tolerance E    A level passes when its gap to the next is within E of the target gap (default 30)
  --rounds N       Placement rounds after the first (default 3)
  --also P1,P2     More outside players for the weak end, as match.js names them, each with an
                   optional first guess at its rating (e.g. gaia2=800,gaia5=1100)
  --hours H        Stop starting new chunks after H hours (the same command resumes)
  --gates          Score each placed level's mistakes against people (TUNING.md step 2)
  --write          Write the placed settings into engine.ts, then run the course key
  --simulate       Play no games: a made-up strength model answers each chunk (tests this tool)
  --help           Show this help`;

const cli = parseCli(process.argv.slice(2), {
  valued: ["--tag", "--chunk", "--games", "--tolerance", "--rounds", "--also", "--hours"],
  flags: ["--gates", "--write", "--simulate"],
});
if (cli.help) { console.log(HELP); process.exit(0); }
const opt = (name, fallback) => cli.values[name] ?? fallback;
const num = (name, fallback) => {
  const n = Number(opt(name, fallback));
  if (!Number.isFinite(n) || n <= 0) throw usageError(`${name} must be a positive number`);
  return n;
};
const CHUNK = num("--chunk", 28), MAX_GAMES = num("--games", 400), TOL = num("--tolerance", 30);
const ROUNDS = num("--rounds", 3), HOURS = cli.values["--hours"] ? num("--hours") : Infinity;
if (CHUNK % 2) throw usageError("--chunk must be even");
const simulate = cli.values["--simulate"] === true;
const also = opt("--also", "").split(",").filter(Boolean);
// NAME or NAME=GUESS: a first guess at its rating picks which settings play it; the games rate it.
const outside = { ...PROFILE.outside, ...Object.fromEntries(also.map((p) => { const [name, guess] = p.split("="); return [name, Number(guess ?? 1000)]; })) };
const started = Date.now();
const outOfTime = () => (Date.now() - started) / 3.6e6 > HOURS;
/* After --hours, a phase's last results are partial: stop before they decide anything. */
function stopIfOutOfTime() {
  if (!outOfTime()) return;
  console.log("\nOut of time; run the same command to resume. Played chunks are cached.");
  process.exit(0);
}

// ---- Engine copies
const source = readFileSync(PROFILE.engine, "utf8");
const lines = source.split(/\r?\n/);
const rowAt = Object.fromEntries(lines.flatMap((l, i) => {
  const m = PROFILE.row.exec(l);
  return m ? [[Number(m[6]), i]] : [];
}));
for (const level of [1, ...PROFILE.levels]) if (rowAt[level] === undefined) throw new Error(`no LEVEL_SETTINGS row for level ${level}`);
const current = Object.fromEntries(PROFILE.levels.map((level) => {
  const m = PROFILE.row.exec(lines[rowAt[level]]);
  return [level, [Number(m[2]), Number(m[3]), Number(m[4])]];
}));
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const withoutSettings = lines.filter((_, i) => !Object.values(rowAt).includes(i)).join("\n");
const engineHash = hash(withoutSettings);
const tag = opt("--tag", engineHash);
const base = resolve(here, "out", "tune-pencil", simulate ? "simulated" : "");
const pathDir = join(base, `path-${engineHash}`), runDir = join(base, tag), copies = join(base, "engines");
for (const dir of [pathDir, runDir, copies]) mkdirSync(dir, { recursive: true });

/* engine.ts with some rows replaced: { level: settings }. Returns the copy's path. */
function engineWith(rows) {
  const out = [...lines];
  for (const [level, settings] of Object.entries(rows)) {
    const m = PROFILE.row.exec(out[rowAt[level]]);
    out[rowAt[level]] = m[1] + PROFILE.format(settings) + m[5];
  }
  const text = out.join("\n");
  const file = join(copies, `p-${hash(text)}.ts`);
  if (!existsSync(file)) writeFileSync(file, text);
  return file;
}
const key = (s) => s.join("-");

// ---- Matches
/* A player in a match: a Pencil setting at a level of a copy, or an outside engine by match.js's name. */
const pencil = (level, settings, name) => ({ kind: "pencil", level, settings, name });
const other = (name) => ({ kind: "other", name });

/* One chunk of games. Returns { wins, losses, draws } from a's side. */
function playChunk(a, b, games, chunk, dir, chunkTag) {
  const seed = 1000 + chunk;
  const file = join(dir, `${chunkTag}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  let result;
  if (simulate) result = simulated(a, b, games, seed);
  else {
    // Side a uses --engine, side b --previous-engine: prev:Ln.
    const args = [resolve(here, "match.js")];
    const engineA = a.kind === "pencil" ? engineWith({ [a.level]: a.settings }) : undefined;
    const engineB = b.kind === "pencil" ? engineWith({ [b.level]: b.settings }) : undefined;
    args.push(a.kind === "pencil" ? `L${a.level}` : a.name, b.kind === "pencil" ? `prev:L${b.level}` : b.name, String(games));
    if (engineA) args.push("--engine", engineA);
    if (engineB) args.push("--previous-engine", engineB);
    args.push("--seed", String(seed), "--skill-seeds", PROFILE.seeds(chunk).join(","), "--concurrency", "14",
      "--out", dir, "--tag", chunkTag, "--force");
    const env = { ...process.env };
    env.CUTECHESS_CLI ??= "C:\\Program Files\\cutechess\\cutechess-cli.exe";
    env.MAIA_DIR ??= "C:\\Program Files\\Maia";
    env.LC0 ??= "C:\\Program Files\\Maia\\lc0.exe";
    const run = Bun.spawnSync(["bun", ...args], { env, stdout: "ignore", stderr: "inherit" });
    if (run.exitCode !== 0) throw new Error(`match.js failed for ${chunkTag}`);
    const r = JSON.parse(readFileSync(file, "utf8")).result;
    result = { wins: r.firstWins, losses: r.secondWins, draws: r.draws };
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), tuner: result }, null, 2));
    return { ...result };
  }
  writeFileSync(file, JSON.stringify({ tuner: result }, null, 2));
  return result;
}
const resultOf = (json) => json.tuner ?? json;

const C = Math.LN10 / 400;
const scoreOf = (r) => (r.wins + r.draws / 2) / (r.wins + r.losses + r.draws);
const eloOf = (s, n) => { const c = Math.min(Math.max(s, 0.5 / n), 1 - 0.5 / n); return -400 * Math.log10(1 / c - 1); };
/* 95% half-width of a match's Elo difference. */
const marginOf = (s, n) => { const c = Math.min(Math.max(s, 0.5 / n), 1 - 0.5 / n); return 1.96 / C * Math.sqrt(1 / (n * c * (1 - c))); };

// ---- Progress: one line per chunk, and progress.json beside the results for a look from outside.
// The estimate uses the seconds per game seen so far at each depth (the deeper side of a match),
// starting from rough guesses at concurrency 14.
const secondsPerGame = { 2: 0.1, 3: 0.2, 4: 0.7, 5: 2, 6: 6.4 }, seen = {};
const progress = { phase: "", match: 0, matches: 0, gamesPerMatch: [], todo: [] };
const depthOf = (a, b) => Math.max(...[a, b].map((p) => p.kind === "pencil" ? p.settings[0] : 0), 2);
const clock = (seconds) => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}`;
/* Starts a phase of `todo` matches, each given as its deeper side's depth. */
function phase(name, depths) {
  Object.assign(progress, { phase: name, match: 0, matches: depths.length, gamesPerMatch: [], todo: depths });
}
function left() {
  const games = progress.gamesPerMatch.length ? progress.gamesPerMatch.reduce((t, g) => t + g, 0) / progress.gamesPerMatch.length : 2 * CHUNK;
  return progress.todo.slice(progress.match).reduce((t, d) => t + games * (seen[d] ? seen[d].s / seen[d].g : secondsPerGame[d]), 0);
}
function status(line) {
  const elapsed = (Date.now() - started) / 1000;
  console.log(`[${progress.phase} ${progress.match + 1}/${progress.matches} | ${clock(elapsed)} gone | ~${clock(left())} left in phase] ${line}`);
  writeFileSync(join(runDir, "progress.json"), JSON.stringify({ ...progress, todo: undefined, gamesPerMatch: undefined,
    elapsed: clock(elapsed), phaseLeft: clock(left()), now: line, at: new Date().toISOString() }, null, 2) + "\n");
}

/* A match in chunks. `enough(total)` says when more games cannot change the verdict. */
function playMatch(a, b, dir, matchTag, enough) {
  const total = { wins: 0, losses: 0, draws: 0 };
  const depth = depthOf(a, b);
  for (let i = 0; total.wins + total.losses + total.draws < MAX_GAMES; i++) {
    const n = total.wins + total.losses + total.draws;
    if (n > 0 && enough(total)) break;
    const chunkFile = join(dir, `${matchTag}-c${i}.json`);
    const cached = existsSync(chunkFile);
    if (!cached && outOfTime()) return { ...total, stopped: true };
    const games = Math.min(CHUNK, MAX_GAMES - n);
    if (!cached) status(`${matchTag} chunk ${i + 1}: ${games} games${n ? ` (so far ${total.wins}-${total.losses}-${total.draws})` : ""}`);
    const t = Date.now();
    const r = resultOf(playChunk(a, b, games, i, dir, `${matchTag}-c${i}`));
    if (!cached && !simulate) {
      seen[depth] ??= { s: 0, g: 0 };
      seen[depth].s += (Date.now() - t) / 1000; seen[depth].g += games;
    }
    total.wins += r.wins; total.losses += r.losses; total.draws += r.draws;
  }
  const n = total.wins + total.losses + total.draws;
  progress.gamesPerMatch.push(n);
  progress.match++;
  console.log(`  = ${matchTag.padEnd(40)} ${total.wins}-${total.losses}-${total.draws}  ` +
    `${Math.round(100 * scoreOf(total))}%  ${Math.round(eloOf(scoreOf(total), n))} +-${Math.round(marginOf(scoreOf(total), n))}`);
  return total;
}
/* Lopsided after a chunk: the result says little about the rating, so stop. */
const lopsided = (r) => { const s = scoreOf(r); return s < 0.15 || s > 0.85; };

// ---- Fit: one rating per player, Pencil-vs-Pencil differences scaled by k.
/* games: [{ a, b, self, wins, losses, draws }]. Returns { ratings: Map(name, {elo, se}), k }. */
function fit(games, fixedK) {
  const fitWith = (k) => {
    const names = [...new Set(games.flatMap((g) => [g.a, g.b]))];
    const x = new Map(names.map((p) => [p, (PROFILE.anchors[p] ?? outside[p] ?? 1200) * C]));
    let hess = new Map();
    for (let iter = 0; iter < 200; iter++) {
      const grad = new Map(names.map((p) => [p, 0])); hess = new Map(names.map((p) => [p, 1e-9]));
      for (const g of games) {
        const c = g.self ? k : 1, n = g.wins + g.losses + g.draws, s = g.wins + g.draws / 2;
        const e = 1 / (1 + Math.exp(-c * (x.get(g.a) - x.get(g.b))));
        grad.set(g.a, grad.get(g.a) + c * (s - n * e)); grad.set(g.b, grad.get(g.b) - c * (s - n * e));
        const h = c * c * n * e * (1 - e);
        hess.set(g.a, hess.get(g.a) + h); hess.set(g.b, hess.get(g.b) + h);
      }
      let delta = 0;
      for (const p of names) {
        if (p in PROFILE.anchors) continue;
        const step = Math.max(-1, Math.min(1, grad.get(p) / hess.get(p)));
        x.set(p, x.get(p) + step); delta = Math.max(delta, Math.abs(step));
      }
      if (delta < 1e-6) break;
    }
    let ll = 0;
    for (const g of games) {
      const c = g.self ? k : 1;
      const e = Math.min(Math.max(1 / (1 + Math.exp(-c * (x.get(g.a) - x.get(g.b)))), 1e-9), 1 - 1e-9);
      ll += (g.wins + g.draws / 2) * Math.log(e) + (g.losses + g.draws / 2) * Math.log(1 - e);
    }
    const ratings = new Map(names.map((p) => [p, { elo: x.get(p) / C, se: p in PROFILE.anchors ? 0 : 1 / Math.sqrt(hess.get(p)) / C }]));
    return { ratings, k, ll };
  };
  if (fixedK) return fitWith(fixedK);
  // k is only measurable if some Pencil setting plays both Pencil and an outside player.
  const mixed = games.some((g) => g.self) && games.some((g) => !g.self);
  if (!mixed) return fitWith(1);
  let best = null;
  for (let k = 1; k <= 3.001; k += 0.1) { const f = fitWith(k); if (!best || f.ll > best.ll) best = f; }
  return best;
}

// ---- Round 0 and verification: the levels as placed, rated together.
const gapTarget = (level) => PROFILE.target(level + 1) - PROFILE.target(level);

/* Plays the verification matches for `rows` and reports which levels pass. The fit has no
   self-play scale, as in elo.js and the book's ladder: own Skill_Seeds keep the gaps honest. */
function verify(rows, label, prior) {
  console.log(`\n${label}: ${PROFILE.levels.map((l) => `L${l} ${key(rows[l])}`).join(", ")}`);
  const dir = join(runDir, "verify"); mkdirSync(dir, { recursive: true });
  const top = PROFILE.levels[PROFILE.levels.length - 1];
  const plan = [];
  for (const level of PROFILE.levels) {
    const me = pencil(level, rows[level], `L${level}`);
    const expect = prior?.(level) ?? PROFILE.target(level);
    // The level above, with the other seed: the gap TUNING.md step 3 judges.
    if (level < top) {
      const up = pencil(level + 1, rows[level + 1], `L${level + 1}`);
      plan.push({ a: me, b: up, tag: `L${level}-${key(rows[level])}-L${level + 1}-${key(rows[level + 1])}`, self: true,
        enough: (t) => lopsided(t) || Math.abs(eloOf(scoreOf(t), n(t)) + gapTarget(level)) > TOL + marginOf(scoreOf(t), n(t)) });
    }
    // Every outside player it should score 15-85% against.
    for (const [name, elo] of Object.entries({ ...PROFILE.anchors, ...outside })) {
      const s = 1 / (1 + 10 ** ((elo - expect) / 400));
      if (s < 0.15 || s > 0.85) continue;
      plan.push({ a: me, b: other(name), tag: `L${level}-${key(rows[level])}-${name}`, self: false,
        enough: (t) => lopsided(t) || marginOf(scoreOf(t), n(t)) < 60 });
    }
  }
  phase(label.split(",")[0], plan.map((m) => depthOf(m.a, m.b)));
  const games = plan.map((m) => ({ a: m.a.name, b: m.b.name, self: m.self, ...playMatch(m.a, m.b, dir, m.tag, m.enough) }));
  stopIfOutOfTime();
  const { ratings } = fit(games, 1);
  const report = {};
  for (const level of PROFILE.levels) {
    const r = ratings.get(`L${level}`);
    const above = ratings.get(`L${level + 1}`);
    const gap = above ? above.elo - r.elo : null;
    // A level misses only if its 95% interval lies wholly outside the tolerance: more games, not
    // other settings, settle a miss that noise could explain.
    const [off, se] = level === top ? [r.elo - PROFILE.target(top), r.se] : [gap - gapTarget(level), Math.hypot(r.se, above.se)];
    const verdict = Math.abs(off) <= TOL ? "pass" : Math.abs(off) - 1.96 * se > TOL ? "MISS" : "unclear";
    const ok = verdict !== "MISS";
    report[level] = { elo: Math.round(r?.elo ?? NaN), se: Math.round(r?.se ?? NaN), gap: gap === null ? null : Math.round(gap), verdict, ok };
    console.log(`  L${String(level).padEnd(3)} ${String(report[level].elo).padStart(5)} +-${String(Math.round(1.96 * report[level].se)).padEnd(4)}` +
      ` target ${PROFILE.target(level)}  ${gap === null ? "vs Maia-1900" : `gap ${report[level].gap} (want ${gapTarget(level)})`}  ${verdict}`);
  }
  return { report, games };
}
const n = (t) => t.wins + t.losses + t.draws;

// ---- Round 1: rate PATH.
const NODES = Object.entries(PROFILE.path).flatMap(([depth, segment]) =>
  segment.map(([vision, check], i) => ({ settings: [Number(depth), vision, check], depth: Number(depth), i })));
const nodeName = (node) => `P${key(node.settings)}`;

function ratePath() {
  console.log(`\nRating PATH (${NODES.length} settings), engine ${engineHash}`);
  const plan = [];
  const play = (node, rival, label) => plan.push({ a: pencil(PROFILE.slot, node.settings, nodeName(node)), b: rival,
    tag: `${key(node.settings)}-vs-${label}` });
  for (const node of NODES) {
    // Within its depth: the next two settings.
    for (const next of NODES.filter((m) => m.depth === node.depth && (m.i === node.i + 1 || m.i === node.i + 2))) {
      play(node, pencil(PROFILE.slot, next.settings, nodeName(next)), key(next.settings));
    }
    // One ply deeper: the settings expected within 250 of it, so the segments join up.
    for (const deeper of NODES.filter((m) => m.depth === node.depth + 1 &&
      Math.abs(PROFILE.prior(m.settings) - PROFILE.prior(node.settings)) <= 250)) {
      play(node, pencil(PROFILE.slot, deeper.settings, nodeName(deeper)), key(deeper.settings));
    }
    // Outside players it might score 5-95% against; the first chunk drops the lopsided ones.
    for (const [rival, elo] of Object.entries({ ...PROFILE.anchors, ...outside })) {
      const s = 1 / (1 + 10 ** ((elo - PROFILE.prior(node.settings)) / 400));
      if (s >= 0.05 && s <= 0.95) play(node, other(rival), rival);
    }
  }
  phase("Rating PATH", plan.map((m) => depthOf(m.a, m.b)));
  const games = plan.map((m) => ({ a: m.a.name, b: m.b.name, self: m.b.kind === "pencil",
    ...playMatch(m.a, m.b, pathDir, m.tag, (t) => lopsided(t) || marginOf(scoreOf(t), n(t)) < 70) }));
  stopIfOutOfTime();
  const f = fit(games);
  console.log(`  self-play scale k = ${f.k.toFixed(1)} (1 = no distortion)`);
  const segments = {};
  for (const [depth, segment] of Object.entries(PROFILE.path)) {
    const nodes = NODES.filter((m) => m.depth === Number(depth));
    const elo = nodes.map((m) => f.ratings.get(nodeName(m))?.elo ?? NaN);
    nodes.forEach((m, j) => console.log(`  ${key(m.settings).padEnd(10)} ${Math.round(elo[j])}`));
    for (let j = 1; j < elo.length; j++) {
      if (elo[j] < elo[j - 1]) console.log(`  warning: ${key(nodes[j].settings)} rates below ${key(nodes[j - 1].settings)}`);
    }
    segments[depth] = { nodes, elo: isotonic(elo) };
  }
  const anchored = new Set(games.filter((g) => !g.self).map((g) => g.a));
  const loose = NODES.filter((m) => !anchored.has(nodeName(m)));
  if (loose.length) console.log(`  ${loose.length} settings met no outside player; their ratings rest on k. Try --also gaia2,gaia5.`);
  return { segments, k: f.k };
}

/* The closest non-decreasing sequence (pool adjacent violators). */
function isotonic(values) {
  const blocks = [];
  for (const v of values) {
    blocks.push({ sum: v, count: 1 });
    while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).count > blocks.at(-1).sum / blocks.at(-1).count) {
      const last = blocks.pop(); blocks.at(-1).sum += last.sum; blocks.at(-1).count += last.count;
    }
  }
  return blocks.flatMap((b) => Array(b.count).fill(b.sum / b.count));
}

/* The settings whose rating is `elo`: in the shallowest segment that spans it, visions in
   proportion between its two settings; if none spans it, the setting rated nearest. */
function place(segments, elo) {
  for (const { nodes, elo: r } of Object.values(segments)) {
    if (!(r[0] <= elo && elo <= r.at(-1))) continue;
    const i = Math.max(0, r.findIndex((x, j) => x <= elo && elo <= r[j + 1]));
    const f = r[i + 1] === r[i] ? 0 : (elo - r[i]) / (r[i + 1] - r[i]);
    const [a, b] = [nodes[i].settings, nodes[i + 1].settings];
    return [a[0], Math.round(a[1] + f * (b[1] - a[1])), Math.round(a[2] + f * (b[2] - a[2]))];
  }
  const all = Object.values(segments).flatMap(({ nodes, elo: r }) => nodes.map((m, j) => ({ settings: m.settings, elo: r[j] })));
  return all.reduce((best, m) => Math.abs(m.elo - elo) < Math.abs(best.elo - elo) ? m : best).settings;
}

// ---- Gates: TUNING.md step 2, as a report.
const GATES = { blunders: [1.1, 1.6], misses_mate: [0.75, 1.46], allows_mate: [0.75, 1.46] };
function gates(rows) {
  const copy = engineWith(rows);
  const stem = copy.split(/[\\/]/).pop().replace(/\.ts$/, "");
  const results = {};
  for (const level of PROFILE.levels) {
    const bin = Math.min(Math.max(800 + 100 * level, 1000), 1800);
    const tsv = resolve(root, "extra", "variants", "engine-human", "data", `score-pedagog-${level}-${stem}-${bin}.tsv`);
    if (!existsSync(tsv)) {
      Bun.spawnSync(["bun", resolve(root, "extra/variants/engine-human/score.ts"), "--engine", `pedagog:${level}:${copy}`,
        "--bin", String(bin), "--games", "100", "--workers", "14"], { stdout: "inherit", stderr: "inherit" });
    }
    const json = join(runDir, `gates-L${level}.json`);
    Bun.spawnSync(["python", resolve(root, "extra/variants/engine-simplehuman/style-human.py"), "--positions",
      "--workers", "14", "--json", json, tsv], { stdout: "ignore", stderr: "inherit" });
    const factors = Object.values(JSON.parse(readFileSync(json, "utf8")).engines)[0].factors;
    const misses = Object.entries(GATES).filter(([rate, [lo, hi]]) => !(factors[rate] >= lo && factors[rate] <= hi));
    results[level] = { bin, factors, ok: misses.length === 0 };
    console.log(`  L${level} bin ${bin}: ${Object.keys(GATES).map((r) => `${r} ${factors[r]?.toFixed(2)}`).join(", ")}` +
      `${misses.length ? `  outside: ${misses.map(([r]) => r).join(", ")}` : "  pass"}`);
  }
  return results;
}

// ---- Simulation: a made-up strength model, only to exercise the steps above.
function simulated(a, b, games, seed) {
  const strength = (p) => {
    if (p.kind === "other") return { "maia-1900": 1755, "maia-1500": 1690, "maia-1100": 1520, gaia2: 650, gaia5: 1050 }[p.name] ?? 900;
    const [depth, vision, check] = p.settings;
    return 200 + 330 * depth + 9 * (vision - 97) + 2 * (check - 80);
  };
  const self = a.kind === "pencil" && b.kind === "pencil";
  const diff = (strength(a) - strength(b)) * (self ? 1.1 : 1);
  const e = 1 / (1 + 10 ** (-diff / 400));
  let rng = parseInt(hash(`${seed} ${JSON.stringify(a)} ${JSON.stringify(b)}`).slice(0, 8), 16);
  const rand = () => { // mulberry32
    rng = (rng + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rng ^ (rng >>> 15), 1 | rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = { wins: 0, losses: 0, draws: 0 };
  for (let g = 0; g < games; g++) {
    const u = rand(), drawShare = 0.1;
    if (u < e * (1 - drawShare)) r.wins++;
    else if (u < 1 - (1 - e) * (1 - drawShare)) r.draws++;
    else r.losses++;
  }
  return r;
}

// ---- Main
const allPass = (report) => PROFILE.levels.every((l) => report[l].ok);
let rows = { ...current }, k;
let { report } = verify(rows, "Round 0, the current settings");
let placedFrom = null;
if (!allPass(report)) {
  const path = ratePath();
  k = path.k;
  // Where each level should sit on the curve; corrected by its error after each verification.
  const aim = Object.fromEntries(PROFILE.levels.map((l) => [l, PROFILE.target(l)]));
  for (let round = 1; round <= ROUNDS; round++) {
    rows = Object.fromEntries(PROFILE.levels.map((l) => [l, place(path.segments, aim[l])]));
    ({ report } = verify(rows, `Round ${round}, placed`, (l) => aim[l]));
    placedFrom = round;
    if (allPass(report)) break;
    // Move only the levels whose error is larger than its noise, by 70% of their error: one
    // verification's error is partly noise.
    for (const l of PROFILE.levels) {
      const error = PROFILE.target(l) - report[l].elo;
      if (Math.abs(error) > Math.max(TOL / 2, 1.96 * report[l].se)) aim[l] += 0.7 * error;
    }
  }
}
const passed = allPass(report);
const unclear = PROFILE.levels.filter((l) => report[l].verdict === "unclear");
console.log(`\n${passed ? `Every level passes${unclear.length ? `; within noise of the tolerance: ${unclear.join(", ")} (more --games narrows it)` : ""}.` : `Levels that miss: ${PROFILE.levels.filter((l) => !report[l].ok).join(", ")}`}`);

const gateResults = cli.values["--gates"] && !simulate ? (console.log("\nGates"), gates(rows)) : null;
const settingsHash = hash(JSON.stringify(PROFILE.levels.map((l) => rows[l])));
const result = { engineHash, settingsHash, passed, k, round: placedFrom ?? 0, rows, report, gates: gateResults, finished: new Date().toISOString() };
writeFileSync(join(runDir, "result.json"), JSON.stringify(result, null, 2) + "\n");
console.log(`Wrote ${join(runDir, "result.json")}`);

if (cli.values["--write"] && !simulate) {
  const out = [...lines];
  for (const l of PROFILE.levels) {
    const m = PROFILE.row.exec(out[rowAt[l]]);
    out[rowAt[l]] = m[1] + PROFILE.format(rows[l]) + m[5];
  }
  writeFileSync(PROFILE.engine, out.join(source.includes("\r\n") ? "\r\n" : "\n"));
  console.log("Wrote engine.ts. Next, the book's ladder, the course key and the tests:");
  const ladder = Bun.spawnSync(["bun", resolve(root, "extra/variants/engine-book/pencil-ladder.js"), "--dir", join(runDir, "verify")],
    { stdout: "inherit", stderr: "inherit" });
  if (ladder.exitCode !== 0) console.log("pencil-ladder.js failed; the book will not build until pencil-ladder.json matches engine.ts.");
  Bun.spawnSync(["bun", resolve(root, "extra/course/key.js")], { stdout: "inherit", stderr: "inherit" });
  const test = Bun.spawnSync(["bun", "run", "test"], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const failing = (test.stdout.toString() + test.stderr.toString()).split(/\r?\n/).filter((l) => /\(fail\)/.test(l));
  console.log(failing.length ? `Course tests whose pinned numbers changed (TUNING.md step 6):\n${failing.join("\n")}` : "Course tests pass.");
}
