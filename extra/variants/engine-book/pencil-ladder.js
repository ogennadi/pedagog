// Writes pencil-ladder.json, the book's record of how the levels of engine.ts are rated (extra/variants/
// engine-pencil/TUNING.md, "Maia anchors"). Each level played Maia-1100, -1500, or -1900 and other levels,
// each side with its own Skill_Seed. The games were played by the tuner in extra/tools/out/pm2, as
//   bun extra/tools/match.js L5 prev:L5 24 --engine cfg-A.ts --previous-engine cfg-B.ts --seed S \
//     --skill-seeds K,K+48 --concurrency 14 --out extra/tools/out/pm2 --tag A_B_sS-a
// where cfg-A.ts is engine.ts with every level's row set to config A ("depth-vision-checkVision").
// A Maia side is named maia-1100, maia-1500, or maia-1900, with MAIA_DIR and LC0 set.
// A match that scores 15-85% in its first 24 games goes on as tag -b, with seed S + 100.
// Level 10's runs against Maia-1900 come from extra/tools/out/pencil-tune (L10-c86-a..d).
// This script names each config by its level, or by its settings if no level uses it. It fits every
// game at once with elo.js, Maia-1900 held at 1755. The other configs' games tie the anchors together. Then:
//   bun extra/variants/engine-book/pencil-ladder.js
// After a retune by extra/tools/tune-pencil.js, which runs it itself with --write, the games are its
// verification matches instead (match.js chunks, tag -c0, -c1, ... of one match):
//   bun extra/variants/engine-book/pencil-ladder.js --dir extra/tools/out/tune-pencil/<tag>/verify
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..", "..", "..");
const out = resolve(root, "extra", "tools", "out");
const pm2 = resolve(out, "pm2");
// Each level's { depth, vision, checkVision } as "d-v-c", by level, from a LEVEL_SETTINGS table.
const settings = (text) => new Map(text.split(/\r?\n/).flatMap((l) => {
  const m = l.match(/\{\s*depth:\s*(\d+),\s*vision:\s*(\d+),\s*checkVision:\s*(\d+)\s*\},\s*\/\/\s*(\d+)/);
  return m ? [[Number(m[4]), `${m[1]}-${m[2]}-${m[3]}`]] : [];
}));
const levels = settings(readFileSync(resolve(root, "engine.ts"), "utf8"));
const levelOf = new Map([...levels].filter(([level]) => level > 1).map(([level, name]) => [name, `L${level}`]));
const maia = (name) => /^maia-\d+$/.test(name);

// A side's name in the fit: its level, its settings if no level uses them, or Maia's network.
function side(player, source) {
  if (maia(player)) return player;
  const config = settings(readFileSync(source, "utf8")).get(Number(player.replace(/^prev-/, "").slice(1)));
  return levelOf.get(config) ?? config;
}

const matches = new Map();
const pgn = [];
function add(dir, file, base) {
  const meta = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
  const sources = meta.artifacts.filter((a) => a.kind === "Pedagog source").map((a) => a.path);
  const { firstPlayer, secondPlayer, firstWins, secondWins, draws } = meta.result;
  const first = side(firstPlayer, sources[0]);
  const second = side(secondPlayer, sources[sources.length - 1]);
  const m = matches.get(base) ?? { first, second, wins: 0, losses: 0, draws: 0, seconds: 0, seed: meta.seed, tags: [] };
  Object.assign(m, { wins: m.wins + firstWins, losses: m.losses + secondWins, draws: m.draws + draws, seconds: m.seconds + meta.durationSeconds });
  m.tags.push(file.replace(/\.json$/, ""));
  matches.set(base, m);
  const games = readFileSync(resolve(dir, file.replace(/\.json$/, ".pgn")), "utf8");
  pgn.push(games.replaceAll(`"${firstPlayer}"`, `"${first}"`).replaceAll(`"${secondPlayer}"`, `"${second}"`));
}
const dirAt = process.argv.indexOf("--dir");
if (dirAt !== -1) {
  const dir = resolve(process.argv[dirAt + 1] ?? "");
  for (const file of readdirSync(dir).filter((f) => /-c\d+\.json$/.test(f)).sort()) add(dir, file, file.replace(/-c\d+\.json$/, ""));
} else {
  for (const t of ["a", "b", "c", "d"]) add(resolve(out, "pencil-tune"), `L10-c86-${t}.json`, "L10-c86");
  for (const file of readdirSync(pm2).filter((f) => /^[^_]+_[^_]+_s\d+-[ab]\.json$/.test(f)).sort()) {
    add(pm2, file, file.replace(/-[ab]\.json$/, ""));
  }
}
for (const level of levelOf.values()) {
  if (![...matches.values()].some((m) => m.first === level || m.second === level)) throw new Error(`no games for ${level}`);
}

const work = resolve(out, "pencil-ladder");
mkdirSync(work, { recursive: true });
writeFileSync(resolve(work, "ladder.pgn"), pgn.join("\n"));
const elo = Bun.spawnSync(["bun", resolve(root, "extra", "tools", "elo.js"), "--anchor", "maia-1900=1755",
  "--json", resolve(work, "fit.json"), resolve(work, "ladder.pgn")], { stdout: "inherit", stderr: "inherit" });
if (elo.exitCode !== 0 || !existsSync(resolve(work, "fit.json"))) throw new Error("elo.js failed");
const fit = JSON.parse(readFileSync(resolve(work, "fit.json"), "utf8"));
const list = [...matches.values()].map(({ tags, ...m }) => ({ ...m, tags }));
writeFileSync(resolve(import.meta.dir, "pencil-ladder.json"), JSON.stringify({
  anchor: fit.anchor, concurrency: 14, games: fit.games, ratings: fit.ratings, gaps: fit.gaps,
  settings: Object.fromEntries([...levelOf].map(([name, level]) => [level, name])), matches: list }, null, 2) + "\n");
console.log(`wrote pencil-ladder.json: ${list.length} matches, ${fit.games} games`);
