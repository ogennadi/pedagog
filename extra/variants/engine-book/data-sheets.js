// The manual's pages on the project's data: OpenBench's opening book, the rating ladder's
// matches, the perft suites, and where the piece-square numbers come from. Every number is read from the files
// at build time; `root` is the staged copy of the repository (engine-book/build-pdf.js copies in what is read).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = `
table.data { border-collapse: collapse; margin: 0.4em 0 0.6em; }
table.data th, table.data td { padding: 0.12em 0.8em 0.12em 0; text-align: right; white-space: nowrap; vertical-align: baseline; }
table.data th { font-weight: normal; color: #555; border-bottom: 0.6pt solid #999; }
table.data td:first-child, table.data th:first-child, table.data td.l, table.data th.l { text-align: left; }
table.data tr.sum td { border-top: 0.6pt solid #999; font-weight: bold; }
table.data td.f { font: 0.85em Consolas, monospace; text-align: left; }
div.trio { display: flex; justify-content: space-between; gap: 10pt; margin: 0.4em 0; }
div.trio > div { width: 31%; } div.trio p { font-size: 8pt; margin: 0.2em 0 0; text-align: center; }
svg.bars text { font: 8.5px Georgia, serif; } svg.rings text { font-family: Georgia, serif; }
`;

// Each piece's psqBonus() as typeset equations, with the code's names and line numbers; under its heatmaps.
export function psqEquations(lines) {
  const lineOf = (text) => {
    const hits = lines.flatMap((line, i) => line.includes(text) ? [i + 1] : []);
    if (hits.length !== 1) throw new Error(`psq equations: "${text}" is on ${hits.length} lines`);
    return hits[0];
  };
  const v = (name) => `<i>${name}</i>`;
  const [mg, eg, f, r, c] = ["mg", "eg", "f", "r", "c"].map(v);
  const m = "&#8722;";
  const eq = (rows, at) => `<div class="eq">${rows.join("<br>")} <span class="srcln">line ${lineOf(at)}</span></div>`;
  return {
    1: eq([`${mg} = 10 if ${f}, ${r} &isin; {3, 4}, else 0`, `${eg} = 10(${r} ${m} 1)`],
      "return [centrePawn ? 10 : 0, (r - 1) * 10];"),
    2: eq([`${mg} = 10&thinsp;${c} + ${v("undeveloped")}`, `${eg} = 10&thinsp;${c}`], "case KNIGHT:"),
    3: eq([`${mg} = 10&thinsp;${c} + ${v("undeveloped")}`, `${eg} = 10&thinsp;${c}`], "case BISHOP:"),
    4: eq([`${mg} = ${eg} = 20 if ${r} = 6, else 0`], "case ROOK:"),
    5: eq([`${mg} = 0`, `${eg} = 10&thinsp;${c}`], "case QUEEN:"),
    6: eq([`${mg} = ${v("wing")} ${m} 20 min(${r}, 2), ${v("wing")} = 20 if ${f} &le; 2 or ${f} &ge; 5, else 0`,
      `${eg} = 20&thinsp;${c}`], "return [wing - Math.min(r, 2) * 20, c * 20];"),
  };
}

// `c` in psqBonus(), per square: the rings every centre term multiplies. Drawn above the heatmaps
// (build-pdf.js patches it into print-notes.js's psqTables()).
export function centreRings() {
  const ring = (f, r) => 1 - Math.floor((Math.max(Math.abs(2 * f - 7), Math.abs(2 * r - 7)) - 1) / 2);
  const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]).map(([f, r]) => {
    const c = ring(f, r), shade = ["#fff", "#e6e6e6", "#bdbdbd", "#8a8a8a"][c + 2];
    return `<rect x="${f}" y="${7 - r}" width="1" height="1" fill="${shade}"/><text x="${f + 0.5}" y="${7 - r + 0.68}" text-anchor="middle" font-size="0.55" font-family="Georgia, serif" fill="${c === 1 ? "#fff" : "#111"}">${c < 0 ? `&#8722;${-c}` : c}</text>`;
  }).join("");
  return `<svg viewBox="-0.05 -0.05 8.1 8.1" width="80pt" height="80pt" style="flex: none">${cells}
<rect width="8" height="8" fill="none" stroke="#000" stroke-width="0.05"/></svg>`;
}

export function dataSheets({ root, lines, figcap, ref, escape, thousands, board }) {
  const read = (...path) => readFileSync(resolve(root, ...path), "utf8");
  const json = (...path) => JSON.parse(read(...path));
  const lineOf = (text) => {
    const hits = lines.flatMap((line, i) => line.includes(text) ? [i + 1] : []);
    if (hits.length !== 1) throw new Error(`data sheets: "${text}" is on ${hits.length} lines`);
    return hits[0];
  };
  const pct = (x) => `${Math.round(100 * x)}%`;
  const row = (cells, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  const sheet = (anchor, part, html) => ({ anchor, ...(part ? { part } : {}), html: `<style>${css}</style>${html}` });

  // ---- The rating ladder: every level rated at once from games against Maia and other levels (pencil-ladder.json).
  function ladder() {
    const data = json("extra", "variants", "engine-book", "pencil-ladder.json");
    const table = Object.fromEntries(lines.flatMap((l) => {
      const m = l.match(/depth:\s*(\d+),\s*vision:\s*(\d+),\s*checkVision:\s*(\d+)\s*\},\s*\/\/\s*(\d+)\s+(\d+)\s*$/);
      return m ? [[Number(m[4]), { depth: Number(m[1]), vision: Number(m[2]), check: Number(m[3]), target: Number(m[5]) }]] : [];
    }));
    const rating = Object.fromEntries(data.ratings.map((r) => [r.player, r]));
    const levels = Object.keys(table).map(Number).sort((a, b) => a - b).map((level) => {
      const r = rating[`L${level}`];
      if (!r) throw new Error(`ladder: pencil-ladder.json has no rating for level ${level}`);
      const s = data.settings[`L${level}`], t = table[level];
      if (s !== `${t.depth}-${t.vision}-${t.check}`) throw new Error(`ladder: level ${level} played ${s}, engine.ts has other settings`);
      return { level, ...t, ...r };
    });
    const maias = data.ratings.filter((r) => r.player.startsWith("maia-"));
    const named = (p) => p.startsWith("maia-") ? `Maia-${p.slice(5)}` : `level&nbsp;${p.slice(1)}`;
    const signed = (x) => x < 0 ? `&#8722;${-x}` : `${x}`;
    const gap = (table[10].target - table[2].target) / 8;
    const gaps = levels.slice(1).map((l, i) => ({ level: l.level, size: l.elo - levels[i].elo }));
    const passed = gaps.filter((g) => Math.abs(g.size - gap) <= 30);
    const top = levels.at(-1);
    const minutes = data.matches.reduce((t, m) => t + m.seconds, 0) / 60;
    const n = (m) => m.wins + m.losses + m.draws;
    const vsMaia = (level) => data.matches.filter((m) => [m.first, m.second].includes(`L${level}`) &&
      [m.first, m.second].some((p) => p.startsWith("maia-"))).reduce((t, m) => t + n(m), 0);
    const below = levels.filter((l) => vsMaia(l.level) < l.games / 4);

    // Target (bar) and fitted rating (dot with its 95% interval).
    const all = levels.flatMap((l) => [l.lo, l.hi, l.target]);
    const W = 330, H = 150, x0 = 34, y0 = 8, tick = 100;
    const lo = Math.floor(Math.min(...all) / tick) * tick, hi = Math.ceil(Math.max(...all) / tick) * tick;
    const y = (e) => y0 + H * (hi - e) / (hi - lo), x = (level) => x0 + 14 + (level - 2) * 32;
    const dots = levels.map((l) => `<line x1="${x(l.level)}" y1="${y(l.hi)}" x2="${x(l.level)}" y2="${y(l.lo)}" stroke="#222" stroke-width="0.9"/>
<rect x="${x(l.level) - 3}" y="${y(l.target) - 0.6}" width="6" height="1.2" fill="#222"/>
<circle cx="${x(l.level)}" cy="${y(l.elo)}" r="2.4" fill="#222"/>
<text x="${x(l.level)}" y="${y0 + H + 11}" text-anchor="middle">${l.level}</text>`);
    const ticks = Array.from({ length: (hi - lo) / tick + 1 }, (_, k) => lo + tick * k).filter((e) => e % 200 === 0).map((e) =>
      `<line x1="${x0 - 3}" y1="${y(e)}" x2="${x0}" y2="${y(e)}" stroke="#555" stroke-width="0.6"/><text x="${x0 - 5}" y="${y(e) + 2.5}" text-anchor="end">${signed(e)}</text>`);
    const svg = `<svg class="bars" viewBox="0 0 ${W} ${H + 30}" width="${W}pt" height="${H + 30}pt">
<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 + H}" stroke="#555" stroke-width="0.6"/>${ticks.join("")}
${dots.join("\n")}<text x="${(x(2) + x(10)) / 2}" y="${y0 + H + 24}" text-anchor="middle">level</text></svg>`;

    // ---- How a level is placed: every rated setting by vision, a line per depth, the targets across.
    const levelOfSetting = Object.fromEntries(Object.entries(data.settings).map(([lv, s]) => [s, Number(lv.slice(1))]));
    const points = data.ratings.filter((r) => !r.player.startsWith("maia-")).map((r) => {
      const s = data.settings[r.player] ?? r.player;
      const [depth, vision, check] = s.split("-").map(Number);
      return { depth, vision, check, elo: r.elo, level: levelOfSetting[s] };
    });
    const depths = [...new Set(points.map((p) => p.depth))].sort();
    const shape = (d, px, py, filled) => {
      const f = filled ? "#222" : "#fff", s = `stroke="#222" stroke-width="0.8" fill="${f}"`;
      return { 3: `<circle cx="${px}" cy="${py}" r="2.6" ${s}/>`,
        4: `<rect x="${px - 2.4}" y="${py - 2.4}" width="4.8" height="4.8" ${s}/>`,
        5: `<path d="M${px} ${py - 3}L${px + 2.9} ${py + 2.2}L${px - 2.9} ${py + 2.2}Z" ${s}/>`,
        6: `<path d="M${px} ${py - 3.2}L${px + 3} ${py}L${px} ${py + 3.2}L${px - 3} ${py}Z" ${s}/>` }[d];
    };
    const PW = 330, PH = 190, px0 = 34, py0 = 8, pRight = 300;
    const vlo = Math.min(...points.map((p) => p.vision)) - 2, vhi = 98;
    const elos = [...points.map((p) => p.elo), ...levels.map((l) => l.target)];
    const plo = Math.floor(Math.min(...elos) / 100) * 100, phi = Math.ceil(Math.max(...elos) / 100) * 100;
    const pxv = (v) => px0 + 6 + (pRight - px0 - 12) * (v - vlo) / (vhi - vlo), pye = (e) => py0 + PH * (phi - e) / (phi - plo);
    const fitLine = (d) => {
      const ps = points.filter((p) => p.depth === d);
      const vs = ps.map((p) => p.vision);
      if (Math.max(...vs) - Math.min(...vs) < 2) return "";
      const mv = vs.reduce((t, v) => t + v, 0) / ps.length, me = ps.reduce((t, p) => t + p.elo, 0) / ps.length;
      const b = ps.reduce((t, p) => t + (p.vision - mv) * (p.elo - me), 0) / ps.reduce((t, p) => t + (p.vision - mv) ** 2, 0);
      const [a1, a2] = [Math.min(...vs), Math.max(...vs)];
      return `<line x1="${pxv(a1)}" y1="${pye(me + b * (a1 - mv))}" x2="${pxv(a2)}" y2="${pye(me + b * (a2 - mv))}" stroke="#777" stroke-width="1"/>`;
    };
    const targetLines = levels.map((l) => `<line x1="${px0}" y1="${pye(l.target)}" x2="${pRight}" y2="${pye(l.target)}" stroke="#999" stroke-width="0.6" stroke-dasharray="3 2"/>
<text x="${pRight + 3}" y="${pye(l.target) + 2.8}">L${l.level} ${l.target}</text>`);
    const marks = [...points].sort((p, q) => (p.level ? 1 : 0) - (q.level ? 1 : 0)).map((p) => shape(p.depth, pxv(p.vision), pye(p.elo), Boolean(p.level)) +
      (p.level ? `<text x="${pxv(p.vision) - 5}" y="${pye(p.elo) + 3}" text-anchor="end" font-weight="bold">${p.level}</text>` : ""));
    const vticks = [];
    for (let v = Math.ceil(vlo / 5) * 5; v <= vhi; v += 5) vticks.push(`<line x1="${pxv(v)}" y1="${py0 + PH}" x2="${pxv(v)}" y2="${py0 + PH + 3}" stroke="#555" stroke-width="0.6"/><text x="${pxv(v)}" y="${py0 + PH + 12}" text-anchor="middle">${v}</text>`);
    const eticks = [];
    for (let e = plo; e <= phi; e += 200) eticks.push(`<line x1="${px0 - 3}" y1="${pye(e)}" x2="${px0}" y2="${pye(e)}" stroke="#555" stroke-width="0.6"/><text x="${px0 - 5}" y="${pye(e) + 2.5}" text-anchor="end">${e}</text>`);
    const legend = depths.map((d, i) => `${shape(d, px0 + 12 + 46 * i, py0 + 6, false)}<text x="${px0 + 18 + 46 * i}" y="${py0 + 9}">depth ${d}</text>`).join("");
    const placeSvg = `<svg class="bars" viewBox="0 0 ${PW + 34} ${PH + 34}" width="${PW + 34}pt" height="${PH + 34}pt">
<line x1="${px0}" y1="${py0}" x2="${px0}" y2="${py0 + PH}" stroke="#555" stroke-width="0.6"/><line x1="${px0}" y1="${py0 + PH}" x2="${pRight}" y2="${py0 + PH}" stroke="#555" stroke-width="0.6"/>
${eticks.join("")}${vticks.join("")}${targetLines.join("\n")}${depths.map(fitLine).join("")}
${marks.join("\n")}${legend}<text x="${(px0 + pRight) / 2}" y="${py0 + PH + 25}" text-anchor="middle">vision</text></svg>`;
    const full = Object.fromEntries(points.filter((p) => p.vision === 97 && p.check === 97).map((p) => [p.depth, p.elo]));
    const plyGains = Object.keys(full).map(Number).filter((d) => full[d + 1]).map((d) => ({ from: d, gain: full[d + 1] - full[d] }));
    const spread5 = points.filter((p) => p.depth === 5 && p.vision >= 90).map((p) => p.check);

    // ---- Who played whom: a mark per player at its rating, a line per pair, as wide as its games.
    const kind = (p) => p.startsWith("maia-") ? 0 : /^L\d+$/.test(p) ? 1 : 2;
    const pairs = new Map();
    for (const m of data.matches) {
      const k = [m.first, m.second].sort().join(" ");
      pairs.set(k, (pairs.get(k) ?? 0) + n(m));
    }
    const most = Math.max(...pairs.values());
    const GW = 330, gx0 = 14, rowY = [30, 84, 138];
    const glo = Math.floor(Math.min(...data.ratings.map((r) => r.elo)) / 100) * 100;
    const ghi = Math.ceil(Math.max(...data.ratings.map((r) => r.elo)) / 100) * 100;
    const gx = (e) => gx0 + (GW - 2 * gx0) * (e - glo) / (ghi - glo);
    const at = (p) => [gx(rating[p].elo), rowY[kind(p)]];
    const edges = [...pairs].map(([k, games]) => {
      const [p, q] = k.split(" "), [x1, y1] = at(p), [x2, y2] = at(q);
      const w = (0.3 + 2.4 * Math.sqrt(games / most)).toFixed(2);
      const bend = y1 === y2 ? (kind(p) === 2 ? 1 : -1) * Math.min(26, 6 + Math.abs(x2 - x1) / 4) : 0;
      return `<path d="M${x1} ${y1}Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + bend} ${x2} ${y2}" fill="none" stroke="#888" stroke-opacity="0.55" stroke-width="${w}"/>`;
    });
    const maiaOrder = data.ratings.filter((r) => kind(r.player) === 0).sort((a, b) => a.elo - b.elo).map((r) => r.player);
    const nodes = data.ratings.map((r) => {
      const [cx, cy] = at(r.player);
      if (kind(r.player) === 0) return `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8" fill="#222"/><text x="${cx}" y="${cy - 7 - 10 * (maiaOrder.indexOf(r.player) % 2)}" text-anchor="middle">Maia-${r.player.slice(5)}</text>`;
      if (kind(r.player) === 1) return `<circle cx="${cx}" cy="${cy}" r="5.2" fill="#222"/><text x="${cx}" y="${cy + 2.9}" text-anchor="middle" fill="#fff" font-size="7.5">${r.player.slice(1)}</text>`;
      return `<circle cx="${cx}" cy="${cy}" r="2.2" fill="#fff" stroke="#222" stroke-width="0.7"/>`;
    });
    const gticks = [];
    for (let e = Math.ceil(glo / 200) * 200; e <= ghi; e += 200) gticks.push(`<line x1="${gx(e)}" y1="154" x2="${gx(e)}" y2="157" stroke="#555" stroke-width="0.6"/><text x="${gx(e)}" y="166" text-anchor="middle">${e}</text>`);
    const graphSvg = `<svg class="bars" viewBox="0 0 ${GW} 180" width="${GW}pt" height="180pt">
${edges.join("\n")}${nodes.join("\n")}<line x1="${gx0}" y1="154" x2="${GW - gx0}" y2="154" stroke="#555" stroke-width="0.6"/>${gticks.join("")}
<text x="${GW / 2}" y="177" text-anchor="middle">fitted rating</text></svg>`;

    const rows = levels.map((l, i) => row([`${l.level}`, `${l.depth}`, `${l.vision}`, `${l.check}`, `${l.games}`, `${vsMaia(l.level)}`,
      `<b>${l.elo}</b>`, `${l.lo}&ndash;${l.hi}`, `${l.target}`, i ? `${l.elo - levels[i - 1].elo}` : ""]));
    const level = (p) => /^(L\d+|maia-\d+)$/.test(p);
    const tried = data.ratings.filter((r) => !level(r.player)).length;
    const shown = data.matches.filter((m) => level(m.first) && level(m.second));
    const games = shown.map((m) => row([named(m.first), named(m.second), `${m.wins}-${m.losses}-${m.draws}`,
      pct((m.wins + m.draws / 2) / n(m))])).join("\n");
    return sheet("const LEVEL_SETTINGS", "developing", `<h2>The ladder&rsquo;s matches</h2>
${svg}
${figcap("ladderdata", `Each level&rsquo;s target (bar) and fitted rating (dot, with its 95% interval). The targets are
in <code>LEVEL_SETTINGS</code> (line ${lineOf("const LEVEL_SETTINGS")}).`)}
<p>A tuner places each level in two steps. First it rates settings at each depth, from low vision to high. Then it puts
each level where its target meets the ratings of the shallowest depth that reaches it, and plays the levels again to
check them. ${ref("tuneplace")} shows every setting the tuning rated. At visions 97/97 a ply adds
${plyGains.map((g) => `${g.gain} (depth ${g.from} to ${g.from + 1})`).join(" and ")}, more than a level&rsquo;s gap, so the
depths overlap and the shallower depth is chosen: it plays faster. At depth&nbsp;5 and visions 90&ndash;97 the
check vision ran from ${Math.min(...spread5)} to ${Math.max(...spread5)}, which spreads the triangles: a missed check is
often a missed mate. <code>extra/tools/tune-pencil.js</code> runs both steps as one command.</p>
${placeSvg}
${figcap("tuneplace", `Each setting the tuning rated, at its vision and fitted rating. The shape gives the depth. A grey line
is a straight-line fit of one depth&rsquo;s settings. A dashed line is a level&rsquo;s target. Filled marks are the
levels as played, with their numbers.`)}
<p>No one match gives a rating. ${ref("tunegraph")} shows how the matches tie the players together. <code>elo.js</code>
fits every game at once, so a level that never met Maia still gets a rating through the players it did meet. Games
between neighbours measure the gaps; games against Maia fix where the whole ladder sits.</p>
${graphSvg}
${figcap("tunegraph", `Every pair that played in the tuning. A mark is a player at its fitted rating: Maia (top row,
squares), a level (middle row), or another setting tried (bottom row). A line is a pair&rsquo;s matches; its width grows
with the games. Maia-1900 alone has a fixed rating, ${data.anchor["maia-1900"]}.`)}
<table class="data"><tr><th>level</th><th>depth</th><th>vision</th><th>check</th><th>games</th><th>vs Maia</th><th>rating</th>
<th>95%</th><th>target</th><th>gap</th></tr>
${rows.join("\n")}</table>
<p>Each level played Maia-1100, Maia-1500, or Maia-1900 and other levels. ${tried} other settings played in the
tuning too: ${thousands(data.games)} games in ${data.matches.length} matches. <code>elo.js</code> fits all the games at
once and holds Maia-1900 at ${data.anchor["maia-1900"]}. The fit puts ${maias.filter((m) => m.player !== "maia-1900").map((m) => `${named(m.player)} at ${m.elo}`).join(" and ")}.
The 95% intervals come from 200 bootstrap samples of the games. Each side of a match has its own <code>Skill_Seed</code>,
so two levels do not share one blind spot. A match stops after 24 games if one side scores over 85%. The matches took
${Math.round(minutes)}min at concurrency ${data.concurrency}, with cutechess seeds per match (${ref("openbench")}).</p>
<p>The targets lie ${Math.round(gap)} apart. ${passed.length} of the ${gaps.length} gaps lie within 30 of that.
Level&nbsp;10 is at ${top.elo}, ${signed(top.elo - top.target)} from its target.${below.length ? ` Levels
${below.map((l) => l.level).join(", ")} played under a quarter of their games against Maia, so their ratings rest
mostly on games between levels.` : ""} Level&nbsp;1 is a random mover and has no rating. ${ref("match")} rates
level&nbsp;10 again from its cached runs. The table below lists the ${shown.length} matches between levels and Maia.</p>
<table class="data"><tr><th class="l">player</th><th class="l">opponent</th><th>W-L-D</th><th>score</th></tr>
${games}</table>`);
  }
  // ---- OpenBench's 8-move book: why matches start from it.
  function openBench() {
    const epd = read("extra", "tools", "8moves_v3.epd").split(/\r?\n/).filter(Boolean);
    const fields = epd.map((l) => l.split(" "));
    const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const balance = (placement) => [...placement].reduce((t, ch) =>
      /[a-z]/.test(ch) ? t - value[ch] : /[A-Z]/.test(ch) ? t + value[ch.toLowerCase()] : t, 0);
    const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
    const balances = count(fields.map((f) => Math.sign(balance(f[0]))));
    const rights = count(fields.map((f) => f[2]));
    const full = fields.filter((f) => f[0].replace(/[^a-z]/gi, "").length === 32).length;
    const whiteToMove = fields.filter((f) => f[1] === "w").length;
    const unique = new Set(fields.map((f) => f.slice(0, 4).join(" "))).size;
    if (whiteToMove !== epd.length) throw new Error("openbench: expected White to move in every position");
    const samples = [0, 1, Math.floor(epd.length / 2)].map((i) => ({ i, fen: epd[i] }));
    const share = (n) => `${thousands(n)} (${pct(n / epd.length)})`;
    return sheet("const LEVEL_SETTINGS", "developing", `<h2>Where matches start</h2>
<div class="trio">${samples.map(({ i, fen }) => `<div>${board(fen)}<p>line ${thousands(i + 1)}</p></div>`).join("")}</div>
${figcap("openbench", `Three of the ${thousands(epd.length)} positions in <code>extra/tools/8moves_v3.epd</code>, the opening book of
OpenBench (Andrew Grant&rsquo;s testing framework). Each is a position after eight moves a side, White to move.`)}
<p>A level is deterministic: <code>match.js</code> sends <code>go infinite</code> (<code>tc=inf</code>) and each level stops at its own
depth, so two levels started from the same position play the same game every time. The book is what makes 400 games 400 different
games. <code>match.js</code> passes cutechess <code>-openings file=8moves_v3.epd order=random</code> with
<code>-srand</code> set to the match&rsquo;s seed, so the order is random but repeatable, and <code>-repeat</code> with
<code>-games 2</code>: each opening is played twice, the colours swapped, so an opening that favours one side favours both
players once.</p>
<table class="data"><tr><th class="l">in the book</th><th>positions</th></tr>
${row(["all", thousands(epd.length)])}
${row(["distinct (board, side, castling, en passant)", thousands(unique)])}
${row(["material level", share(balances.get(0) ?? 0)])}
${row(["White a pawn or more up / down", `${share(balances.get(1) ?? 0)} / ${share(balances.get(-1) ?? 0)}`])}
${row(["no captures yet (32 pieces)", share(full)])}
${[...rights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([r, n]) =>
      row([r === "-" ? "neither side may castle" : `castling rights <code>${r}</code>`, share(n)])).join("\n")}
</table>
<p>The positions are ordinary openings, mostly level, with castling still to come in most: the book varies the game without
handing either player a won position. A 400-game match uses 200 of them, so two matches with different seeds share few
openings. Each ladder match has its own seed (${ref("ladderdata")}). <code>--book none</code> starts every game from the initial position, and
<code>--book FILE</code> plays another EPD in order, as Chess960 matches must (<code>--variant 960</code>).</p>`);
  }

  // ---- The perft suites: what checks the move generator, and against whose counts.
  function perftSuites() {
    const course = read("extra", "course", "tests", "course.js");
    const named = (name) => {
      const hit = course.match(new RegExp(`export const ${name} =\\s*"([^"]+)"`));
      if (!hit) throw new Error(`perft suites: no ${name} in course.js`);
      return hit[1];
    };
    const step = read("extra", "course", "tests", "step-12.test.js");
    const tests = [...step.matchAll(/\[(START|KIWIPETE|"[^"]+"), (\d+), (\d+)\],/g)]
      .map((m) => ({ fen: m[1].startsWith('"') ? m[1].slice(1, -1) : named(m[1]), depth: Number(m[2]), nodes: Number(m[3]) }));
    if (tests.length < 4) throw new Error("perft suites: step-12.test.js lost its perft table");
    const f960 = step.match(/const F960 = "([^"]+)"/)[1];
    const f960Counts = step.match(/\.toEqual\(\[([\d, ]+)\]\)/)[1].split(",").map(Number);
    const diff = read("extra", "tools", "uci-diff.js");
    const diffPerfts = (diff.match(/"perft \d+"/g) ?? []).length;
    const testRows = tests.map((t) => `<tr><td class="f">${escape(t.fen.split(" ").slice(0, 2).join(" "))}</td><td>${t.depth}</td><td>${thousands(t.nodes)}</td></tr>`);
    const f960Row = `<tr><td class="f">${escape(f960.split(" ").slice(0, 2).join(" "))}</td><td>1&ndash;${f960Counts.length}</td><td>${f960Counts.map(thousands).join(", ")}</td></tr>`;
    return sheet("function bench(", "", `<h2>The perft suites</h2>
<p><code>perft()</code> counts the leaves of the legal-move tree to a depth. Each count must equal one published for the same position.
Two suites check <code>engine.ts</code> this way. The <code>bench</code> node counts check the search instead.</p>
<table class="data"><tr><th class="l">step-12.test.js (bun test)</th><th>depth</th><th>nodes</th></tr>
${testRows.join("\n")}
${f960Row}</table>
${figcap("perfttests", `The perft positions in <code>extra/course/tests/step-12.test.js</code>: the start, Kiwipete, and perft
positions 3&ndash;6 of the Chess Programming Wiki, then one Chess960 position. Each test also checks that <code>perft()</code>
leaves the position unchanged. <code>bun extra/course/run.js 25 engine.ts</code> runs them against <code>engine.ts</code>.`)}
<p>The second suite is <code>uci-diff.js</code>. Its scripts hold ${diffPerfts} <code>perft</code> commands. It compares their
output line by line with another engine&rsquo;s output, and so checks a port to another language.</p>`);
  }
  // ---- Where the piece-square numbers come from.
  function psqProvenance() {
    const start = lineOf("function psqBonus(") - 1;
    const end = lines.findIndex((l, i) => i > start && l.trimEnd() === "}");
    const ts = `const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;\n${lines.slice(start, end + 1).join("\n")}`;
    const psqBonus = new Function(`${new Bun.Transpiler({ loader: "ts" }).transformSync(ts)}\nreturn psqBonus;`)();
    const values = (re) => {
      const hit = lines.find((l) => re.test(l));
      if (!hit) throw new Error(`psq provenance: no ${re}`);
      return hit.match(/\[(.*)\]/)[1].split(",").map(Number).slice(1, 6);
    };
    const value = values(/^const VALUE/);
    if (value.join() !== "100,300,300,500,900") throw new Error(`psq provenance: VALUE is ${value}`);
    const endgame = Number(lines.find((l) => /^const ENDGAME_MATERIAL = \d+;/.test(l)).match(/\d+/)[0]);
    const squares = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
    const span = (type, phase) => {
      const vs = squares.filter(([, r]) => type !== 1 || (r > 0 && r < 7)).map(([f, r]) => psqBonus(type, f, r)[phase]);
      return [Math.min(...vs), Math.max(...vs)];
    };
    const n = (v) => v < 0 ? `&#8722;${-v}` : `${v}`;
    const range = (type, phase) => span(type, phase).map(n).join("&hellip;");
    const terms = [
      [1, "Pawn", "+10 on d4 e4 d5 e5", "10 a rank advanced"],
      [2, "Knight", "10 &times; c; &#8722;10 on the back rank", "10 &times; c"],
      [3, "Bishop", "10 &times; c; &#8722;10 on the back rank", "10 &times; c"],
      [4, "Rook", "+20 on the seventh", "+20 on the seventh"],
      [5, "Queen", "0", "10 &times; c"],
      [6, "King", "+20 on a&ndash;c or f&ndash;h; &#8722;20 a rank up (to &#8722;40)", "20 &times; c"],
    ];
    // The ranges as bars on one centipawn scale: middlegame dark, endgame light.
    const spans = terms.map(([type, name]) => ({ name, mg: span(type, 0), eg: span(type, 1) }));
    const all = spans.flatMap((s) => [...s.mg, ...s.eg]);
    const [lo, hi] = [Math.floor(Math.min(...all) / 30) * 30, Math.ceil(Math.max(...all) / 30) * 30];
    const [left, width, rowH, top] = [46, 270, 17, 4];
    const x = (v) => left + width * (v - lo) / (hi - lo);
    const ticks = Array.from({ length: (hi - lo) / 30 + 1 }, (_, i) => lo + 30 * i);
    const height = top + spans.length * rowH + 16;
    const bar = ([a, b], y, fill) => `<rect x="${x(a)}" y="${y}" width="${Math.max(x(b) - x(a), 1.2)}" height="5.5" fill="${fill}" stroke="#333" stroke-width="0.5"/>`;
    const chart = `<svg class="bars" viewBox="0 0 ${left + width + 80} ${height}" width="${left + width + 80}pt" height="${height}pt">
${ticks.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${height - 14}" stroke="${t === 0 ? "#000" : "#ccc"}" stroke-width="${t === 0 ? 0.7 : 0.4}"/>
<text x="${x(t)}" y="${height - 5}" text-anchor="middle">${n(t)}</text>`).join("\n")}
${spans.map((s, i) => {
    const y = top + i * rowH + 2.5;
    return `<text x="0" y="${y + 8.5}">${s.name}</text>${bar(s.mg, y, "#555")}${bar(s.eg, y + 6.5, "#ddd")}`;
  }).join("\n")}
<rect x="${left + width + 10}" y="${top + 2}" width="9" height="5.5" fill="#555" stroke="#333" stroke-width="0.5"/><text x="${left + width + 22}" y="${top + 7.5}">middlegame</text>
<rect x="${left + width + 10}" y="${top + 12}" width="9" height="5.5" fill="#ddd" stroke="#333" stroke-width="0.5"/><text x="${left + width + 22}" y="${top + 17.5}">endgame</text>
</svg>`;
    return sheet("const [PSQ_MG, PSQ_EG]", "", `<h2>Where the piece values and square bonuses come from</h2>
<table class="data"><tr><th class="l">piece</th><th class="l">middlegame</th><th>range</th><th class="l">endgame</th><th>range</th></tr>
${terms.map(([type, name, m, e]) => `<tr><td>${name}</td><td class="l">${m}</td><td>${range(type, 0)}</td><td class="l">${e}</td><td>${range(type, 1)}</td></tr>`).join("\n")}
</table>
${chart}
${figcap("psqterms", `Each piece&rsquo;s bonus, term by term, in centipawns, with the range it spans, drawn below on one scale;
computed from <code>psqBonus()</code> (<span class="srcln">line ${start + 1}</span>). <code>c</code> is the ring a square is on (${ref("rings")}).`)}
<p>Every number here is a multiple of 10, so a person can add up <code>evaluate()</code> by hand.
<code>VALUE</code> (line ${lineOf("const VALUE")}) gives ${value.join(", ")} for pawn to queen, in both phases.
These are the textbook 1, 3, 3, 5, and 9 points, times 100. Each bonus turns a rule from chess teaching into arithmetic.
Minor pieces go to the centre, and pawns go forward in the endgame. Rooks go to the seventh rank.
The king stays on a wing in the middlegame and walks to the centre in the endgame.
No bonus is bigger than ${Math.max(...all.map(Math.abs))}, so a pawn (${value[0]}) outweighs every one.
The endgame column applies when the pieces other than pawns and kings are worth ${endgame} or less (<code>ENDGAME_MATERIAL</code>).</p>`);
  }

  return [ladder(), openBench(), perftSuites(), psqProvenance()];
}
