// Note pages for the noprose book only: a glossary, and measurements in place of argument.
// build-pdf.js wires noproseSheets() into print-notes.js for its build; `lines` is engine.ts.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { cached } from "../tools/figure-cache.js";

export const noproseCss = `
table.gloss { border-collapse: collapse; margin: 0.2em 0 0.4em; font-size: 0.9em; line-height: 1.25; }
table.gloss tr { break-inside: avoid; }
table.gloss td { vertical-align: baseline; padding: 0.08em 0; }
table.gloss td.term { font-weight: bold; white-space: nowrap; padding-right: 0.8em; }
table.gloss td.ln { color: #777; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
table.gloss td.ln { padding-right: 0.8em; font-size: 0.85em; }
table.gloss td.def { max-width: 44em; }
table.gloss pre.out { margin: 0.2em 0; }
table.measure { border-collapse: collapse; margin: 0.4em 0 0.6em; }
table.measure th, table.measure td { padding: 0.15em 0.9em 0.15em 0; text-align: right; white-space: nowrap; }
table.measure th { font-weight: normal; color: #555; border-bottom: 0.6pt solid #999; }
table.measure td:first-child, table.measure th:first-child { text-align: left; }
table.measure td code { font-size: 0.85em; }
`;

const edgeCss = `
div.edges { display: flex; justify-content: center; gap: 14pt; margin: 0.5em 0 0.2em; }
div.edges figure { margin: 0; }
div.edges figcaption { text-align: center; font-size: 8pt; margin-top: 0.25em; }
table.edge { border-collapse: collapse; font: 5.8pt Consolas, monospace; }
table.edge td { width: 22pt; height: 21pt; padding: 0; text-align: center; border: 0.4pt solid #aaa; color: #999; line-height: 1.1; }
table.edge td.l { background: #fff; } table.edge td.d { background: #e6e6e6; }
table.edge td.off { background: #fff; border-style: dashed; }
table.edge td b { display: block; font: bold 7pt Consolas, monospace; color: #111; }
table.edge td.t { color: #111; }
table.edge img { width: 16pt; height: 16pt; display: block; margin: auto; }
div.compass { display: grid; grid-template-columns: repeat(5, auto); justify-content: center; align-items: center;
  gap: 4pt 10pt; margin: 0.4em 0 0; break-inside: avoid; }
div.compass pre.ops { margin: 0; justify-self: center; }
div.compass div.from { text-align: center; font: bold 7pt Consolas, monospace; }
div.compass div.from img { width: 18pt; height: 18pt; display: block; margin: auto; }
`;

// Steps from squares at the edge of the 0x88 board, for the board-layout note (patched in by build-pdf.js):
// each piece's window of the grid, its step targets bold, and the knight's arithmetic, checked with onBoard().
export function edgeSamples({ pieceImg, figcap, enginePath, engineJs, createContext, runInContext }) {
  const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
  runInContext(engineJs(enginePath), context);
  const c = runInContext("({ onBoard, KNIGHT_OFFSETS, ROOK_OFFSETS, KING_OFFSETS })", context);
  const hex = (n) => "0x" + n.toString(16).toUpperCase().padStart(2, "0");
  const label = (sq) => sq < 0 ? `&#8722;${-sq}` : hex(sq);
  const name = (sq) => "abcdefgh"[sq & 7] + ((sq >> 4) + 1);
  const inside = (rank, file) => rank >= 0 && rank < 8 && file >= 0 && file < 8;
  const why = (sq) => sq < 0 ? "off: below rank 1" : sq > 0x7f ? "off: above rank 8" : "off: right half";

  const sample = (piece, from, offsets, title) => {
    const [rank0, file0] = [from >> 4, from & 7];
    const rows = [2, 1, 0, -1, -2].map((dr) => [-2, -1, 0, 1, 2].map((df) => {
      const [rank, file] = [rank0 + dr, file0 + df];
      const sq = 16 * rank + file, on = inside(rank, file);
      const shade = on ? ((rank + file) % 2 ? "l" : "d") : "off";
      if (inside(rank, file) !== c.onBoard(sq)) throw new Error(`edge samples: onBoard(${sq}) disagrees with the grid`);
      const text = sq === from ? pieceImg(piece)
        : offsets.includes(sq - from) ? `<b>${label(sq)}</b>${on ? name(sq) : hex(sq & 0x88)}`
        : label(sq);
      return `<td class="${shade}${offsets.includes(sq - from) ? " t" : ""}">${text}</td>`;
    }));
    return `<figure><table class="edge">${rows.map((r) => `<tr>${r.join("")}</tr>`).join("")}</table>
<figcaption>${title}</figcaption></figure>`;
  };

  const h1 = 0x07;
  const plain = (sq) => sq < 0 ? String(sq) : hex(sq);
  // Each step's arithmetic sits in a 5x5 grid at the cell the step lands on, the knight in the middle:
  // the two steps up are on top, the two steps down at the bottom, and the left and right pairs at the sides.
  const arithmetic = c.KNIGHT_OFFSETS.map((off) => {
    const sq = h1 + off, dr = Math.round(off / 16), df = off - 16 * dr;
    const text = [`h1 ${off > 0 ? "+" : "-"} ${Math.abs(off)} = ${plain(sq)}`,
      `${plain(sq)} & 0x88 = ${hex(sq & 0x88)}`, c.onBoard(sq) ? `on: ${name(sq)}` : why(sq)]
      .join("\n").replace(/&/g, "&amp;").replace(/-/g, "&#8722;");
    return `<pre class="ops" style="grid-row: ${3 - dr}; grid-column: ${3 + df}">${text}</pre>`;
  }).join("\n") + `\n<div class="from" style="grid-row: 3; grid-column: 3">${pieceImg("N")}h1</div>`;
  return `<style>${edgeCss}</style><div class="edges">
${sample("N", h1, c.KNIGHT_OFFSETS, "Knight on h1")}
${sample("R", 0x77, c.ROOK_OFFSETS, "Rook on h8")}
${sample("K", 0x00, c.KING_OFFSETS, "King on a1")}
</div>
${figcap("edges", `Steps from the edge. Each grid is the 0x88 board around the piece; dashed cells are off the board,
labelled with the number a step lands on. Bold cells are one step away: on the board they show the square, off it
the nonzero <code>sq &amp; 0x88</code> that <code>onBoard()</code> rejects. A step left from file a wraps into the
row below (a1 + 15 = 0x0F, right half); a step below rank 1 is negative, so bit 7 is set. Below, the knight&rsquo;s
eight steps from h1, each placed in the direction it moves: up, down, left, or right.`)}
<div class="compass">${arithmetic}</div>`;
}

// A sheet's part, if any, is for the manual (extra/book), which sorts sheets into parts; this book ignores it.
// A small run of each dev tool, in order (elo.js and blunders.py read the match's games; plot.py draws the
// project's ladder, as two levels from a 20-game match make no curve), made when
// the book is built and kept in the figure cache until a tool, the engine, or a command changes. They run from
// the repo root in a scratch directory, shown as out/. head/tail trim long output; input is a UCI session.
const DEVTOOL_SAMPLES = {
  "match.js": { cmd: "bun extra/tools/match.js L2 L4 20 --time 0.05 \\\n  --seed 7 --tag sample --out out" },
  "elo.js": { cmd: "bun extra/tools/elo.js --anchor L2=800 \\\n  --json out/elo.json out/sample.pgn" },
  "blunders.py": { cmd: "python extra/tools/blunders.py --depth 8 \\\n  --out out/blunders.json out/sample.pgn" },
  "plot.py": { cmd: "python extra/tools/plot.py --elo docs/skill-curve.json \\\n  --style docs/style.json --out out/curve.png \\\n  --style-out out/style.png", image: "curve.png" },
  "tune.js": { cmd: "bun extra/tools/tune.js --simulate --tag sample --out out", head: 7, tail: 11 },
  "uci-diff.js": { cmd: "bun run diff bun engine.ts", head: 3, tail: 1 },
  "book-engine.js": {
    cmd: "PEDAGOG_APP_BOOK=hedgehog bun extra/tools/book-engine.js",
    input: ["setoption name Skill_Level value 10", "position startpos", "go depth 3",
      "position startpos moves a2a3 h7h6 h2h3", "go depth 3"],
  },
};

function devToolSamples() {
  const repo = process.env.PEDAGOG_REPO_ROOT ?? resolve(import.meta.dir, "../..");
  const files = ["engine.ts", "package.json", "extra/web/book.js", "extra/web/books.js", "extra/variants/engine-classic/engine-classic.ts",
    "extra/tools/cli.js", "docs/skill-curve.json", "docs/style.json", ...Object.keys(DEVTOOL_SAMPLES).map((name) => `extra/tools/${name}`)];
  const inputs = [DEVTOOL_SAMPLES, files.map((f) => readFileSync(resolve(repo, f), "utf8"))];
  return cached("devtool-samples", inputs, () => {
    const dir = mkdtempSync(join(tmpdir(), "pedagog-devtools-"));
    const shown = (text) => [dir, relative(repo, dir)].reduce((t, p) => t.split(p).join("out"), text).replace(/\\/g, "/");
    try {
      return Object.fromEntries(Object.entries(DEVTOOL_SAMPLES).map(([name, s]) => {
        const words = s.cmd.replace(/\\\n/g, " ").split(/\s+/);
        const isEnv = (w) => /^[A-Z_]+=/.test(w);
        const env = Object.fromEntries(words.filter(isEnv).map((w) => w.split("=")));
        const [exe, ...args] = words.filter((w) => !isEnv(w)).map((w) => w.replace(/^out(?=\/|$)/, dir));
        const run = spawnSync(exe === "bun" ? process.execPath : exe, args, {
          cwd: repo, encoding: "utf8", maxBuffer: 1 << 26, input: s.input && `${s.input.join("\n")}\n`,
          env: { ...process.env, ...env, PYTHONIOENCODING: "utf-8" },
        });
        if (run.status !== 0) throw new Error(`dev tool sample ${name} failed (${run.status}):\n${(run.stderr ?? "").slice(-2000)}`);
        const image = s.image && readFileSync(join(dir, s.image)).toString("base64");
        return [name, { out: shown(run.stdout.trimEnd()), image }];
      }));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export function noproseSheets({ lines, figcap, ref, escape, thousands, enginePath, engineJs, createContext, runInContext }) {
  // The line of `text`, which must occur exactly once: a moved comment must not silently cite the wrong line.
  const at = (text) => {
    const hits = lines.flatMap((line, i) => line.includes(text) ? [i + 1] : []);
    if (hits.length !== 1) throw new Error(`noprose notes: "${text}" is on ${hits.length} lines`);
    return hits[0];
  };
  // The line of "// Step n." in the function that starts at `start`.
  const step = (start, n) => {
    const from = at(start);
    const i = lines.findIndex((line, k) => k >= from && line.includes(`// Step ${n}.`));
    if (i < 0) throw new Error(`noprose notes: no Step ${n} after ${start}`);
    return i + 1;
  };
  const code = (s) => `<code>${s}</code>`;

  // ---- Glossary: each term once, with the line where the code first uses it.
  function glossary() {
    const terms = [
      ["call tree", lines.findIndex((line) => /^ {3}S1\s{2}/.test(line)) + 1, `Opens each section with functions: its
        functions, each under the one that calls it; a root is called by nothing in its section.`],
      ["0x88 board", at("type Square = number"), `A 16 &times; 8 array of which only the left half is the board: a square
        is off it when <code>sq &amp; 0x88</code> is nonzero (${code("onBoard()")}). How it is made: ${ref("mk8")}&ndash;${ref("mkbits")}.`],
      ["centipawn", at("type Score = number"), "A hundredth of a pawn, the unit of every score."],
      ["ply", at("const MAX_PLY"), "One move by one side. <i>ply</i> counts plies from the root."],
      ["depth, draft", step("function think(", 4), `Depth: how many plies an iteration looks ahead.
        Draft: the plies still to go at a node; it falls as ply rises.`],
      ["root", at("root(pos: Position, depth: number)"), "The position being searched for a move to play."],
      ["node", at("countNodeAndCheckStop(): boolean {"), "One position visited by the search."],
      ["leaf", step("  search(", 3), "A node searched no deeper: draft 0. It is scored by static evaluation."],
      ["static evaluation", at("function evaluate("), "A score from the position as it stands, without search."],
      ["negamax", at("  search("), `Minimax with one function for both sides: a position is worth to the side to move
        the negative of what the best reply is worth to the opponent, <code>score = -child.score</code>.`],
      ["alpha, beta", at("pos: Position, alpha: Score, beta: Score"), "The window of scores that can still change a choice higher up:"],
      ["beta cutoff", step("  search(", 5), `A move scores beta or more: the opponent, who can hold us to beta
        elsewhere, will not allow this position, so its other moves need not be searched.`],
      ["alpha-beta", at("const child = this.search(next, -beta, -Math.max(alpha"), `Negamax that passes the window down,
        negated and swapped, <code>(-beta, -alpha)</code>, and cuts off. Same score as negamax, fewer nodes (${ref("measure")}).`],
      ["principal variation", at("type Pv = readonly Move[]"), "PV: the line of best play for both sides found by the search."],
      ["iterative deepening", step("function think(", 4), `Searching to depth 1, then 2, and so on, keeping the last finished depth (${ref("deepening")}).`],
      ["move ordering", at("function orderMoves("), "The order moves are tried in; alpha-beta cuts off sooner when the best comes first."],
      ["mate score", at("const MATE = 32000"), "MATE minus the plies to mate: a nearer mate scores higher."],
      ["pseudo-legal", at("function generateMoves("), "A move that obeys how pieces move but may leave its own king in check."],
      ["hand key", at("function handKey("), `A number 0&ndash;96 for the skill levels: each piece&rsquo;s code times its
        square&rsquo;s number, summed mod 97 (${code("handKey()")}).`],
      ["FEN", at("function parseFen("), "Forsyth&ndash;Edwards Notation: a position as one line of text."],
      ["UCI", at("function uciCommand("), "Universal Chess Interface: the text protocol between a GUI and an engine."],
      ["piece-square table", at("function psqBonus("), "A bonus for each piece on each square."],
      ["endgame", at("const ENDGAME_MATERIAL"), `A position whose pieces other than pawns and kings are worth
        ENDGAME_MATERIAL or less; ${code("evaluate()")} then uses the endgame table.`],
      ["vision, look", at("function seesMove("), "Vision: a level&rsquo;s chance, out of 97, of noticing a move. A look: a number 0&ndash;96 from <code>glance()</code>, compared with it."],
      ["seed", at("function skillFor("), "Picks which of a level&rsquo;s deterministic opponents plays (Skill_Seed, 1&ndash;96)."],
      ["perft", at("function perft("), "Counting the leaves of the legal-move tree to a depth, to test the move generator."],
      ["bench", at("function bench("), "A fixed search of fixed positions; its node count is a signature of the search."],
      ["Chess960", at("function castlingFromFen("), "Chess with the back rank shuffled; castling rights name a rook&rsquo;s file."],
    ];
    const window = `<pre class="out">-INF ---------- alpha ======== beta ---------- +INF
      no better than      worth      the opponent
      what we have       finding     won't allow</pre>`;
    const treeKey = `<pre class="out">f()  &lt;- g(), h()   called by g, h in other sections
f()  &lt;- start-up   runs when the file loads
f()  (above)       shown earlier, with its calls
f()  (recursive)   calls back up this branch</pre>`;
    const rows = [...terms].sort((a, b) => a[1] - b[1]).map(([term, line, def]) =>
      `<tr><td class="ln">${line}</td><td class="term">${term}</td><td class="def">${def}${term === "call tree" ? treeKey : ""}${term === "alpha, beta" ? window +
        `alpha: the best score already assured, by a move tried here or by an ancestor. beta: the most the opponent will
        allow, as they already have a line that holds us to it.` : ""}</td></tr>`);
    return {
      anchor: '"use strict";',
      html: `<style>${noproseCss}</style>
<h2>Glossary</h2>
<p>Each term once, with the line where the code first uses it. Comments use these words without explaining them.</p>
<table class="gloss">${rows.join("\n")}</table>`,
    };
  }

  // ---- Measurements: the engine with one part taken out, on the bench positions. Each variant is a source edit,
  // shown; all must give the same root scores, so only the work differs.
  function measurements() {
    const js = engineJs(enginePath);
    const variants = [
      ["engine.ts", null, js],
      ["no move ordering", ["orderMoves(pos, generateMoves(pos))", "generateMoves(pos)"],
        js.replace(/orderMoves\(pos, generateMoves\(pos\)\)/, "generateMoves(pos)")],
      ["no iterative deepening", ["search.root(pos, 1)", "search.root(pos, maxDepth)"],
        js.replace(/report\(1, search\.root\(pos, 1\)\)/, "report(maxDepth, search.root(pos, maxDepth))")
          .replace(/for \(let depth = 2; depth <= maxDepth/, "for (let depth = maxDepth + 1; depth <= maxDepth")],
      ["negamax, no alpha-beta", ["search(next, -beta, -Math.max(alpha, bestScore), ...)", "search(next, -INF, INF, ...)"],
        js.replace(/this\.search\(next, -beta, -Math\.max\(alpha, bestScore\),/, "this.search(next, -INF, INF,")
          .replace(/if \(score >= beta\)\s*break;/, "")],
    ];
    variants.slice(1).forEach(([name, , src]) => { if (src === js) throw new Error(`measurements: ${name} edit did not apply`); });
    const DEPTHS = [3, 4];
    const run = (src, depth) => {
      const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
      runInContext(src, context);
      const c = runInContext("({ parseFen, think, skillFor, limitsFor, BENCH_FENS, SKILL_MAX })", context);
      return c.BENCH_FENS.reduce(({ nodes, scores }, fen) => {
        const pos = c.parseFen(fen);
        const r = c.think(pos, c.limitsFor({ depth }, pos.sideToMove, c.SKILL_MAX), c.skillFor(c.SKILL_MAX, 1),
          { now: () => 0, shouldStop: () => false, onInfo() {} });
        return { nodes: nodes + r.nodes, scores: [...scores, r.score] };
      }, { nodes: 0, scores: [] });
    };
    const results = cached("measurements", [run.toString(), DEPTHS, variants],
      () => variants.map(([name, edit, src]) => [name, edit, DEPTHS.map((d) => run(src, d))]));
    DEPTHS.forEach((d, k) => results.forEach(([name, , r]) => {
      if (r[k].scores.join() !== results[0][2][k].scores.join()) throw new Error(`measurements: ${name} changes a score at depth ${d}`);
    }));
    const rows = results.map(([name, edit, r]) => `<tr><td>${name}${edit ? `<br><code>${escape(edit[0])}</code> &rarr; <code>${escape(edit[1])}</code>` : ""}</td>
${r.map((x, k) => `<td>${thousands(x.nodes)}</td><td>${(x.nodes / results[0][2][k].nodes).toFixed(1)}&times;</td>`).join("")}</tr>`);
    return {
      anchor: "function isCapture(",
      html: `<h2>What each part is worth</h2>
<table class="measure"><tr><th></th>${DEPTHS.map((d) => `<th>depth ${d}</th><th></th>`).join("")}</tr>
${rows.join("\n")}</table>
${figcap("measure", `Nodes searched for the ${results[0][2][0].scores.length} bench positions at SKILL_MAX, with one part
of the search taken out by the source edit shown. All four give the same root score for every position, at both depths.`)}
<p>Computed when the book is built. Move ordering and alpha-beta pay for themselves; iterative deepening costs
nodes and is kept for time control (${ref("deepening")}).</p>`,
    };
  }

  // The invariant of think() Step 4 as a strip: `bestDepth` holds each finished depth from its end until the next one
  // ends, or until `end`. Nothing is drawn before depth 1 ends: no limit is checked until then.
  const BEST_CSS = `.tree rect.best-0 { fill: #e6e6e6; stroke: #555; stroke-width: 0.5; }
.tree rect.best-1 { fill: #fff; stroke: #555; stroke-width: 0.5; }`;
  const bestTrack = (y, x, finished, end) => `<text x="${x(0) - 4}" y="${y + 3}" text-anchor="end" class="small-label">bestDepth</text>` +
    finished.map((d, i) => {
      const from = x(d.to), w = Math.max(0.8, x(i + 1 < finished.length ? finished[i + 1].to : end) - from);
      return `<rect x="${from}" y="${y - 5}" width="${w}" height="10" class="best-${(finished.length - 1 - i) % 2}"/>` +
        (w > 36 ? `<text x="${from + w / 2}" y="${y + 3}" text-anchor="middle" class="small-label">depth ${d.depth}</text>` : "");
    }).join("");

  // ---- The window of search() Step 4, move by move: a sketch with made-up scores, stepped through Step 5's rules.
  function searchWindow() {
    const ALPHA = 20, BETA = 60, LO = -40, HI = 100;
    const tried = [["a", -15], ["b", 35], ["c", 25], ["d", 75], ["e", null]];
    // Step 5 as engine.ts has it; each row is the state before the move (lo, prevBest) and after it (best, cut).
    const rows = tried.reduce((acc, [move, score]) => {
      const prev = acc.at(-1) ?? { best: -Infinity, cut: false };
      if (prev.cut || prev.skipped) return [...acc, { move, skipped: true, best: prev.best }];
      const better = score > prev.best, raises = better && score > ALPHA;
      return [...acc, { move, score, lo: Math.max(ALPHA, prev.best), prevBest: prev.best,
        best: Math.max(prev.best, score), better, raises, cut: raises && score >= BETA }];
    }, []);
    const kinds = rows.map((r) => r.skipped ? "skip" : r.cut ? "cut" : r.raises ? "raise" : r.better ? "low" : "worse");
    if (["low", "raise", "worse", "cut", "skip"].some((k) => !kinds.includes(k)))
      throw new Error("search window: the sketch no longer shows every case of Step 5");

    const W = 470, x0 = 52, x1 = 270, top = 30, rowH = 22;
    const x = (v) => x0 + (x1 - x0) * (v - LO) / (HI - LO);
    const say = (r) => r.skipped ? "not searched" : r.cut ? `${r.score} &#8805; beta: cut off`
      : r.raises ? `${r.score}: best, and above alpha: keep its line`
      : r.better ? `${r.score}: best so far, but not above alpha` : `${r.score}: not above best (${r.prevBest})`;
    const body = rows.map((r, i) => {
      const y = top + i * rowH;
      const label = `<text x="8" y="${y + 3.5}">move ${r.move}</text>`;
      if (r.skipped) return `${label}<text x="${x1 + 12}" y="${y + 3.5}" class="small-label">not searched: the loop has ended</text>`;
      return `${label}<line x1="${x(LO)}" y1="${y}" x2="${x(HI)}" y2="${y}" class="sw-ax"/>` +
        `<rect x="${x(r.lo)}" y="${y - 5}" width="${x(BETA) - x(r.lo)}" height="10" class="sw-win"/>` +
        `<circle cx="${x(r.score)}" cy="${y}" r="2.6" class="sw-${r.raises ? "up" : "sc"}"/>` +
        `<text x="${x1 + 12}" y="${y + 3.5}" class="small-label">${say(r)}</text>`;
    });
    const bottom = top + (rows.length - 1) * rowH + 12, markEnd = top + rows.filter((r) => !r.skipped).length * rowH - 12;
    const mark = (v, name) => `<line x1="${x(v)}" y1="12" x2="${x(v)}" y2="${markEnd}" class="horizon"/>` +
      `<text x="${x(v)}" y="9" text-anchor="middle" class="call">${name} ${v}</text>`;
    const ticks = [-40, -20, 0, 20, 40, 60, 80, 100].map((v) =>
      `<line x1="${x(v)}" y1="${bottom}" x2="${x(v)}" y2="${bottom + 3}"/><text x="${x(v)}" y="${bottom + 12}" text-anchor="middle" class="small-label">${v}</text>`);
    const svg = `<svg class="tree" viewBox="0 0 ${W} ${bottom + 30}" width="${W}pt" height="${bottom + 30}pt">
<style>.tree line.sw-ax { stroke: #bbb; stroke-width: 0.6; } .tree rect.sw-win { fill: #e6e6e6; stroke: #555; stroke-width: 0.5; }
.tree circle.sw-sc { fill: #fff; stroke: #000; stroke-width: 1; } .tree circle.sw-up { fill: #000; stroke: #000; }</style>
${mark(ALPHA, "alpha")}${mark(BETA, "beta")}${body.join("\n")}
<line x1="${x(LO)}" y1="${bottom}" x2="${x(HI)}" y2="${bottom}"/>${ticks.join("")}
<text x="${(x0 + x1) / 2}" y="${bottom + 25}" text-anchor="middle" class="small-label">score, for the side to move here</text>
</svg>`;
    const lastSearched = rows.filter((r) => !r.skipped).at(-1);
    return {
      anchor: "// Step 5. Keep the best score",
      html: `<h2>The window, move by move</h2>
<p>The invariant of ${code("search()")} Step&nbsp;4 at one node, searched with alpha ${ALPHA} and beta ${BETA}. The
scores are made up; the rules applied to them are Step&nbsp;5&rsquo;s.</p>
${svg}
${figcap("abwindow", `Each row is one move. The band is the window it is searched in, max(alpha, bestScore) to beta;
the dot is the score it returns (negated), filled when it becomes the line. The band narrows only when a score beats
alpha, and move ${lastSearched.move}&rsquo;s ${lastSearched.score} reaches beta, so the loop ends. A score outside the band is a bound,
not exact, but enough to rank the move.`)}`,
    };
  }

  // ---- Iterative deepening, as it ran: `go nodes` from the start position, so the last depth is cut off.
  function iterativeDeepening() {
    const LIMIT = 250000;
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ newSession, uciCommand, parseFen, think, skillFor, limitsFor, SKILL_MAX, moveToUci })", context);
    const out = [];
    const io = { out: (line) => out.push(line), now: () => 0, shouldStop: () => false };
    c.uciCommand(c.uciCommand(c.newSession(), "position startpos", io), `go nodes ${LIMIT}`, io);
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const thinkTo = (go) => {
      const pos = c.parseFen(START);
      const infos = [];
      const r = c.think(pos, c.limitsFor(go, pos.sideToMove, c.SKILL_MAX), c.skillFor(c.SKILL_MAX, 1),
        { now: () => 0, shouldStop: () => false, onInfo: (x) => infos.push(x) });
      return { infos, total: r.nodes, move: c.moveToUci(r.pv[0], false) };
    };
    const run = thinkTo({ nodes: LIMIT });
    const done = run.infos.map((x) => ({ depth: x.depth, nodes: x.nodes, score: x.score, move: c.moveToUci(x.pv[0], false) }));
    const last = done[done.length - 1];
    const cut = { depth: last.depth + 1, nodes: run.total };
    const full = thinkTo({ depth: cut.depth }).infos.at(-1);
    const bestmove = out.find((l) => l.startsWith("bestmove")).split(" ")[1];
    if (bestmove !== last.move || run.move !== last.move || cut.nodes < LIMIT)
      throw new Error("iterative deepening: the run does not end as the figure says");

    const W = 470, x0 = 52, x1 = 430, rowH = 24, top = 10;
    const x = (n) => x0 + (x1 - x0) * n / LIMIT;
    const y = (d) => top + (d - 1) * rowH;
    const rows = [...done, cut].map((it, i) => {
      const from = i === 0 ? 0 : done[i - 1].nodes;
      const aborted = it === cut;
      const width = Math.max(1.5, x(it.nodes) - x(from));
      const label = aborted
        ? `<text x="${x(from) + 6}" y="${y(it.depth) + 4}" class="small-label">stopped at the limit: thrown away</text>`
        : `<text x="${x(from) + width + 5}" y="${y(it.depth) + 4}" class="move">${it.move} ${it.score > 0 ? "+" : ""}${it.score}</text>`;
      return `<text x="8" y="${y(it.depth) + 4}">depth ${it.depth}</text>` +
        `<rect x="${x(from)}" y="${y(it.depth) - 6}" width="${width}" height="12" class="${aborted ? "id-cut" : "id-done"}"/>${label}`;
    });
    const bestY = y(cut.depth) + 20, axisY = bestY + 16;
    const track = bestTrack(bestY, x, done.map((it) => ({ depth: it.depth, to: it.nodes })), cut.nodes);
    const ticks = [0, 50000, 100000, 150000, 200000, 250000].map((n) =>
      `<line x1="${x(n)}" y1="${axisY}" x2="${x(n)}" y2="${axisY + 4}"/><text x="${x(n)}" y="${axisY + 14}" text-anchor="middle" class="small-label">${thousands(n)}</text>`);
    const svg = `<svg class="tree" viewBox="0 0 ${W} ${axisY + 40}" width="${W}pt" height="${axisY + 40}pt">
<style>.tree rect.id-done { fill: #d9d9d9; stroke: #555; stroke-width: 0.6; }
.tree rect.id-cut { fill: #fff; stroke: #888; stroke-width: 0.8; stroke-dasharray: 3 2; }
${BEST_CSS}</style>
${rows.join("\n")}
${track}
<line x1="${x0}" y1="${axisY}" x2="${x1}" y2="${axisY}"/>${ticks.join("")}
<text x="${(x0 + x1) / 2}" y="${axisY + 30}" text-anchor="middle" class="small-label">nodes searched, in the order searched</text>
<line x1="${x(LIMIT)}" y1="${top - 10}" x2="${x(LIMIT)}" y2="${axisY}" class="horizon"/>
<text x="${x(LIMIT) - 4}" y="${top}" text-anchor="end" class="call">go nodes ${LIMIT}</text>
<text x="${x(LIMIT) - 4}" y="${y(last.depth) + 4}" text-anchor="end" class="call">bestmove ${bestmove}</text>
</svg>`;
    // What each iteration covers: a sketch tree, three moves per position, one panel per depth.
    const B = 3, PLIES = 3, panelW = 136, gap = 12, left = 34, plyY = (p) => 24 + p * 30;
    const leafX = (j) => 4 + j * (panelW - 8) / (B ** PLIES - 1);
    const nodeX = (p, i) => {
      const span = B ** (PLIES - p);
      return (leafX(i * span) + leafX(i * span + span - 1)) / 2;
    };
    const panel = (d) => {
      const px = left + (d - 1) * (panelW + gap);
      const state = (p) => p > d ? "off" : p === d ? "new" : "old";
      const plies = Array.from({ length: PLIES + 1 }, (_, p) => p);
      const edges = plies.slice(1).flatMap((p) => Array.from({ length: B ** p }, (_, i) =>
        `<line x1="${px + nodeX(p - 1, Math.floor(i / B))}" y1="${plyY(p - 1)}" x2="${px + nodeX(p, i)}" y2="${plyY(p)}" class="ite-${p > d ? "off" : "on"}"/>`));
      const nodes = plies.flatMap((p) => Array.from({ length: B ** p }, (_, i) =>
        `<circle cx="${px + nodeX(p, i)}" cy="${plyY(p)}" r="${p === 0 ? 3.5 : 2.3}" class="itn-${state(p)}"/>`));
      const it = done[d - 1], n = it.nodes - (d > 1 ? done[d - 2].nodes : 0);
      return `<text x="${px + panelW / 2}" y="10" text-anchor="middle">depth ${d}</text>${edges.join("")}${nodes.join("")}` +
        `<text x="${px + panelW / 2}" y="${plyY(PLIES) + 20}" text-anchor="middle" class="small-label">${thousands(n)} nodes in that run</text>`;
    };
    const plyLabels = Array.from({ length: PLIES + 1 }, (_, p) => `<text x="0" y="${plyY(p) + 3}" class="small-label">ply ${p}</text>`);
    const legendY = plyY(PLIES) + 40;
    const coverage = `<svg class="tree" viewBox="0 0 ${left + PLIES * panelW + (PLIES - 1) * gap} ${legendY + 8}" width="${left + PLIES * panelW + (PLIES - 1) * gap}pt" height="${legendY + 8}pt">
<style>.tree circle.itn-new { fill: #000; stroke: #000; } .tree circle.itn-old { fill: #999; stroke: #555; stroke-width: 0.5; }
.tree circle.itn-off { fill: #fff; stroke: #aaa; stroke-width: 0.6; } .tree line.ite-on { stroke: #333; stroke-width: 0.7; }
.tree line.ite-off { stroke: #bbb; stroke-width: 0.5; stroke-dasharray: 2 2; }</style>
${plyLabels.join("")}${[1, 2, 3].map(panel).join("\n")}
<circle cx="${left + 4}" cy="${legendY}" r="2.3" class="itn-old"/><text x="${left + 10}" y="${legendY + 3}" class="small-label">searched again</text>
<circle cx="${left + 110}" cy="${legendY}" r="2.3" class="itn-new"/><text x="${left + 116}" y="${legendY + 3}" class="small-label">new this depth: evaluated</text>
<circle cx="${left + 270}" cy="${legendY}" r="2.3" class="itn-off"/><text x="${left + 276}" y="${legendY + 3}" class="small-label">not reached</text>
</svg>`;
    const shown = out.map((l) => l.replace(" multipv 1", "").replace(/ nps \d+ time \d+/, ""));
    const alternates = done.every((it, i) => i === 0 || (it.score > done[i - 1].score) === (it.depth % 2 === 1));
    return {
      anchor: "// Step 4. Iterative deepening",
      html: `<h2>Iterative deepening, as it runs</h2>
${svg}
${figcap("deepening", `<code>think()</code> Step&nbsp;4 from the start position, told <code>go nodes ${LIMIT}</code>. Each bar is one
iteration, searched from scratch; its length is the nodes it took. The strip below is <code>bestDepth</code>, the
invariant of Step&nbsp;4: it is always the last finished depth, so it changes only when a depth ends, and never to
a depth cut off. Depth ${cut.depth} reaches the limit after
${thousands(cut.nodes - last.nodes)} of the ${thousands(full.nodes - last.nodes)} nodes it needs, so the engine plays
depth ${last.depth}&rsquo;s move, ${last.move}. (Finished, depth ${cut.depth} would have chosen
${c.moveToUci(full.pv[0], false)}.)`)}
<pre class="out">${escape(shown.join("\n"))}</pre>
<p>The output of that <code>go</code>, without <code>multipv</code>, <code>nps</code> and <code>time</code>: one
<code>info</code> line per finished depth, none for the depth cut off. Each depth costs more than all before it
together, so the shallow ones are nearly free and there is always a move to play.${alternates
  ? " The score swings between odd and even depths: an odd depth ends on White&rsquo;s move, with no reply searched." : ""}</p>
${coverage}
${figcap("idtree", `What each iteration of ${ref("deepening")} covers, sketched with three moves per position (the start
position has 20, and alpha-beta skips much of each tree). Every depth starts again at the root: the plies above
it are searched again, and the positions at its deepest ply are the ones <code>evaluate()</code> scores. Under each panel:
the nodes that depth took in the run above.`)}`,
    };
  }

  // ---- parseFen(), traced: the board field of a small FEN read one character at a time, beside the loop that reads
  // it. The trace is replayed here and checked against the engine's own parseFen().
  function parseFenTrace() {
    const FEN = "8/8/3k4/8/8/4P3/4K3/8 w - - 0 1";
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ parseFen, makeSquare, PIECE_CHARS })", context);
    const from = at("let rank = 7, file = 0;") - 1;
    const to = lines.findIndex((line, i) => i > from && line === "  }");
    const marks = [['if (ch === "/")', "A"], ['"12345678".includes(ch)', "B"], ["} else {", "C"]];
    const codeLines = lines.slice(from, to + 1).map((line) => {
      const mark = marks.find(([text]) => line.includes(text));
      return `<span class="mk">${mark ? mark[1] : " "}</span> ${escape(line.slice(2))}`;
    });
    const square = (file, rank) => "abcdefgh"[file] + (rank + 1);
    const { rows } = [...FEN.split(" ")[0]].reduce(({ rows, rank, file }, ch) => {
      if (ch === "/") return { rows: [...rows, { b: "A", ch, rank: rank - 1, file: 0, did: `to rank ${rank}` }], rank: rank - 1, file: 0 };
      if ("12345678".includes(ch)) {
        const next = file + Number(ch);
        return { rows: [...rows, { b: "B", ch, rank, file: next, did: `skip ${ch}` }], rank, file: next };
      }
      return { rows: [...rows, { b: "C", ch, rank, file: file + 1, did: `${square(file, rank)} = ${ch}`, at: [file, rank] }],
        rank, file: file + 1 };
    }, { rows: [], rank: 7, file: 0 });
    const pos = c.parseFen(FEN);
    rows.filter((r) => r.at).forEach((r) => {
      if (pos.board[c.makeSquare(...r.at)] !== c.PIECE_CHARS.indexOf(r.ch))
        throw new Error(`parseFen trace: ${r.did} is not what parseFen() does`);
    });
    const table = rows.map((r) => `<tr class="${r.b}"><td class="mk">${r.b}</td><td>${escape(r.ch)}</td>` +
      `<td>${r.rank}</td><td>${r.file}</td><td class="did">${r.did}</td></tr>`).join("\n");
    const grammar = `placement = row "/" row "/" row "/" row "/" row "/" row "/" row "/" row
row       = { piece | empties }        each row's squares add up to 8
piece     = "P" | "N" | "B" | "R" | "Q" | "K"         white
          | "p" | "n" | "b" | "r" | "q" | "k"         black
empties   = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8"
fen       = placement " " side " " castling " " en-passant " " halfmove " " fullmove`;
    return {
      anchor: "let rank = 7, file = 0;",
      html: `<style>
.fentrace { display: grid; grid-template-columns: max-content max-content; justify-content: start; column-gap: 2.5em;
  align-items: start; margin-top: 0.8em; }
.fentrace pre { font-size: 8pt; line-height: 1.45; margin: 0; }
.fentrace .mk { font-weight: bold; }
table.trace { border-collapse: collapse; font: 8pt Consolas, monospace; }
table.trace th { font: 8.5pt Cambria, serif; color: #555; border-bottom: 0.6pt solid #999; text-align: left; padding: 0 0.8em 0.1em 0; }
table.trace td { padding: 0 0.8em 0 0; height: 1.4em; line-height: 1.4em; white-space: nowrap; }
table.trace tr.C td { background: #e4e4e4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table.trace td.did { font-family: Cambria, serif; }
pre.grammar { font-size: 8pt; line-height: 1.35; }
pre.fen { font-size: 9pt; margin: 0.3em 0 0.3em 1.5em; }
</style>
<h2>Reading a FEN, one character at a time</h2>
<p>The first field of a FEN lists the board row by row, from rank 8 down to rank 1, each row from file a to h. As a
grammar:</p>
<pre class="out grammar">${escape(grammar)}</pre>
<p>The loop in <code>parseFen()</code> has one branch for each alternative: A for "/", B for empties, C for a piece.
It checks none of the grammar; a bad FEN makes a bad position. Below, the loop reads the board of</p>
<pre class="fen">${escape(FEN)}</pre>
<p>Each row of the table is one pass of the loop, with <code>rank</code> and <code>file</code> as the pass leaves
them (0-based: rank 7 is rank 8, file 0 is a). Shaded passes put a piece on the board.</p>
<div class="fentrace"><pre>${codeLines.join("\n")}</pre>
<table class="trace"><tr><th></th><th>ch</th><th>rank</th><th>file</th><th>does</th></tr>
<tr><td></td><td></td><td>7</td><td>0</td><td class="did">start: a8</td></tr>
${table}</table></div>`,
    };
  }

  // ---- glance(), by hand: one look at 1. e4 worked out on paper, then what a look of one multiplication costs,
  // measured on the bench positions.
  function glanceByHand() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const p = runInContext("({ parseFen, handKey, glance, legalMoves, makeLegalMove, moveToUci, index64, "
      + "fromSq, skillFor, LOOK_MOD, SEED_MAX, SKILL_MAX, DEFAULT_SEED, BENCH_FENS, STANDARD_START_FEN })", context);
    const M = p.LOOK_MOD, fail = (why) => { throw new Error(`glance figure: ${why}`); };
    const pad = (html, width) => html + " ".repeat(Math.max(1, width - html.replace(/&[^;]+;/g, "x").length));
    const moveOf = (pos, u) => p.legalMoves(pos).find((m) => p.moveToUci(m, false) === u);
    // A move's value: the key after it plus its from-square's number squared. Its look is value x seed mod 97.
    const valued = (pos, m) => {
      const key = p.handKey(p.makeLegalMove(pos, m)), f = p.index64(p.fromSq(m)) + 1;
      return { u: p.moveToUci(m, false), key, f, value: key + f * f };
    };
    // Mod 97 as glance()'s comment does it by hand: abcd becomes 3 x ab + cd until under 97.
    const byHand = (n) => n < 100 ? (n < M ? [] : [`${n} &#8722; 97 = ${n - M}`])
      : [`${n} &rarr; 3 &times; ${Math.floor(n / 100)} + ${n % 100} = ${3 * Math.floor(n / 100) + n % 100}`,
        ...byHand(3 * Math.floor(n / 100) + n % 100)];

    // 1. e4 at the default seed.
    const pStart = p.parseFen(p.STANDARD_START_FEN), seed = p.DEFAULT_SEED, startKey = p.handKey(pStart);
    const ve4 = valued(pStart, moveOf(pStart, "e2e4")), vd4 = valued(pStart, moveOf(pStart, "d2d4"));
    if (ve4.key !== startKey + 1 * (29 - 13) || ve4.f !== 13) fail("e4 no longer adds 1 x (29 - 13) from square 13");
    if (vd4.key !== ve4.key) fail("d4 and e4 no longer share a key");
    const steps = byHand(ve4.value * seed), look = p.glance(ve4.value, seed);
    if (Number(steps.at(-1)?.split("= ").at(-1) ?? ve4.value * seed) !== look) fail("the hand rule disagrees with glance()");
    const trace = [
      ["handKey(start)", startKey], ["+ pawn 1 &times; (29 &#8722; 13)", ve4.key],
      ["+ from e2: 13 &times; 13", ve4.value], [`&times; seed ${seed}`, ve4.value * seed],
    ].map(([k, v]) => `${pad(k, 22)}${String(v).padStart(4)}`)
      .concat(steps.map((s) => `mod 97: ${s}`), [`${pad("look", 22)}${String(look).padStart(4)} /97`]);

    // Seeds just multiply: four opening moves' looks at a few seeds.
    const SEEDS = [1, 2, 3, 4, 95, 96];
    const seedRows = ["e2e4", "d2d4", "g1f3", "b1c3"].map((u) => {
      const v = valued(pStart, moveOf(pStart, u)), ls = SEEDS.map((s) => p.glance(v.value, s));
      if (ls.some((l, i) => l !== (p.glance(v.value, 1) * SEEDS[i]) % M)) fail(`${u}'s looks are not seed 1's multiplied`);
      return `<tr><td>${u}</td><td>${v.key}</td><td>${v.f}</td><td>${v.value % M}</td>${ls.map((l) => `<td>${l}</td>`).join("")}</tr>`;
    });
    if (vd4.value % M !== 1) fail("d4's value is no longer 1, so its look is not the seed");

    // Over the bench positions: moves tied (the same value, so the same look at every seed), mirrored (values
    // summing to 97: looks l and 97 - l) and always seen (value 0: look 0); and pairs that agree, seen or missed
    // together, at every seed 1..96 at level 5's vision.
    const bench = p.BENCH_FENS.map((fen) => { const pos = p.parseFen(fen); return p.legalMoves(pos).map((m) => valued(pos, m)); });
    const pairsOf = (xs) => xs.flatMap((x, i) => xs.slice(i + 1).map((y) => [x, y]));
    const pairs = bench.flatMap(pairsOf), r = (x) => x.value % M;
    const tied = pairs.filter(([x, y]) => r(x) === r(y)).length;
    const mirrored = pairs.filter(([x, y]) => r(x) !== 0 && (r(x) + r(y)) % M === 0).length;
    const moves = bench.flat(), zeros = moves.filter((x) => r(x) === 0);
    if (zeros.some((x) => Array.from({ length: p.SEED_MAX }, (_, s) => p.glance(x.value, s + 1)).some((l) => l !== 0)))
      fail("a value-0 move has a nonzero look");
    const zeroAt = bench.findIndex((xs) => xs.includes(zeros[0]));
    const SEEDS96 = Array.from({ length: p.SEED_MAX }, (_, s) => s + 1);
    const pVision = p.skillFor(5, 1).vision;
    const pAgree = bench.flatMap((xs) => pairsOf(xs.map((x) => SEEDS96.map((s) => p.glance(x.value, s) < pVision))))
      .filter(([a, b]) => a.every((v, i) => v === b[i])).length;
    if (pAgree !== tied) fail(`${pAgree} pairs agree at every seed, but ${tied} are tied`);
    if (look >= pVision) fail(`level 5 no longer sees 1. e4: look ${look}, vision ${pVision}`);

    // One look for a capture: its vision is two looks' chance as one number, per level.
    const levels = Array.from({ length: p.SKILL_MAX - 1 }, (_, i) => p.skillFor(i + 2, 1));
    const capRows = levels.map((s) => {
      const two = M * (1 - (1 - s.vision / M) ** 2);
      if (Math.abs(two - s.captureVision) > 0.5) fail(`level ${s.level}'s capture vision is not two looks' chance`);
      return `<tr><td>${s.level}</td><td>${s.vision}</td><td>${s.captureVision}</td><td>${two.toFixed(1)}</td></tr>`;
    });
    // Mirrored moves can both be overlooked only where two of a level's visions add to 97 or less.
    const lowPairs = levels.filter((s) => 2 * Math.min(s.vision, s.captureVision, s.checkVision) <= M);
    if (lowPairs.some((s) => s.checkVision !== Math.min(s.vision, s.captureVision, s.checkVision))) fail("a low pair is not two checks");
    const except = lowPairs.length === 0 ? "" : ` Two checks at level${lowPairs.length > 1 ? "s" : ""}
${lowPairs.map((s) => s.level).join(", ")} are the exception.`;
    const pct = (n, d) => `${Math.round(100 * n / d)}%`;
    return {
      anchor: "function glance(",
      html: `<style>
div.looks1 { margin: 0.5em 0 0.2em; }
div.looks1 pre { font: 7.8pt/1.35 Consolas, monospace; margin: 0; background: #f4f4f4; padding: 0.4em 0.6em; width: 62%; }
table.measure.seedlooks td:nth-child(n+5) { color: #000; }
</style>
<h2>One look by hand: <code>glance()</code></h2>
<p>${code("handKey()")} adds up each piece&rsquo;s code times its square&rsquo;s number, mod&nbsp;97. The codes are
P&ndash;K 1&ndash;6 and p&ndash;k 9&ndash;14. The squares run from a1&nbsp;=&nbsp;1 to h8&nbsp;=&nbsp;64.
<code>glance(key, seed)</code> returns <code>key &times; seed</code> mod&nbsp;97. ${code("seesMove()")} adds the
from-square&rsquo;s number squared to the key after the move. This sum is the move&rsquo;s <i>value</i>.
<code>glance()</code> turns the value into a look from 0 to 96. The move is noticed if the look is under the level&rsquo;s
vision, out of 97. The trace below works out 1.&nbsp;e4 at seed ${seed}, the default.</p>
<div class="looks1"><pre>${trace.join("\n")}</pre></div>
${figcap("glancetrace", `One look at 1.&nbsp;e4. A move changes the key by the piece&rsquo;s code times its step, here
1&nbsp;&times;&nbsp;(29&nbsp;&#8722;&nbsp;13). 1.&nbsp;d4 changes the key by the same amount. The from-square&rsquo;s
number squared keeps the two looks apart. For mod&nbsp;97 by hand, each hundred counts as 3, because
100&nbsp;=&nbsp;97&nbsp;+&nbsp;3.`)}
<p>A reader can check each look on paper. Level&nbsp;5 sees 1.&nbsp;e4 because its look ${look} is under the vision
${pVision}. Each move needs one addition and two multiplications. A move changes the key by its piece&rsquo;s code
&times; (to&nbsp;&#8722;&nbsp;from), less a captured piece&rsquo;s code &times; its square. So the reader keeps the key from
move to move.</p>
<h3>What the hand rule costs</h3>
<p class="lead"><b>One look, not two.</b> ${code("seesMove()")} gives every move one look. ${code("skillFor()")} gives a
capture a higher bar instead: <code>captureVision</code> =&nbsp;<i>v</i>&nbsp;&times;&nbsp;(2&nbsp;&#8722;&nbsp;<i>v</i>/97),
rounded. This number is the chance that one of two looks is under <i>v</i> (${ref("capturevision")}).</p>
<table class="measure"><tr><th>level</th><th>vision</th><th>capture vision</th><th>two looks&rsquo; chance &times; 97</th></tr>
${capRows.join("\n")}</table>
${figcap("capturevision", "Pencil&rsquo;s visions, out of 97. <code>skillFor()</code> holds a capture&rsquo;s one look to the chance of two.")}
<p><code>captureVision</code> matches the chance of two looks to the nearest 97th. It does not give a second, independent
look. The same single look decides a capture, so the ties and mirrors below include captures. In <code>TUNING.md</code>,
try&nbsp;15 gave captures less than a full second chance. Every level then gave away far more material.</p>
<p class="lead"><b>Seeds just multiply.</b> A move&rsquo;s look under seed <i>s</i> is <i>s</i> times its look under
seed&nbsp;1, mod&nbsp;97. So the ${p.SEED_MAX} seeds give one opponent&rsquo;s looks, multiplied. From the start, d4&rsquo;s
value is 1, so its look is the seed itself. Seed&nbsp;96 is &#8722;1 mod&nbsp;97. It turns each seed-1 look <i>l</i>
other than 0 into 97&nbsp;&#8722;&nbsp;<i>l</i>. ${code("skillFor()")} wraps Skill_Seed ${p.SEED_MAX + 1} back to
seed&nbsp;1.</p>
<table class="measure seedlooks"><tr><th>move</th><th>key after</th><th>from</th><th>value mod 97</th>
${SEEDS.map((s) => `<th>seed ${s}</th>`).join("")}</tr>
${seedRows.join("\n")}</table>
${figcap("seedlooks", "Four first moves&rsquo; looks. Each column is the seed-1 look times its seed, mod&nbsp;97.")}
<p>Two moves&rsquo; looks keep the ratio of their values under every seed. Two cases matter most:</p>
<ul>
<li><b>Tied</b>: equal values mod&nbsp;97. The two moves get the same look under every seed. So every level sees them
together or misses them together. In the ${bench.length} bench positions, ${tied} of ${thousands(pairs.length)} move pairs
are tied (${pct(tied, pairs.length)}). That is about ${Math.round(tied / bench.length)} pairs a position. At level&nbsp;5&rsquo;s
vision of ${pVision}, exactly these ${pAgree} pairs agree under all ${p.SEED_MAX} seeds.</li>
<li><b>Mirrored</b>: values that add to 97. Their looks are <i>l</i> and 97&nbsp;&#8722;&nbsp;<i>l</i> under every seed.
A move is overlooked when its look is at or above its vision. If the two visions add to more than 97, no seed overlooks
both moves.${except} The bench positions hold ${mirrored} mirrored pairs.</li>
</ul>
<p class="lead"><b>Some moves are always seen.</b> A value that is a multiple of 97 gives look 0 under every seed. Look 0
is under every vision, so no level or seed overlooks that move. About one move in 97 has such a value:
${zeros.length} of the ${moves.length} bench moves. One is ${zeros[0].u} in bench position ${zeroAt + 1}. The key after it
is ${zeros[0].key}, and its from-square is ${zeros[0].f}:
${zeros[0].key}&nbsp;+&nbsp;${zeros[0].f}&nbsp;&times;&nbsp;${zeros[0].f} =&nbsp;${zeros[0].value}
=&nbsp;${zeros[0].value / M}&nbsp;&times;&nbsp;97. Level&nbsp;1 has a similar flaw. ${code("mateOrRandomMove()")} plays
the move at the look, so a position with key 0 gives the same move under every seed.</p>
<p class="lead"><b>Smaller costs.</b></p>
<ul>
<li><b>Coarser knobs.</b> Visions run in 97ths. One step of vision is about 14&nbsp;Elo (<code>TUNING.md</code>).</li>
<li><b>A thinner key.</b> ${code("handKey()")} leaves out the side to move, the castling rights, and the en passant square.
The key is a sum, so moves that change it alike lead to the same key. Every one-step pawn push does this. The
from-square term pulls these moves apart. At its worst seed, Pencil still sees or misses all of a position&rsquo;s pushes
together in 40% of positions. Independent looks give 34% (<code>TUNING.md</code>).</li>
</ul>`,
    };
  }

  // ---- A short UCI session as cutechess-cli runs it, in its -debug log style; replies come from the engine.
  function cutechessSession() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ newSession, uciCommand, parseFen, legalMoves, moveToUci, makeLegalMove, STANDARD_START_FEN })", context);
    const NAME = "Pedagog(0)", REPLIES = ["e7e5", "d7d5", "g8f6", "c7c5"];
    const log = [];
    const send = (session, line) => {
      const out = [];
      log.push(`<b>&gt;${NAME}: ${escape(line)}</b>`);
      const next = c.uciCommand(session, line, { out: (l) => out.push(l), now: () => 0, shouldStop: () => false });
      out.forEach((l) => log.push(`&lt;${NAME}: ${escape(l.replace(/ nps \d+ time \d+/, ""))}`));
      return { next, out };
    };
    const run = (session, lines) => lines.reduce((acc, line) => {
      const { next, out } = send(acc.session, line);
      return { session: next, out: [...acc.out, ...out] };
    }, { session, out: [] });
    const setup = run(c.newSession(), ["uci", "setoption name Skill_Level value 3", "isready", "ucinewgame", "position startpos",
      "go wtime 60000 btime 60000 winc 1000 binc 1000"]);
    const first = setup.out.at(-1).split(" ")[1];
    const pos = c.makeLegalMove(c.parseFen(c.STANDARD_START_FEN), c.legalMoves(c.parseFen(c.STANDARD_START_FEN))
      .find((m) => c.moveToUci(m, false) === first));
    const reply = REPLIES.find((u) => c.legalMoves(pos).some((m) => c.moveToUci(m, false) === u));
    const second = run(setup.session, [`position startpos moves ${first} ${reply}`,
      "go wtime 60812 btime 60347 winc 1000 binc 1000"]);
    if (!second.out.at(-1).startsWith("bestmove ")) throw new Error("cutechess session: no bestmove");
    log.push(`<b>&gt;${NAME}: quit</b>`);
    return {
      anchor: "function uciCommand(",
      html: `<style>pre.cutechess b { font-weight: bold; }</style>
<h2>A game, as cutechess runs it</h2>
<pre class="out cutechess">${log.join("\n")}</pre>
${figcap("cutechess", `The first two of Pedagog&rsquo;s moves in a game run by cutechess-cli: <b>&gt;</b> lines are what cutechess sends,
&lt; lines Pedagog&rsquo;s replies, as in <code>cutechess-cli -debug</code>. It sets the level once, then for each of its
moves resends the whole game and both clocks (milliseconds left, and the increment). Black&rsquo;s reply,
${reply}, stands in for the opponent. Replies are this engine&rsquo;s own, without the <code>nps</code> and
<code>time</code> fields.`)}`,
    };
  }

  // ---- The two time limits, on the cutechess note's first clock. limitsFor() gives the limits (no search is run);
  // the depths' times are a sketch, each depth taking three times the one before.
  function timeLimits() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ limitsFor, SKILL_MAX, WHITE, MOVE_OVERHEAD, TIME_RESERVE })", context);
    const GO = { wtime: 60000, btime: 60000, winc: 1000, binc: 1000 };
    const { softMs: soft, hardMs: hard } = c.limitsFor(GO, c.WHITE, c.SKILL_MAX);
    const usable = GO.wtime - c.TIME_RESERVE, incShare = Math.floor(3 * GO.winc / 4);
    if (soft !== Math.floor(usable / 30) + incShare - c.MOVE_OVERHEAD || hard !== 2 * soft)
      throw new Error("time limits: limitsFor() no longer gives the figure's soft and hard limits");
    // Few moves to go: the plan is more than a quarter of the time, so both limits are the quarter.
    const FEW = { wtime: 10000, btime: 10000, movestogo: 1 };
    const fewUsable = FEW.wtime - c.TIME_RESERVE, fewPlanned = fewUsable - c.MOVE_OVERHEAD;
    const fewQuarter = Math.floor(fewUsable / 4) - c.MOVE_OVERHEAD;
    const few = c.limitsFor(FEW, c.WHITE, c.SKILL_MAX);
    if (few.softMs !== fewQuarter || few.hardMs !== fewQuarter || fewPlanned <= fewQuarter)
      throw new Error("time limits: limitsFor() no longer caps softMs at hardMs as the text says");

    // Depths 1..6 ending at `end`, each three times as long as the one before.
    const depths = (end) => {
      const unit = end / (3 ** 6 - 1) * 2;
      return Array.from({ length: 6 }, (_, i) => ({ depth: i + 1, from: unit * (3 ** i - 1) / 2, to: unit * (3 ** (i + 1) - 1) / 2 }));
    };
    const W = 470, x0 = 70, x1 = 450, maxMs = 7000;
    const x = (ms) => x0 + (x1 - x0) * ms / maxMs;
    const bar = (y, { depth, from, to }, cls) => {
      const w = Math.max(1.2, x(to) - x(from));
      return `<rect x="${x(from)}" y="${y - 7}" width="${w}" height="14" class="${cls}"/>` +
        (w > 40 ? `<text x="${x(from) + w / 2}" y="${y + 3.5}" text-anchor="middle" class="small-label">depth ${depth}</text>` : "");
    };
    const rowA = 34, rowB = 104;
    const early = depths(Math.round(0.8 * soft)), late = depths(Math.round(1.25 * soft));
    const lastA = late.at(-1), lastB = early.at(-1);
    const next = { depth: 7, from: lastB.to, to: lastB.to + 3 * (lastB.to - lastB.from) };
    if (next.to <= hard || late.at(-1).to >= hard) throw new Error("time limits: the sketch no longer straddles the limits");
    // The soft check before each depth after the first: a triangle on the depth just finished, filled where it stops.
    const checks = (y, finished) => finished.map((d) =>
      `<path d="M${x(d.to) - 3},${y - 13} L${x(d.to) + 3},${y - 13} L${x(d.to)},${y - 8} z" class="${d.to > soft ? "chk-stop" : "chk-go"}"/>`).join("");
    const axisY = rowB + 40;
    const ticks = Array.from({ length: maxMs / 1000 + 1 }, (_, s) => s * 1000).map((ms) =>
      `<line x1="${x(ms)}" y1="${axisY}" x2="${x(ms)}" y2="${axisY + 4}"/><text x="${x(ms)}" y="${axisY + 14}" text-anchor="middle" class="small-label">${ms / 1000}</text>`);
    const limit = (ms, name) => `<line x1="${x(ms)}" y1="6" x2="${x(ms)}" y2="${axisY}" class="horizon"/>` +
      `<text x="${x(ms) + 3}" y="10" class="call">${name} ${thousands(ms)}</text>`;
    const svg = `<svg class="tree" viewBox="0 0 ${W} ${axisY + 40}" width="${W}pt" height="${axisY + 40}pt">
<style>.tree rect.id-done { fill: #d9d9d9; stroke: #555; stroke-width: 0.6; }
.tree rect.id-cut { fill: #fff; stroke: #888; stroke-width: 0.8; stroke-dasharray: 3 2; }
.tree rect.id-ghost { fill: none; stroke: #bbb; stroke-width: 0.6; stroke-dasharray: 1.5 2; }
.tree path.chk-go { fill: #fff; stroke: #333; stroke-width: 0.7; } .tree path.chk-stop { fill: #000; stroke: #000; stroke-width: 0.7; }
${BEST_CSS}</style>
${limit(soft, "softMs")}${limit(hard, "hardMs")}
<text x="8" y="${rowA + 4}">case A</text>${late.map((d) => bar(rowA, d, "id-done")).join("")}
<text x="${x(lastA.to) + 5}" y="${rowA + 4}" class="small-label">stop: no depth 7</text>
${checks(rowA, late)}${bestTrack(rowA + 17, x, late, lastA.to)}
<text x="${x(lastA.to) + 5}" y="${rowA + 20}" class="small-label">&#8594; depth 6: played</text>
<text x="8" y="${rowB + 4}">case B</text>${early.map((d) => bar(rowB, d, "id-done")).join("")}
${bar(rowB, { ...next, to: hard }, "id-cut")}${checks(rowB, early)}${bestTrack(rowB + 17, x, early, hard)}
<rect x="${x(hard)}" y="${rowB - 7}" width="${x(next.to) - x(hard)}" height="14" class="id-ghost"/>
<text x="${x(hard) - 4}" y="${rowB - 11}" text-anchor="end" class="small-label">cut at hardMs: thrown away</text>
<line x1="${x0}" y1="${axisY}" x2="${x1}" y2="${axisY}"/>${ticks.join("")}
<text x="${(x0 + x1) / 2}" y="${axisY + 30}" text-anchor="middle" class="small-label">seconds since go</text>
</svg>`;
    return {
      anchor: "function limitsFor(",
      html: `<h2>Two time limits</h2>
<p>On a clock, ${code("limitsFor()")} gives ${code("think()")} two limits. Take the first <code>go</code> of
${ref("cutechess")}, <code>go wtime ${GO.wtime} btime ${GO.btime} winc ${GO.winc} binc ${GO.binc}</code>, at level ${c.SKILL_MAX}
(below it the clock is ignored). The first ${thousands(c.TIME_RESERVE)} ms are kept back, leaving ${thousands(usable)}:</p>
<ul>
<li><b>softMs</b> = ${thousands(usable)} / 30 moves + &frac34; of the ${thousands(GO.winc)} ms increment &#8722; ${c.MOVE_OVERHEAD} ms
of overhead = <b>${thousands(soft)}</b>. A depth that finishes after it is the last: ${code("think()")} plays its move
rather than start a depth it probably cannot finish.</li>
<li><b>hardMs</b> = twice softMs, but at most a quarter of the time left, = <b>${thousands(hard)}</b>.
${code("limitReached()")} checks it during the search; a depth still running then is stopped and thrown away. With
few moves to go a quarter can be less than softMs; softMs is then lowered to it, so softMs &le; hardMs always.
<code>go wtime ${FEW.wtime} btime ${FEW.btime} movestogo ${FEW.movestogo}</code> plans ${thousands(fewPlanned)} ms, but a quarter
is ${thousands(fewQuarter)}, so both limits are ${thousands(few.hardMs)}.</li>
</ul>
${svg}
${figcap("timelimits", `The two limits on that clock, as computed by ${code("limitsFor()")}. The bars are a sketch, not a
measured search: each depth takes three times as long as the one before. A triangle is the softMs check before the
next depth (filled: past it, so stop). Under each case, <code>bestDepth</code>: the last finished depth, the move
<code>think()</code> would play if stopped then. In case A depth 6 ends after softMs, so
depth 7 is never started. In case B depth 6 ends before softMs, so depth 7 starts; it would need until the dotted
end, is cut off at hardMs, and depth 6&rsquo;s move is played. With <code>go movetime</code> the two limits are
the same.`)}`,
    };
  }

  // ---- Making 0x88: the layout derived in four steps, each drawn, so the AND needs no bit arithmetic in the head.
  // Every cell drawn is checked against the engine's onBoard().
  function makingX88() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ onBoard, KNIGHT_OFFSETS, KING_OFFSETS })", context);
    const hex2 = (n) => (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
    const name = (file, rank) => "abcdefgh"[file] + (rank + 1);
    const shade = (file, rank) => (file + rank) % 2 ? "mk-l" : "mk-d";
    const style = `<style>
.tree rect.mk-l { fill: #fff; stroke: #999; stroke-width: 0.4; } .tree rect.mk-d { fill: #e6e6e6; stroke: #999; stroke-width: 0.4; }
.tree rect.mk-off { fill: #fff; stroke: #aaa; stroke-width: 0.4; stroke-dasharray: 2 1.5; }
.tree rect.mk-from { stroke: #000; stroke-width: 1.4; } .tree rect.mk-hit { fill: url(#mk-hatch); stroke: #000; stroke-width: 0.8; }
.tree text.mk-n { font: bold 7.5pt Consolas, monospace; fill: #111; } .tree text.mk-s { font: 7pt Consolas, monospace; fill: #555; }
.tree text.mk-o { font: 7pt Consolas, monospace; fill: #888; } .tree text.mk-hd { font: bold 8pt Consolas, monospace; fill: #333; }
.tree .mk-big { fill: #000; text-decoration: underline; } .tree text.mk-note { font-size: 8pt; fill: #333; }
.tree text.mk-tag { font: bold 7pt Consolas, monospace; fill: #000; }
.tree line.mk-brace { stroke: #000; stroke-width: 0.8; }
</style>`;
    // A step that lands wrongly is hatched: thin grey lines, so the number on top stays legible.
    const hatch = `<defs><pattern id="mk-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
      `<rect width="4" height="4" fill="#fff"/><rect width="0.9" height="4" fill="#aaa"/></pattern></defs>`;
    const svg = (w, h, body) => `<svg class="tree" viewBox="0 0 ${w} ${h}" width="${w}pt" height="${h}pt">${style}${hatch}${body}</svg>`;
    // A cell at column `col`, row `row` of a grid whose top left is (x0, y0).
    // Up to three lines, top to bottom: the number, then each of `subs` (a [text, class] pair).
    const cell = (x0, y0, cw, ch, col, row, cls, main, subs = [], mainCls = "mk-n") => {
      const x = x0 + col * cw, y = y0 + row * ch, top = y + ch / 2 + 2.5 - 4 * subs.length;
      return `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" class="${cls}"/>` +
        `<text x="${x + cw / 2}" y="${top}" text-anchor="middle" class="${mainCls}">${main}</text>` +
        subs.map(([t, k], i) => `<text x="${x + cw / 2}" y="${top + 8 * (i + 1)}" text-anchor="middle" class="${k}">${t}</text>`).join("");
    };
    const ranks3 = [2, 1, 0];
    const knightRight = c.KNIGHT_OFFSETS.includes(18) && c.KNIGHT_OFFSETS.includes(33);
    if (!knightRight || !c.KING_OFFSETS.includes(1)) throw new Error("making 0x88: the step offsets have changed");

    // Step 1: 8 across. h1 + 1 and h1 + 10 land on real squares on the far side.
    const a = (() => {
      const [x0, y0, cw, ch] = [26, 4, 32, 28];
      const hits = new Map([[8, "h1+1"], [17, "h1+10"]]);
      const cells = ranks3.flatMap((rank, row) => Array.from({ length: 8 }, (_, file) => {
        const n = 8 * rank + file;
        const cls = n === 7 ? `${shade(file, rank)} mk-from` : hits.has(n) ? "mk-hit" : shade(file, rank);
        const tag = hits.has(n) ? [[hits.get(n), "mk-tag"]] : [];
        return cell(x0, y0, cw, ch, file, row, cls, String(n), [[name(file, rank), "mk-s"], ...tag]);
      }));
      const labels = ranks3.map((rank, row) => `<text x="${x0 - 8}" y="${y0 + row * ch + ch / 2 + 3}" text-anchor="middle" class="small-label">${rank + 1}</text>`);
      const nx = x0 + 8 * cw + 14;
      return svg(470, y0 + 3 * ch + 4, `${cells.join("")}${labels.join("")}
<text x="${nx}" y="${y0 + 18}" class="mk-note">h1 + 1 = 8: a2, at the far left.</text>
<text x="${nx}" y="${y0 + 30}" class="mk-note">h1 + 10 (a knight) = 17: b3.</text>
<text x="${nx}" y="${y0 + 50}" class="mk-note">Both are real squares:</text>
<text x="${nx}" y="${y0 + 62}" class="mk-note">nothing in the number</text>
<text x="${nx}" y="${y0 + 74}" class="mk-note">says the step went wrong.</text>`);
    })();

    // Step 2: 16 across, the right half empty. Steps off either side land in it.
    const b = (() => {
      const [x0, y0, cw, ch] = [26, 4, 26, 24];
      const hits = new Map([[0x08, "h1+1"], [0x19, "h1+18"], [0x0f, "a2&#8722;1"]]);
      hits.forEach((_, n) => { if (c.onBoard(n)) throw new Error(`making 0x88: ${n} should be off the board`); });
      const cells = ranks3.flatMap((rank, row) => Array.from({ length: 16 }, (_, col) => {
        const n = 16 * rank + col, on = col < 8;
        if (on !== c.onBoard(n)) throw new Error(`making 0x88: onBoard(${n}) disagrees with the drawing`);
        const cls = n === 0x07 || n === 0x10 ? `${shade(col, rank)} mk-from` : hits.has(n) ? "mk-hit" : on ? shade(col, rank) : "mk-off";
        return on ? cell(x0, y0, cw, ch, col, row, cls, hex2(n), [[name(col, rank), "mk-s"]])
          : hits.has(n) ? cell(x0, y0, cw, ch, col, row, cls, hex2(n), [[hits.get(n), "mk-tag"]])
          : cell(x0, y0, cw, ch, col, row, cls, hex2(n), [], "mk-o");
      }));
      const labels = ranks3.map((rank, row) => `<text x="${x0 - 8}" y="${y0 + row * ch + ch / 2 + 3}" text-anchor="middle" class="small-label">${rank + 1}</text>`);
      const by = y0 + 3 * ch + 5, bx0 = x0 + 8 * cw, bx1 = x0 + 16 * cw;
      return svg(470, by + 14, `${cells.join("")}${labels.join("")}
<line x1="${bx0 + 2}" y1="${by}" x2="${bx1 - 2}" y2="${by}" class="mk-brace"/>
<text x="${(bx0 + bx1) / 2}" y="${by + 10}" text-anchor="middle" class="mk-note">8 empty columns: wider than any sideways step (2)</text>
<text x="${x0}" y="${by + 10}" class="mk-note">the board: 8 columns</text>`);
    })();

    // Step 3: two hex digits, rank then file. Rows past rank 8 start at 8; negative rows, as the low byte, at F.
    const rowDigits = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 15, 14];
    const valueOf = (digit, col) => digit <= 9 ? 16 * digit + col : 16 * (digit - 16) + col;
    const d = (() => {
      const [x0, y0, cw, ch] = [70, 14, 20, 13];
      const cells = rowDigits.flatMap((digit, row) => Array.from({ length: 16 }, (_, col) => {
        const v = valueOf(digit, col), on = digit < 8 && col < 8;
        if (on !== c.onBoard(v) || (v & 0xff) >> 4 !== digit) throw new Error(`making 0x88: row ${digit} column ${col} is drawn wrongly`);
        return cell(x0, y0, cw, ch, col, row, on ? shade(col, digit) : "mk-off", hex2(v), [], on ? "mk-n" : "mk-o");
      }));
      const colHead = Array.from({ length: 16 }, (_, col) =>
        `<text x="${x0 + col * cw + cw / 2}" y="${y0 - 5}" text-anchor="middle" class="mk-hd${col >= 8 ? " mk-big" : ""}">${col.toString(16).toUpperCase()}</text>`);
      const rowHead = rowDigits.map((digit, row) => {
        const y = y0 + row * ch + ch / 2 + 2.5;
        return `<text x="${x0 - 8}" y="${y}" text-anchor="middle" class="mk-hd${digit >= 8 ? " mk-big" : ""}">${digit.toString(16).toUpperCase()}</text>` +
          (digit < 8 ? `<text x="${x0 - 22}" y="${y}" text-anchor="end" class="small-label">rank ${digit + 1}</text>` : "");
      });
      const sx = x0 + 16 * cw + 8;
      const note = (row, lines) => lines.map((t, i) => `<text x="${sx}" y="${y0 + row * ch + 8 + i * 10}" class="mk-note">${t}</text>`).join("");
      return svg(470, y0 + rowDigits.length * ch + 6, `${cells.join("")}${colHead.join("")}${rowHead.join("")}
<text x="${x0 - 16}" y="${y0 - 5}" text-anchor="end" class="small-label">file digit &#8594;</text>
${note(0, ["above rank 8:", "80 and up"])}${note(4, ["the board:", "both digits", "0 to 7"])}${note(10, ["below rank 1:", "&#8722;16 is F0,", "&#8722;1 is FF"])}`);
    })();

    // Step 4: a hex digit is 8 or more exactly when its top bit is 1.
    const e = (() => {
      const [x0, y0, cw] = [58, 14, 24];
      const cols = Array.from({ length: 16 }, (_, digit) => {
        const x = x0 + digit * cw + cw / 2, bits = digit.toString(2).padStart(4, "0");
        return `<text x="${x}" y="${y0}" text-anchor="middle" class="mk-hd${digit >= 8 ? " mk-big" : ""}">${digit.toString(16).toUpperCase()}</text>` +
          `<text x="${x}" y="${y0 + 14}" text-anchor="middle" class="mk-n"><tspan class="${digit >= 8 ? "mk-big" : ""}">${bits[0]}</tspan>${bits.slice(1)}</text>`;
      });
      return svg(470, y0 + 52, `<text x="${x0 - 8}" y="${y0}" text-anchor="end" class="small-label">digit</text>
<text x="${x0 - 8}" y="${y0 + 14}" text-anchor="end" class="small-label">bits</text>${cols.join("")}
<text x="${x0}" y="${y0 + 32}" class="mk-note">0x88 = 1000 1000: only the top bit of each digit. sq &amp; 0x88 keeps just those two bits,</text>
<text x="${x0}" y="${y0 + 44}" class="mk-note">so it is 0 exactly when both digits are 0 to 7.</text>`);
    })();

    return {
      anchor: "function onBoard(",
      html: `<h2>Making 0x88</h2>
<p>How one might arrive at the layout of ${ref("x88")}: a step should be a fixed number added to the square, and a step
off the edge should be caught by one cheap test. <b>1. Number the squares 8 &times; rank + file</b>, 0 to 63. Right is +1 and up is +8, but a step off the right
edge lands on the left of the next rank.</p>
${a}
${figcap("mk8", "On a board 8 wide, steps off the edge land on real squares (hatched). The bold outline is the piece on h1.")}
<p><b>2. Make each rank 16 wide</b> and leave the right half empty: 16 &times; rank + file. Up is now +16. A step off
either side lands in the empty half, as long as no step moves more than 8 files; a knight moves 2.</p>
${b}
${figcap("mk16", "On a board 16 wide, steps off the sides land in the empty half (dashed); the steps drawn are hatched. The bold outlines are the pieces on h1 and a2.")}
<p><b>3. Read each square as two hex digits</b>: the rank, then the file. On the board both digits are 0 to 7.
Off the right, the file digit is 8 to F. Off the top, the rank digit is 8 or more; off the bottom the number is
negative, and its last two hex digits start with F or E.</p>
${d}
${figcap("mkhex", "Every number a step from the board can reach, as two hex digits. A square is on the board exactly when neither digit is 8 or more (underlined).")}
<p><b>4. Test both digits at once.</b> A hex digit is 8 or more exactly when its top bit is 1, so
${code("onBoard()")} is one AND with 0x88, the number that has only those two bits. No table, no comparisons. The
square&rsquo;s bits are drawn in ${ref("square")}, and real steps from the edge in ${ref("edges")}.</p>
${e}
${figcap("mkbits", "The 16 hex digits and their bits: the top bit is 1 (underlined) for 8 to F.")}
<p class="small">Robert Hyatt saw the scheme in a program from about 1970 and used it in Cray Blitz until 1982; Jan Kuipers
printed <code>TEST DI,88H ;OFF BOARD?</code> in 1981. The name came from Bruce Moreland in the 1990s, after the
constant. (Chess Programming Wiki, <a href="https://www.chessprogramming.org/0x88">0x88</a>.)</p>`,
    };
  }

  // ---- Repetition, as isDraw() checks it: a real line, the walk back two plies at a time, stopped by the clock.
  function repetitionWalk() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ parseFen, legalMoves, makeLegalMove, moveToUci, samePosition, isDraw, STANDARD_START_FEN })", context);
    const LINE = ["e2e4", "e7e5", "g1f3", "b8c6", "f3g1", "c6b8", "g1f3"];
    const SAN = ["e4", "e5", "Nf3", "Nc6", "Ng1", "Nb8", "Nf3"];
    const history = LINE.reduce((ps, u) => {
      const p = ps.at(-1);
      return [...ps, c.makeLegalMove(p, c.legalMoves(p).find((m) => c.moveToUci(m, false) === u))];
    }, [c.parseFen(c.STANDARD_START_FEN)]);
    const now = history.at(-1), last = history.length - 1;
    const reach = Math.min(now.halfmoveClock, now.gamePly);
    const looks = [];
    for (let back = 2; back <= reach; back += 2) {
      const same = c.samePosition(history[last - back], now);
      looks.push({ back, same });
      if (same) break;
    }
    const hit = looks.at(-1);
    if (!hit.same || !c.isDraw(now) || c.isDraw(history[last - 2]))
      throw new Error("repetition figure: the line no longer repeats as drawn");
    const floor = last - reach;

    const W = 470, x = (i) => 34 + i * 58, y = 46;
    const nodes = history.map((p, i) => {
      const off = i < floor;
      const label = i === 0 ? "start" : `${Math.ceil(i / 2)}.${i % 2 ? "" : ".."}${SAN[i - 1]}`;
      return `<circle cx="${x(i)}" cy="${y}" r="${i === last ? 7 : 5.5}" class="rp-${p.sideToMove ? "b" : "w"}${off ? " rp-off" : ""}"/>` +
        `<text x="${x(i)}" y="${y - 13}" text-anchor="middle" class="move${off ? " faint" : ""}">${label}</text>` +
        `<text x="${x(i)}" y="${y + 20}" text-anchor="middle" class="small-label${off ? " faint" : ""}">clock ${p.halfmoveClock}</text>`;
    });
    const links = history.slice(1).map((_, i) =>
      `<line x1="${x(i + 1) - 8}" y1="${y}" x2="${x(i) + 8}" y2="${y}" class="rp-prev" marker-end="url(#rp-arrow)"/>`);
    const arcs = looks.map(({ back, same }, k) => {
      const x1 = x(last), x2 = x(last - back), depth = 34 + k * 30, low = y + 26 + 0.75 * (depth - 26);
      return `<path d="M ${x1} ${y + 26} C ${x1} ${y + depth}, ${x2} ${y + depth}, ${x2} ${y + 26}" class="rp-arc${same ? " rp-hit" : ""}"/>` +
        `<text x="${(x1 + x2) / 2}" y="${low + 11}" text-anchor="middle" class="small-label">${back} back: ${same ? "same, draw" : "differs"}</text>`;
    });
    const fx = (x(floor) + x(floor - 1)) / 2;
    const H = y + 26 + 0.75 * (34 + (looks.length - 1) * 30 - 26) + 20;
    const svg = `<svg class="tree" viewBox="0 0 ${W} ${H}" width="${W}pt" height="${H}pt">
<defs><marker id="rp-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#555"/></marker></defs>
<style>.tree circle.rp-w { fill: #fff; stroke: #000; stroke-width: 1; } .tree circle.rp-b { fill: #000; stroke: #000; }
.tree circle.rp-off { opacity: 0.35; } .tree line.rp-prev { stroke: #555; stroke-width: 0.7; }
.tree path.rp-arc { fill: none; stroke: #888; stroke-width: 0.8; stroke-dasharray: 3 2; }
.tree path.rp-hit { stroke: #000; stroke-width: 1.4; stroke-dasharray: none; }</style>
${links.join("")}${nodes.join("")}${arcs.join("")}
<line x1="${fx}" y1="${y - 26}" x2="${fx}" y2="${y + 26}" class="horizon"/>
<text x="${fx - 4}" y="${y + 36}" text-anchor="end" class="small-label">never looked at</text>
</svg>`;
    return {
      anchor: "function samePosition(",
      html: `<h2>Repetition, as <code>isDraw()</code> checks it</h2>
${svg}
${figcap("repetition", `<code>isDraw()</code> after ${SAN.map((s, i) => i % 2 ? s : `${i / 2 + 1}.&nbsp;${s}`).join(" ")}.
Each position points to the one before (arrows); white circles have White to move, black circles Black. It walks
back two plies at a time, so only positions with the same side to move are compared, at most
<code>halfmoveClock</code> plies (${reach} here): ${SAN[1]} was a pawn move, and nothing before a pawn move or
capture can come back. ${hit.back} plies back, <code>samePosition()</code> finds the board, castling rights, and en
passant square all equal.`)}
<p>One earlier occurrence is enough, not the rule&rsquo;s three. Inside the search a position that has been reached
before can be reached again: whatever the side that repeats it gains, it can repeat it again, so the line is worth
a draw. Positions given by the GUI in <code>position &hellip; moves</code> count too; they are in the
<code>previous</code> chain.</p>`,
    };
  }

  // ---- Why a level has three knobs: the path from engine-classic's five, the check vision, and three one-knob engines.
  // The history is extra/variants/engine-simplehuman/README.md (Tried 6-15); the chances are computed from skillFor().
  function choosingKnobs() {
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ skillFor, SKILL_MAX, LOOK_MOD })", context);
    const pct = (x) => `${Math.round(100 * x / c.LOOK_MOD)}%`;
    const rows = Array.from({ length: c.SKILL_MAX - 1 }, (_, i) => c.skillFor(i + 2, 1)).map((s) =>
      `<tr><td>${s.level}</td><td>${s.depth}</td><td>${s.vision}</td><td>${s.checkVision}</td><td class="from">${s.captureVision}</td>`
        + `<td>${pct(s.vision)}</td><td>${pct(s.captureVision)}</td><td>${pct(s.checkVision)}</td></tr>`);
    const link = (href, text) => `<a href="${href}">${text}</a> <span class="url">${href.replace(/^https:\/\//, "")}</span>`;
    return {
      anchor: "/* Each level's depth",
      html: `<h2>Choosing the knobs <span class="at">lines ${at("/* Each level's depth")}&ndash;${at("interface LevelSettings {") + 4}</span></h2>
<p>An engine at full strength beats nearly everyone. So Pedagog weakens itself to one of ${c.SKILL_MAX} levels, set by
Skill_Level. Each level must play at about the right rating and make a person&rsquo;s mistakes. Three numbers in
<code>LEVEL_SETTINGS</code>, the knobs, set each level:</p>
<ul>
<li><b>depth</b>: how many plies the level looks ahead. Depth&nbsp;3 is my move, your reply and my next move.</li>
<li><b>vision</b>: the chance, out of ${c.LOOK_MOD}, that ${code("seesMove()")} notices a quiet move. The search never
considers an unnoticed move, for either side, at any depth.</li>
<li><b>checkVision</b>: the same chance for a move that gives check.</li>
</ul>
<p>${code("skillFor()")} works out a fourth number, <code>captureVision</code>, from the vision. A capture is noticed as
often as with two looks at the vision (${ref("capturevision")}). With one look at the vision, every level gave away
3&ndash;4.5 times as much material as people.</p>
<p>Strength is an Elo rating, measured in games against a rated opponent (&ldquo;Measuring a level&rdquo;).
Level&nbsp;10 aims at Maia-1900, a program that plays like people rated 1900. The knobs came from three earlier
designs:</p>
<ul>
<li><b>Five knobs</b> (<code>engine-classic.ts</code>) added a chance of one more ply and a rate of worse moves. Five
numbers that interact are hard to tune, and level&nbsp;10 came out 41&nbsp;Elo short.</li>
<li><b>One knob</b>, vision, kept the depth at 5. Level&nbsp;10 matched Maia-1900 but almost never missed a mate in one.
Players rated 1000&ndash;1300 miss 38&ndash;45% of them.</li>
<li><b>A check vision</b> fixed the mates: with fewer checks seen, level&nbsp;10 missed mates in one about as often as
people. That cost 85&nbsp;Elo, and depth&nbsp;6 won it back. So each level uses the shallowest depth that can reach its
target rating.</li>
</ul>
<p>The visions began as the previous engine&rsquo;s, out of 1024, brought to 97ths. Pencil then tuned each level&rsquo;s
depth and visions in games against Maia-1100, Maia-1500, and Maia-1900 (${ref("ladderdata")},
<code>engine-pencil/TUNING.md</code>). Levels 2&ndash;9 search 5 plies at most.</p>
<style>table.knobs th.group { color: #111; border-bottom: 0.6pt solid #999; text-align: center; padding-right: 0.9em; }
table.knobs .from { border-left: 0.6pt solid #999; padding-left: 0.9em; }</style>
<table class="measure knobs">
<tr><th></th><th class="group" colspan="3">set per level</th><th class="group from" colspan="4">worked out</th></tr>
<tr><th>level</th><th>depth</th><th>vision</th><th>check vision</th><th class="from">capture vision</th><th>quiet move</th><th>capture</th><th>check</th></tr>
${rows.join("\n")}</table>
${figcap("knobs", `<code>LEVEL_SETTINGS</code> sets the depth, the vision, and the check vision.
<code>skillFor()</code> works out the capture vision. Each chance of noticing a move is its vision divided by ${c.LOOK_MOD}.`)}
<h3>One-knob engines</h3>
<p>Most engines weaken with one number, and make their mistakes by choosing, not by overlooking:</p>
<ul>
<li><b>Stockfish</b>, Skill Level 0&ndash;19 (or UCI_Elo): searches at least four lines, and at depth 1&nbsp;+&nbsp;level
picks among them, each line pushed by a random amount that grows as the level falls.</li>
<li><b>Sapeli</b>, Level 0&ndash;100: adds noise of up to &plusmn;10&nbsp;&times;&nbsp;(100&nbsp;&#8722;&nbsp;Level) centipawns
to every evaluation; Level&nbsp;0 plays a random move.</li>
<li><b>Patricia</b>, Skill_Level 1&ndash;21 (an Elo from 500 to 3000): searches five lines, and each move adds to a budget
of centipawns it may lose; it plays the worst of the five that the budget covers, sacrifices first, and spends it.</li>
</ul>
<p>All three draw from a clock-seeded random number, so a game cannot be played again. One number is easier to set, and
Pedagog keeps one for the user, Skill_Level. The three knobs behind it make its mistakes repeatable and like a
person&rsquo;s.</p>
<p class="ref">${link("https://github.com/official-stockfish/Stockfish", "Stockfish")}: <code>Skill</code>, src/search.h and
src/search.cpp &middot; ${link("https://github.com/SamuraiDangyo/sapeli-final", "Sapeli")}: Sapeli.c &middot;
${link("https://github.com/Adam-Kulju/Patricia", "Patricia")}: engine/src/human.h &middot; the tries:
extra/variants/engine-simplehuman/README.md</p>`,
    };
  }

  // ---- The engine's dev tools in extra/tools: one figure each, what it does and commands from the project's history.
  function devTools() {
    const tools = [
      {
        id: "toolmatch", name: "match.js",
        what: `Plays a match between two players through cutechess-cli and writes a PGN plus a JSON record of the run
(command, seed, hashes of engines and book, result, duration). Players are levels of this engine (<code>L3</code>),
of an earlier one (<code>prev:L3</code>), Maia, Gaia, or Stockfish.`,
        uses: [
          ["Rating a level in the retune (1a58032): level 10 against Maia, 1000 games",
            "bun extra/tools/match.js L10 maia-1900 1000 \\\n  --engine cand-L10-v1024.ts --seed 4 \\\n  --tag L10-v1024-vs-maia1900"],
          ["One link of the ladder: level 9 against level 10, cutechess seed 1",
            "bun extra/tools/match.js L9 L10 100 \\\n  --engine engine.ts --seed 1 \\\n  --out out/pencil-maia --tag L9-L10-a"],
          ["A smoke test before a release: two quick games, one at a time",
            "bun run match L10 L10 2 --time 0.02 --seed 42 \\\n  --concurrency 1 --tag release-smoke"],
        ],
      },
      {
        id: "tooltune", name: "tune.js",
        what: `Tunes the classic engine&rsquo;s five-setting <code>LEVEL_SETTINGS</code> table. It rates a path of settings
from weakest to strongest, places each level where the fitted curve meets its target, then verifies each level
against its nearest rated players and re-places misses. Resumable: the same command continues a run.`,
        uses: [
          ["Its first run (b449c40), writing the tuned rows into the engine",
            "bun extra/tools/tune.js --tag retune --write"],
          ["Counting a full run&rsquo;s games without playing one",
            "bun extra/tools/tune.js --simulate --tag cost"],
          ["Re-tuning only two levels, to new targets",
            "bun extra/tools/tune.js --levels 5-6 \\\n  --targets 5=1250,6=1350"],
        ],
      },
      {
        id: "toolelo", name: "elo.js",
        what: `Fits one Elo rating per player to the games in the PGN files it is given, with one player held at a
fixed rating, and 95% intervals from a bootstrap. It reads only the files named, never every match on disk.`,
        uses: [
          ["Rating a set of calibration games against Maia-1900",
            "bun extra/tools/elo.js --anchor maia-1900=1755 \\\n  --json out/elo-preview.json \\\n  out/r10/r10-L2-vs-maia-1100.pgn out/r10/r10-L3-vs-L2.pgn"],
          ["The ladder: Maia-1900 held at 1755, with every link&rsquo;s games",
            "bun extra/tools/elo.js --anchor maia-1900=1755 \\\n  out/pencil-tune/L10-c86-*.pgn out/pencil-maia/*.pgn"],
        ],
      },
      {
        id: "tooldiff", name: "uci-diff.js",
        what: `Feeds the same UCI scripts (perft, a search at every level, Chess960, bench) to <code>engine.ts</code> and to
another engine, and compares the replies line by line, ignoring time and nps. Exit status 0 means every script matched.`,
        uses: [
          ["Checking a port to another language (040cb29)",
            "bun run diff dotnet ports/csharp/bin/Engine.dll"],
          ["Checking that a refactor, such as the regrouped sections, plays the same moves",
            "bun run diff bun path/to/old/engine.ts"],
        ],
      },
      {
        id: "toolblunders", name: "blunders.py",
        what: `Judges each move of the engine&rsquo;s levels with Stockfish at a fixed depth: a move that costs 20 points of
winning chance is a blunder, 10 a mistake; decided positions are skipped. Gives the rates per level.
Needs python-chess and Stockfish.`,
        uses: [
          ["Checking the retuned levels&rsquo; blunder rates against the documented ones (ea34a6d)",
            "python extra/tools/blunders.py --depth 12 \\\n  --out out/blunders.json out/tune/*.pgn"],
          ["Judging one level at a time, then merging the results",
            "python extra/tools/blunders.py --levels 5 \\\n  --out out/blunders-L5.json out/tune/*.pgn\npython extra/tools/blunders.py --merge out/blunders-L*.json \\\n  --out out/blunders.json"],
        ],
      },
      {
        id: "toolplot", name: "plot.py",
        what: `Draws the skill ladder from elo.js&rsquo;s JSON: the rating of each level and the Elo it gains over the
level below; with a style summary, a second figure of how aggressively each level plays. Needs Matplotlib.`,
        uses: [
          ["The calibration figure, from a rating and a style summary",
            "python extra/tools/plot.py --elo out/elo-preview.json \\\n  --style out/style-preview.json \\\n  --out out/skill-curve-preview.png"],
        ],
      },
      {
        id: "toolbook", name: "book-engine.js",
        what: `A UCI proxy that answers from a bot&rsquo;s web-app opening book, as the app does, and passes everything else
to the engine behind it. Given to match.js as <code>--engine</code>; set up through environment variables,
since that option takes one path.`,
        uses: [
          ["Measuring the Hedgehog bot as the app plays it, book and all (9d6d54c)",
            "PEDAGOG_APP_BOOK=hedgehog \\\nPEDAGOG_BOOK_ENGINE=extra/variants/engine-hedgehog/engine-hedgehog.ts \\\n  bun run match L10 sf1550 200 --book none \\\n  --engine extra/tools/book-engine.js"],
          ["The same, with a random Skill_Seed each game, as the app draws one (9110e6c)",
            "PEDAGOG_RANDOM_SEED=1 PEDAGOG_APP_BOOK=hedgehog ... \\\n  bun run match L10 sf1550 200 --book none \\\n  --engine extra/tools/book-engine.js"],
        ],
      },
    ];
    const samples = devToolSamples();
    const trimmed = (out, { head, tail }) => {
      const lines = out.split("\n");
      return head && lines.length > head + tail + 1 ? [...lines.slice(0, head), "...", ...lines.slice(-tail)].join("\n") : out;
    };
    // A UCI session: each command in bold, and after each go the replies up to its bestmove.
    const session = (input, out) => {
      const replies = out.split(/(?<=^bestmove [^\n]*)\n/m);
      return input.reduce(({ html, k }, line) => line.startsWith("go")
        ? { html: [...html, `<b>${escape(line)}</b>`, escape(replies[k] ?? "")], k: k + 1 }
        : { html: [...html, `<b>${escape(line)}</b>`], k }, { html: [], k: 0 }).html.join("\n");
    };
    const sample = (name) => {
      const spec = DEVTOOL_SAMPLES[name];
      const { out, image } = samples[name];
      return `<pre class="out sample"><span class="why"># A small run, made when this book was built</span>
$ ${escape(spec.cmd)}
${spec.input ? session(spec.input, out) : escape(trimmed(out, spec))}</pre>
${image ? `<img class="sample" src="data:image/png;base64,${image}" alt="">` : ""}`;
    };
    const figure = (t) => `<h3><code>${t.name}</code></h3>
<pre class="out">${t.uses.map(([why, cmd]) => `<span class="why"># ${why}</span>\n${escape(cmd)}`).join("\n\n")}</pre>
${sample(t.name)}
${figcap(t.id, `<code>${t.name}</code>. ${t.what}`)}`;
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    const groups = [
      ["Dev tools: playing", ["match.js", "book-engine.js"], `<p>Seven tools in <code>extra/tools</code> measure and check
the engine; run them from the repository root. The JavaScript ones share <code>cli.js</code>: each takes <code>--help</code>,
exits 2 on a bad option, and plays on half the logical cores unless told otherwise (<code>--concurrency</code>,
<code>PEDAGOG_CONCURRENCY</code>). Below each, commands from the project&rsquo;s history, then a small run made when this book
was built, with its output; <code>out/</code> is short for <code>extra/tools/out/</code>.</p>`],
      ["Dev tools: tuning and checking", ["tune.js", "uci-diff.js"], ""],
      ["Dev tools: rating", ["elo.js", "blunders.py", "plot.py"], ""],
    ];
    if (groups.flatMap(([, names]) => names).sort().join() !== tools.map((t) => t.name).sort().join()) {
      throw new Error("dev tools: every tool must be on exactly one sheet");
    }
    return groups.map(([title, names, intro]) => ({
      anchor: "const LEVEL_SETTINGS", part: "developing",
      html: `<style>pre.out span.why { color: #666; font-style: italic; }
pre.out.sample { white-space: pre-wrap; margin-top: 0.6em; } img.sample { width: 50%; display: block; margin: 0.3em auto; }</style>
<h2>${title}</h2>
${intro}
${names.map((n) => figure(byName[n])).join("\n")}`,
    }));
  }

  return [glossary(), parseFenTrace(), glanceByHand(), iterativeDeepening(), repetitionWalk(), cutechessSession(), timeLimits(), makingX88(), searchWindow(), measurements(),
    choosingKnobs(), ...devTools()];
}
