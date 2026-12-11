// Note pages for the printed engine.ts, used by print-engine.js. Each note is one page and names the text
// it annotates (its anchor); note-pages.py puts it right after the page where that text is printed.
// The board diagrams, legal-move counts and sample output come from running engine.ts at build time.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createContext, runInContext } from "node:vm";
import { engineJs } from "./engine-js.js";
import { cached } from "./figure-cache.js";
import { Chess } from "../web/vendor/chess.mjs/src/Chess.js";

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const thousands = (n) => n.toLocaleString("en-US");

export function notes(root, lines) {
  const enginePath = resolve(root, "extra", "variants", "engine-two-knob", "engine-two-knob.ts");
  const engineSource = readFileSync(enginePath, "utf8");
  const engine = (input, args = []) => cached("engine", [engineSource, args, input], () => {
    const run = spawnSync(process.execPath, [enginePath, ...args], { input, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`engine.ts failed: ${run.stderr}`);
    return run.stdout.replace(/\r\n/g, "\n").trimEnd().split("\n");
  });
  const lineOf = (text) => lines.findIndex((line) => line.includes(text)) + 1;
  const pieceDir = resolve(root, "extra", "web", "vendor", "pieces", "cburnett");
  const pieceImages = Object.fromEntries([..."PNBRQKpnbrqk"].map((c) => {
    const name = (c === c.toUpperCase() ? "w" : "b") + c.toUpperCase();
    const svg = readFileSync(resolve(pieceDir, `${name}.svg`));
    return [c, `data:image/svg+xml;base64,${svg.toString("base64")}`];
  }));
  const input = (text) => `<pre class="in">${text.split("\n").map((l) => `<span>&gt; </span>${escape(l)}`).join("\n")}</pre>`;
  const pieceImg = (c) => `<img src="${pieceImages[c]}" alt="${c}">`;
  // Figure labels are numbered in page order once the notes are sorted; ref(key) cites fig(key) by number.
  let figCount = 0;
  // The exhibits of rows and numbers, numbered as tables apart from the figures.
  const TABLES = new Set(["measure", "perfttests", "perftvariants", "psqterms", "fork", "zobsum"]);
  const fig = (key = `auto${++figCount}`) => `<span class="fig">@@FIG:${key}@@</span>`;
  const ref = (key) => `@@REF:${key}@@`;
  const figcap = (key, text) => `<p class="figcap">${fig(key)} ${text}</p>`;

  const benchStart = lineOf("const BENCH_FENS");
  const fens = benchFens(lines, benchStart);
  const benchOut = engine("", ["bench"]);
  const benchNodes = benchOut.filter((l) => l.startsWith("info string")).map((l) => Number(l.split(" ")[2]));
  const moveCounts = engine(fens.map((fen) => `position fen ${fen}\nperft 1\n`).join(""))
    .filter((l) => l.startsWith("perft 1 nodes")).map((l) => Number(l.split(" ")[3]));
  const sample = engine(`position fen ${fens[1]}\nd\nposition startpos\nperft 3\n`);
  const startD = engine("position startpos\nd\n");
  const EP_MOVES = "e2e4 c7c5 e4e5 d7d5";
  const epD = engine(`position startpos moves ${EP_MOVES}\nd\n`);
  const epTakenD = engine(`position startpos moves ${EP_MOVES} e5d6\nd\n`);
  const fenOf = (dOut) => dOut.find((l) => l.startsWith("fen ")).slice(4);
  // Chess960 start position 419, given with KQkq; the engine writes the rights back as rook files.
  const SP419_IN = "setoption name UCI_Chess960 value true\nposition fen brnqnkrb/pppppppp/8/8/8/8/PPPPPPPP/BRNQNKRB w KQkq - 0 1\nd";
  const sp419D = engine(`${SP419_IN}\n`);
  if (fenOf(sp419D).split(" ")[2] !== "GBgb") throw new Error("Chess960 note expects GBgb");
  if (!fenOf(epD).includes(" d6 ")) throw new Error("en passant note expects d6 in the FEN");
  const CASTLE_MOVES = "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6";
  const castleD = engine(`position startpos moves ${CASTLE_MOVES}\nd\n`);
  const castledD = engine(`position startpos moves ${CASTLE_MOVES} e1g1\nd\n`);
  if (fenOf(castleD).split(" ")[2] !== "KQkq" || fenOf(castledD).split(" ")[2] !== "kq") {
    throw new Error("castling note expects KQkq, then kq");
  }
  // The same rook-and-pawn ending with a fresh halfmove clock and one ply short of the fifty-move draw.
  const FIFTY_FENS = ["8/8/4k3/8/8/8/4P3/R3K3 w - - 0 120", "8/8/4k3/8/8/8/4P3/R3K3 w - - 99 120"];
  const fiftyRuns = FIFTY_FENS.map((fen) => {
    const out = engine(`position fen ${fen}\nd\ngo depth 6\n`);
    const info = out.filter((l) => l.startsWith("info depth 6 ")).at(-1);
    const best = out.find((l) => l.startsWith("bestmove "));
    if (!info || !best) throw new Error(`fifty-move note: no search result for ${fen}`);
    // Nodes, speed and time vary from run to run and only widen the line.
    const short = info.replace(/ nodes \d+ nps \d+ time \d+/, " …");
    return { fen, out: [...out.filter((l) => !l.startsWith("info ") && l !== best), short, best], best: best.split(" ")[1] };
  });
  if (fiftyRuns[0].best !== "e1f2" || fiftyRuns[1].best !== "e2e3") {
    throw new Error(`fifty-move note expects e1f2, then e2e3; got ${fiftyRuns.map((r) => r.best).join(", ")}`);
  }

  // Board diagrams are inline SVG, one unit per square, so they print as vectors: white light squares and
  // pale grey dark squares. A flat fill halftones evenly on a black-and-white printer, where grey or thin hatch
  // lines would break up.
  const DARK_SQUARE = "#e0e0e0";
  const pieceSvgs = Object.fromEntries([..."PNBRQKpnbrqk"].map((c) => {
    const name = (c === c.toUpperCase() ? "w" : "b") + c.toUpperCase();
    const svg = readFileSync(resolve(pieceDir, `${name}.svg`), "utf8");
    return [c, svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>"))];
  }));
  const boardUnits = (fen, lineWidth) => {
    const dark = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)])
      .filter(([f, r]) => (f + r) % 2).map(([f, r]) => `<rect x="${f}" y="${r}" width="1" height="1"/>`).join("");
    const pieces = fen.split(" ")[0].split("/").flatMap((row, r) =>
      [...row].flatMap((c) => /\d/.test(c) ? Array(Number(c)).fill("") : [c]).map((c, f) =>
        c ? `<svg x="${f}" y="${r}" width="1" height="1" viewBox="0 0 45 45">${pieceSvgs[c]}</svg>` : ""));
    return `<rect width="8" height="8" fill="#fff"/><g fill="${DARK_SQUARE}">${dark}</g>` +
      `${pieces.join("")}<rect width="8" height="8" fill="none" stroke="#000" stroke-width="${lineWidth * 2.5}"/>`;
  };

  // `mark` frames squares, e.g. "d6" or "e1 h1", with a heavy inset border, as the best squares on the PSQ pages.
  const markSvg = (squares) => squares.split(" ").filter(Boolean).map((sq) =>
    `<rect x="${sq.charCodeAt(0) - 97 + 0.06}" y="${8 - Number(sq[1]) + 0.06}" width="0.88" height="0.88" fill="none" stroke="#000" stroke-width="0.09"/>`).join("");

  // `arrows`, e.g. ["e7d6"], draws dashed arrows from square to square, for moves a player overlooks.
  const arrowSvg = (moves) => moves.map((m) => {
    const [x1, y1, x2, y2] = [m.charCodeAt(0) - 96.5, 8.5 - Number(m[1]), m.charCodeAt(2) - 96.5, 8.5 - Number(m[3])];
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const [tx, ty] = [x2 - ux * 0.12, y2 - uy * 0.12], [bx, by] = [tx - ux * 0.34, ty - uy * 0.34];
    const head = `${tx},${ty} ${bx - uy * 0.17},${by + ux * 0.17} ${bx + uy * 0.17},${by - ux * 0.17}`;
    return `<line x1="${x1 + ux * 0.18}" y1="${y1 + uy * 0.18}" x2="${bx}" y2="${by}" stroke="#fff" stroke-width="0.2" stroke-linecap="round"/>` +
      `<line x1="${x1 + ux * 0.18}" y1="${y1 + uy * 0.18}" x2="${bx}" y2="${by}" stroke="#000" stroke-width="0.1" stroke-dasharray="0.16 0.1"/>` +
      `<polygon points="${head}" fill="#000" stroke="#fff" stroke-width="0.05"/>`;
  }).join("");

  // Each board leaves a POS marker so the positions index can find it and the figure number after it.
  function board(fen, big = false, mark = "", arrows = []) {
    const side = fen.split(" ")[1] === "b" ? "black" : "white";
    const ranks = [..."87654321"].map((r) => `<span>${r}</span>`).join("");
    const files = [..."abcdefgh"].map((f) => `<span>${f}</span>`).join("");
    const units = big ? boardUnits(fen, 0.01) : boardUnits(fen, 0.018);
    return `<!--POS:${fen}--><div class="diagram"><div class="ranks">${ranks}</div><div class="board">` +
      `<svg viewBox="0 0 8 8" width="100%" height="100%">${units}${markSvg(mark)}${arrowSvg(arrows)}</svg>` +
      `<b class="stm ${side}" title="${side} to move"></b></div><div class="files">${files}</div></div>`;
  }

  // ---- Search tree terms: one iteration at depth 3, after Wikipedia's negamax figure. The position and the
  // principal variation are real: at depth 3 the engine plays f4 f5 Qxd5 and never sees ...Rxd5.
  // The figure comes first and the heading over the glossary below it, so the figure has a page to itself.
  function depthPly() {
    const anchorLine = lineOf("draft and ply move in opposite");
    const fen = "3r2k1/5ppp/8/3p4/8/8/5PPP/3Q2K1 w - - 0 1";
    const out = engine(`position fen ${fen}\ngo depth 3\ngo depth 4\nperft 1\n`);
    const info = (d) => {
      const line = out.find((l) => l.startsWith(`info depth ${d} `));
      if (!line) throw new Error(`no depth ${d} line for the search tree note`);
      return { cp: Number(line.match(/score cp (-?\d+)/)[1]), pv: line.split(" pv ")[1] };
    };
    const [d3, d4] = [info(3), info(4)];
    if (!d3.pv.startsWith("f2f4 f7f5 d1d5")) throw new Error(`search tree note expects pv f2f4 f7f5 d1d5, got ${d3.pv}`);
    const legal = Number(out.find((l) => l.startsWith("perft 1 nodes")).split(" ")[3]);
    const pawns = (cp) => `+${(cp / 100).toFixed(2)}`;

    const W = 510, rowY = [76, 134, 192, 250, 302], treeLeft = 92, treeRight = 336;
    const leafX = (i) => treeLeft + i * ((treeRight - treeLeft) / 11);
    // Moves into each node, level by level, left to right; the middle line is the principal variation.
    const moves = [
      ["Qxd5", "f4", "h3"],
      ["Rxd5", "h6", "f5", "h6", "h6", "g6"],
      ["f3", "h3", "Qxd8+", "Qe4", "Kf1", "Qxd5", "Qxd5", "g3", "Qxd5", "f4", "Qxd5", "Kh2"],
    ];
    const nodes = [[], [], [], []];
    for (let i = 0; i < 12; i++) nodes[3].push({ x: leafX(i), move: moves[2][i] });
    for (const [level, fan] of [[2, 2], [1, 2], [0, 3]])
      for (let i = 0; i < nodes[level + 1].length; i += fan) {
        const kids = nodes[level + 1].slice(i, i + fan);
        nodes[level].push({ x: kids.reduce((sum, k) => sum + k.x, 0) / kids.length, kids, move: level ? moves[level - 1][i / fan] : "" });
      }
    const pvPath = [nodes[0][0], nodes[1][1], nodes[2][2], nodes[3][5]];
    const leaf = nodes[3][5];
    const beyond = [{ x: leaf.x - 12, move: "Rxd5" }, { x: leaf.x + 12, move: "Rf8" }];
    const label = (x1, y1, x2, y2, text, cls) => {
      const raw = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
      const angle = raw > 90 ? raw - 180 : raw < -90 ? raw + 180 : raw;
      return `<text transform="translate(${((x1 + x2) / 2).toFixed(1)} ${((y1 + y2) / 2).toFixed(1)}) rotate(${angle.toFixed(1)})" ` +
        `y="-2.6" text-anchor="middle" class="edge-move ${cls}">${text}</text>`;
    };

    const bandNames = ["White&#8217;s moves (ply 1)", "Black&#8217;s replies (ply 2)",
      "White&#8217;s moves (ply 3)", "replies past the horizon: unseen"];
    const bands = [0, 1, 2, 3].map((k) =>
      `<rect x="0" y="${rowY[k] + 13}" width="${W}" height="${rowY[k + 1] - rowY[k] - 26}" ` +
      `class="band b${k % 2}${k === 3 ? " past" : ""}"/>` +
      (k < 3 ? `<rect x="${W - 16}" y="${(rowY[k] + rowY[k + 1]) / 2 - 3.5}" width="7" height="7" class="stm-${k % 2 ? "black" : "white"}"/>` : "") +
      `<text x="352" y="${(rowY[k] + rowY[k + 1]) / 2 + 3}" class="band-label">${bandNames[k]}</text>`);
    const rowNames = ["draft 3 &#183; root", "draft 2", "draft 1", "draft 0 &#183; leaves"];
    const rows = rowNames.map((name, l) =>
      `<text x="8" y="${rowY[l] + 4}">ply ${l}</text><text x="352" y="${rowY[l] + 4}" class="row-label">${name}</text>`);
    const edges = [], labels = [], dots = [];
    nodes.forEach((level, l) => level.forEach((n) => {
      (n.kids || []).forEach((k) => {
        const pv = pvPath.includes(n) && pvPath.includes(k);
        edges.push(`<line x1="${n.x}" y1="${rowY[l]}" x2="${k.x}" y2="${rowY[l + 1]}" class="${pv ? "pv" : ""}"/>`);
        labels.push(label(n.x, rowY[l], k.x, rowY[l + 1], k.move, pv ? "pv" : ""));
      });
      dots.push(`<circle cx="${n.x}" cy="${rowY[l]}" r="${l === 3 ? 5.5 : 7}" class="${pvPath.includes(n) ? "pv" : ""}"/>`);
    }));
    const past = beyond.map((b) =>
      `<line x1="${leaf.x}" y1="${rowY[3]}" x2="${b.x}" y2="${rowY[4]}" class="past"/>` +
      `<circle cx="${b.x}" cy="${rowY[4]}" r="5.5" class="past"/>` +
      label(leaf.x, rowY[3], b.x, rowY[4], b.move, "faint"));

    const root = nodes[0][0], sq = 9, boardX = root.x + 22, boardY = 6;
    const boardSvg = `<g transform="translate(${boardX} ${boardY}) scale(${sq})">${boardUnits(fen, 0.025)}</g>` +
      `<rect x="${boardX + 8 * sq + 3}" y="${boardY + 8 * sq - 6}" width="6" height="6" class="stm-white"/>` +
      `<line x1="${root.x + 7}" y1="${rowY[0] - 4}" x2="${boardX}" y2="${boardY + 8 * sq - 8}" class="leader"/>` +
      `<text x="${boardX + 8 * sq + 14}" y="${boardY + 9}" class="small-label">White to move</text>` +
      `<text x="${boardX + 8 * sq + 14}" y="${boardY + 20}" class="small-label">${legal} legal moves</text>`;

    const legend = `<circle cx="14" cy="14" r="5.5"/><text x="26" y="17.5" class="small-label">node = a position</text>` +
      `<line x1="8" y1="34" x2="20" y2="34"/><text x="26" y="37.5" class="small-label">edge = a move</text>`;

    const horizonY = rowY[3] + 14;
    const svg = `<svg class="tree" viewBox="0 0 ${W} 316" width="${W}pt" height="316pt">
${bands.join("")}
<line x1="0" y1="${horizonY}" x2="${W}" y2="${horizonY}" class="horizon"/>
<text x="8" y="${horizonY + 12}" class="horizon-label">horizon</text>
${rows.join("")}<text x="8" y="${rowY[4] + 4}" class="faint">ply 4</text>
<text x="352" y="${rowY[0] - 16}" class="invariant">draft + ply = 3 at every node</text>
<path d="M 62 ${rowY[0]} H 68 V ${rowY[3]} H 62" class="bracket"/>
<text transform="translate(78 ${(rowY[0] + rowY[3]) / 2}) rotate(-90)" text-anchor="middle" class="small-label">depth 3</text>
${edges.join("")}${past.join("")}${dots.join("")}${labels.join("")}
<text x="${root.x - 12}" y="${rowY[0] - 8}" text-anchor="end" class="call">root(pos, 3)</text>
${boardSvg}${legend}
</svg>`;
    const term = (name, text) => `<dt>${name}</dt><dd>${text}</dd>`;
    return {
      anchor: "draft and ply move in opposite",
      html: `<div style="break-inside: avoid"><p>${fig("tree")} One iteration of <code>think()</code> at depth 3 from the position shown, drawing three of White&rsquo;s
${legal} moves and two replies to each. Each band is one ply: light for White&rsquo;s moves, dark for Black&rsquo;s, marked with a white or black square. The bold line is the principal variation the
engine really finds.</p>
${svg}</div>
<h2>Search tree terms <span class="at">line ${anchorLine}</span></h2>
<div class="two"><dl>
${term("Ply", "One move by one side: half a move in the chess sense. Each band is a ply.")}
${term("Ply index <code>ply</code>", "Plies from the root down to a node. engine.ts uses it for mate scores (<code>-MATE + ply</code>: a nearer mate scores better), for draws (only looked for when <code>ply &gt; 0</code>), for the skill (<code>overlooks()</code>) and for the <code>MAX_PLY</code> cap.")}
${term("Depth", "How far an iteration looks: <code>think()</code> searches depth 1, 2, 3, &hellip; (iterative deepening), and the current one is <code>rootDepth</code>.")}
${term("Draft <code>draft</code>", "Plies still to search below a node: the Chess Programming Wiki&rsquo;s word, and the name of <code>search()</code>&rsquo;s parameter. Each call passes <code>draft - 1</code> and <code>ply + 1</code>, so draft + ply is the same at every node: the iteration&rsquo;s depth, 3 here.")}
</dl><dl>
${term("Root, leaf", "The root is the position the engine must move in. A leaf has draft 0 and is not searched: <code>evaluate()</code> judges it as it stands.")}
${term("Horizon", "The edge of the tree, where the draft runs out. Nothing past it is seen.")}
${term("Horizon effect", `1.Qxd5 loses the queen to 1&hellip;Rxd5 inside the tree, but after 1.f4 f5 2.Qxd5 the recapture falls at ply 4, past the horizon, so depth 3 plays 1.f4 and scores ${pawns(d3.cp)}; depth 4 sees it and says ${pawns(d4.cp)}. A quiescence search, which plays captures on past the horizon, is the usual cure (Berliner, 1973); Pedagog has none.`)}
${term("Negamax", "Crossing a band flips a score&rsquo;s sign: what is good for one side is bad for the other.")}
</dl></div>
<p class="ref">Chess Programming Wiki: <a href="https://chessprogramming.org/Depth">Depth</a>, <a href="https://chessprogramming.org/Ply">Ply</a>,
<a href="https://chessprogramming.org/Horizon_Effect">Horizon Effect</a> <span class="url">chessprogramming.org</span> &middot;
figure after Wikipedia&rsquo;s <a href="https://en.wikipedia.org/wiki/Negamax">Negamax</a> <span class="url">en.wikipedia.org/wiki/Negamax</span></p>`,
    };
  }

  // ---- The 0x88 board layout, next to the comment that introduces it.
  function boardLayout() {
    const hex = (n) => n.toString(16).toUpperCase().padStart(2, "0");
    const files = "abcdefgh";
    const grid = [];
    for (let rank = 7; rank >= 0; rank--) {
      const cells = [];
      for (let col = 0; col < 16; col++) {
        const sq = rank * 16 + col, on = col < 8;
        cells.push(`<td class="${on ? ((rank + col) % 2 ? "l" : "d") : "off"}"><b>0x${hex(sq)}</b>${sq}</td>`);
      }
      grid.push(`<tr><th class="rank">${rank + 1}</th>${cells.join("")}</tr>`);
    }
    grid.push(`<tr><th></th>${[...files].map((f) => `<th class="file">${f}</th>`).join("")}<th colspan="8" class="file off">off the board</th></tr>`);
    return {
      anchor: "Squares use the 0x88 layout",
      html: `<h2>The 0x88 board <span class="at">lines ${lineOf("Squares use the 0x88 layout")}&ndash;${lineOf("Everything that depends on the layout")}</span></h2>
<p>A square is <code>16 &times; rank + file</code>: the board is the left half of a 16 &times; 8 grid. Every
square on the board has bits 3 and 7 clear, so <code>onBoard()</code> is one test, <code>(sq &amp; 0x88) === 0</code>.
Each square shows its number in hex (bold), where the high digit is the rank and the low digit the file, and in decimal below.</p>
<div style="break-inside: avoid"><table class="x88">${grid.join("")}</table>
${figcap("x88", "Square numbers on the 0x88 board")}</div>
<p>A step off the side lands in the right half (h1 + 1 = 0x08: bit 3 set); a step off the top or bottom sets bit 7
(a1 &#8722; 16 = &#8722;16, which ends in binary &hellip;1111 0000). On a plain 0&ndash;63 board a knight on h1 adding
10 would land on b3, so it would need a separate check for wrapping round the edge.</p>
<p>Tables that should not depend on the layout (Zobrist keys, piece-square tables) use <code>index64()</code> instead,
<code>8 &times; rank + file</code>: 0 for a1 up to 63 for h8. The bits of a square are drawn in ${ref("square")}.</p>`,
    };
  }

  // ---- Bit diagrams. Each row is one value, bit 0 on the right, tinted by the field each bit belongs to.
  const bitTable = (width, fields, rows) => {
    const order = Array.from({ length: width }, (_, i) => width - 1 - i);
    const fieldOf = (b) => fields.findIndex(([hi, lo]) => b <= hi && b >= lo);
    const cls = (b) => {
      const f = fieldOf(b);
      const edge = b > 0 && fieldOf(b - 1) !== f ? " edge" : b > 0 && b % 4 === 0 ? " nib" : "";
      return (f < 0 ? "u" : `f${fields[f][3]}`) + edge;
    };
    const head = `<tr><th></th>${order.map((b) => `<td class="n">${b}</td>`).join("")}<th></th></tr>`;
    const body = rows.map(([label, value, note = ""]) =>
      `<tr><th>${label}</th>${order.map((b) => `<td class="${cls(b)}">${(value >>> b) & 1}</td>`).join("")}<td class="note">${note}</td></tr>`);
    const groups = order.reduce((acc, b) => {
      const f = fieldOf(b), last = acc[acc.length - 1];
      return last && last.f === f ? [...acc.slice(0, -1), { f, n: last.n + 1 }] : [...acc, { f, n: 1 }];
    }, []);
    const named = fields.some(([, , name]) => name);
    const foot = named ? `<tr><th></th>${groups.map(({ f, n }) =>
      `<td colspan="${n}" class="name">${f < 0 ? "" : fields[f][2]}</td>`).join("")}<th></th></tr>` : "";
    return `<table class="bits w${width}">${head}${body.join("")}${foot}</table>`;
  };
  const ops = (text) => `<pre class="ops">${text}</pre>`;
  const hex32 = (n) => "0x" + (n >>> 0).toString(16).toUpperCase().padStart(8, "0");

  // ---- Bit operations, part 1: the packed values (pieces, squares, moves, castling rights).
  function bitsPacked() {
    const encode = (from, to, promo, type) => from | (to << 7) | (promo << 14) | (type << 17);
    const pawnPush = encode(0x14, 0x34, 0, 0), promotion = encode(0x64, 0x74, 5, 0), castle = encode(0x04, 0x07, 0, 2);
    return {
      anchor: "function now(",
      html: `<h2>Bit operations: packed values <span class="at">lines ${lineOf("Colours are 0 and 1")}&ndash;${lineOf("function encodeMove(") + 3}</span></h2>
<p>Several values are small fields packed into one integer. Bit 0 is on the right. <code>&amp;</code> keeps the bits set
in both numbers, so <code>x &amp; 7</code> keeps the low three; <code>x &gt;&gt; n</code> slides the bits n places right,
dropping the lowest n; <code>|</code> combines fields that do not overlap; <code>x &lt;&lt; n</code> slides them left.</p>
<h3>${fig()} A piece: <code>makePiece()</code>, <code>typeOf()</code>, <code>colourOf()</code></h3>
${bitTable(4, [[3, 3, "colour", 1], [2, 0, "type", 0]], [
  [pieceImg("N"), 2, "white knight: 2 | 0 &lt;&lt; 3 = 2"],
  [pieceImg("n"), 10, "black knight: 2 | 1 &lt;&lt; 3 = 10"],
  [pieceImg("k"), 14, "black king: 6 | 1 &lt;&lt; 3 = 14"],
])}
${ops(`typeOf(10)   = 10 &amp; 7   = 2   knight
colourOf(10) = 10 &gt;&gt; 3  = 1   black`)}
<p class="small">Codes 7 and 8 are never pieces, hence the two dots in <code>PIECE_CHARS = ".PNBRQK..pnbrqk"</code>.</p>
<h3>${fig("square")} A square: <code>fileOf()</code>, <code>rankOf()</code>, <code>onBoard()</code></h3>
${bitTable(8, [[7, 7, "off", 3], [6, 4, "rank", 1], [3, 3, "off", 3], [2, 0, "file", 0]], [
  ["e4", 0x34, "0x34 = 52"],
  ["h1 + 1", 0x08, "0x08: bit 3, off the right edge"],
  ["a1 &#8722; 16", -16, "&#8722;16: bit 7, off the bottom"],
])}
${ops(`fileOf(0x34)  = 0x34 &amp; 7               = 4      file e
rankOf(0x34)  = 0x34 &gt;&gt; 4              = 3      rank 4
onBoard(0x34) = (0x34 &amp; 0x88) === 0     = true   0x34 &amp; 0x88 = 0x00
onBoard(0x08) = (0x08 &amp; 0x88) === 0     = false  0x08 &amp; 0x88 = 0x08`)}
<h3>${fig()} A move: <code>encodeMove()</code>, <code>fromSq()</code>, <code>toSq()</code>, <code>promoType()</code>, <code>moveType()</code></h3>
${bitTable(19, [[18, 17, "type", 3], [16, 14, "promo", 2], [13, 7, "to", 1], [6, 0, "from", 0]], [
  ["e2e4", pawnPush, thousands(pawnPush)],
  ["e7e8q", promotion, `${thousands(promotion)}: promo 5, queen`],
  ["e1h1", castle, `${thousands(castle)}: type 2, castling`],
])}
${ops(`encodeMove(from, to, promo, type) = from | (to &lt;&lt; 7) | (promo &lt;&lt; 14) | (type &lt;&lt; 17)
fromSq(move)    = move &amp; 127            127 = 0x7F, seven 1 bits
toSq(move)      = (move &gt;&gt; 7) &amp; 127
promoType(move) = (move &gt;&gt; 14) &amp; 7
moveType(move)  = (move &gt;&gt; 17) &amp; 3`)}
<p class="small">Castling is written king-takes-own-rook (e1h1), so it works in Chess960 too. A packed 0 would be
a1 to a1, no promotion, which no piece can play; so 0 is free to mean <code>NO_MOVE</code>, and a new, all-zero
array starts out holding no moves.</p>`,
    };
  }

  // ---- Bit operations: castling rights, beside hasRight().
  function bitsCastling() {
    return {
      anchor: "function hasRight(",
      html: `<h2>Bit operations: castling rights <span class="at">line ${lineOf("function hasRight(")}</span></h2>
<p>The four castling rights are four bits of one number, so a set of rights is a number from 0 to 15.</p>
<h3>${fig("rights")} Castling rights: <code>hasRight()</code> and <code>castlingRightsMask</code></h3>
${bitTable(4, [[3, 3, "q", 3], [2, 2, "k", 2], [1, 1, "Q", 1], [0, 0, "K", 0]], [
  ["KQkq", 15, "all four rights"],
  ["mask[e1]", ~(3 << 0), "~(3 &lt;&lt; 0): the white king's square"],
  ["mask[h8]", ~(1 << 2), "~(1 &lt;&lt; 2): Black's kingside rook"],
  ["after Ke2", 15 & ~3, "rights &amp; mask[from] &amp; mask[to]"],
])}
${ops(`castlingRights |= 1 &lt;&lt; right           parseFen(), for each of K, Q, k, q
hasRight(rights, 2) = ((rights &gt;&gt; 2) &amp; 1) !== 0`)}
<p class="small">Right 0 is K (White kingside), 1 Q, 2 k, 3 q. A mask keeps every right except those a move from or to
that square destroys, so <code>makeMove()</code> updates the rights with two ANDs and no ifs.</p>`,
    };
  }

  // ---- Bit operations: hashing. mix32() and seesMove() beside mix32(); xorshift32() and signedness beside it.
  const hashBits = () => {
    const seed = Number(engineConst(lines, "ZOBRIST_SEED"));
    const x = seed | 0, xl = x << 13, a = x ^ xl, ar = a >>> 17, b = a ^ ar, bl = b << 5, next = (b ^ bl) | 0;
    const m = 0x12345678, mr = m >>> 16, folded = m ^ mr;
    const mix32 = (v) => {
      const p = Math.imul(v ^ (v >>> 16), Number(engineConst(lines, "MIX_MULTIPLIER")));
      const q = Math.imul(p ^ (p >>> 16), Number(engineConst(lines, "MIX_MULTIPLIER")));
      return (q ^ (q >>> 16)) >>> 0;
    };
    const hash = mix32(m), first = (hash >>> 20) & 1023, second = (hash >>> 8) & 1023;
    return { seed, x, xl, a, ar, b, bl, next, m, mr, folded, hash, first, second, whole: [[31, 0, "", 0]] };
  };

  function bitsMixing() {
    const { m, mr, folded, hash, first, second, whole } = hashBits();
    return {
      anchor: "return (b ^ (b >>> 16)) >>> 0;",
      html: `<h2>Bit operations: mixing <span class="at">lines ${lineOf("function seesMove(")}&ndash;${lineOf("return (b ^ (b >>> 16)) >>> 0;") + 1}</span></h2>
<p>JavaScript&rsquo;s bit operators work on 32-bit integers. <code>^</code> (XOR) sets a bit where the two inputs differ,
so XORing the same number twice changes nothing: that is how a Zobrist key takes a piece in and out.
<code>&gt;&gt;&gt;</code> shifts right filling with 0; <code>&gt;&gt;</code> would copy the top (sign) bit instead.</p>
<h3>${fig()} Folding in <code>mix32()</code>: <code>x ^ (x &gt;&gt;&gt; 16)</code></h3>
${bitTable(32, whole, [
  ["x", m, hex32(m)],
  ["x &gt;&gt;&gt; 16", mr, hex32(mr)],
  ["x ^ (x &gt;&gt;&gt; 16)", folded, hex32(folded)],
])}
<p class="small">The high half is XORed onto the low half, so the multiplication that follows
(<code>Math.imul</code>, which keeps the low 32 bits of the product) carries high bits into the low ones as well.</p>
<h3>${fig("twolooks")} Two looks from one hash in <code>seesMove()</code></h3>
${bitTable(32, [[29, 20, "first look", 0], [17, 8, "second look", 1]], [
  ["hash", hash, hex32(hash)],
])}
${ops(`firstLook  = (hash &gt;&gt;&gt; 20) &amp; 1023   = ${first}      1023 = 0x3FF, ten 1 bits
secondLook = (hash &gt;&gt;&gt; 8) &amp; 1023    = ${second}      seen if a look &lt; vision (out of 1024)`)}`,
    };
  }

  function bitsXorshift() {
    const { seed, x, xl, a, ar, b, bl, next, whole } = hashBits();
    return {
      anchor: "function xorshift32(",
      html: `<h2>Bit operations: xorshift <span class="at">line ${lineOf("function xorshift32(")}</span></h2>
<p><code>xorshift32()</code> draws the Zobrist keys. Each step XORs the state with shifted copies of itself.</p>
<h3>${fig()} One step of <code>xorshift32()</code>, from <code>ZOBRIST_SEED</code></h3>
${bitTable(32, whole, [
  ["x", x, hex32(x)],
  ["x &lt;&lt; 13", xl, hex32(xl)],
  ["a = x ^ (x &lt;&lt; 13)", a, hex32(a)],
  ["a &gt;&gt;&gt; 17", ar, hex32(ar)],
  ["b = a ^ (a &gt;&gt;&gt; 17)", b, hex32(b)],
  ["b &lt;&lt; 5", bl, hex32(bl)],
  ["b ^ (b &lt;&lt; 5)", next, hex32(next)],
])}
<p class="small">Bits shifted past either end are lost; the XORs spread every bit of x over the result. The last row is the
first number drawn, <code>zobPiece[0]</code>, and the next state.</p>
<h3>${fig()} Signed and unsigned</h3>
${bitTable(32, whole, [["ZOBRIST_SEED", seed, hex32(seed)]])}
${ops(`seed | 0    <span class="to">&rarr;</span> ${thousands(seed | 0).replace("-", "&#8722;")}  = ${hex32(seed)}    read as a signed int32: the top bit counts &#8722;2<sup>31</sup>
seed &gt;&gt;&gt; 0  <span class="to">&rarr;</span>  ${thousands(seed >>> 0)}  = ${hex32(seed)}    read as unsigned`)}
<p class="small">Each line is an expression and the value it evaluates to (&rarr;); <code>seed</code> itself is not
changed. The same 32 bits either way. <code>xorshift32()</code> ends in <code>| 0</code> and keys are held signed;
<code>mix32()</code> ends in <code>&gt;&gt;&gt; 0</code> so that <code>% moves.length</code> is never negative, and
<code>d</code> prints the key with <code>&gt;&gt;&gt; 0</code> so it shows as 8 hex digits.</p>`,
    };
  }

  // ---- The piece-square tables, drawn from psqBonus() itself.
  function psqTables() {
    const start = lineOf("function psqBonus(") - 1;
    const end = lines.findIndex((l, i) => i > start && l.trimEnd() === "}");
    const ts = `const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;\n${lines.slice(start, end + 1).join("\n")}`;
    const psqBonus = new Function(`${new Bun.Transpiler({ loader: "ts" }).transformSync(ts)}\nreturn psqBonus;`)();
    const files = "abcdefgh";
    const pieces = [[1, "P", "Pawn"], [2, "N", "Knight"], [3, "B", "Bishop"], [4, "R", "Rook"], [5, "Q", "Queen"], [6, "K", "King"]];
    const squares = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
    const valid = (type, r) => type !== 1 || (r > 0 && r < 7);
    const blend = ([r, g, b], t) => `rgb(${[r, g, b].map((c) => Math.round(255 + (c - 255) * t)).join(",")})`;
    const heat = (type, phase, scale) => {
      const values = squares.map(([f, r]) => ({ f, r, v: valid(type, r) ? psqBonus(type, f, r)[phase] : null }));
      const top = Math.max(...values.filter((s) => s.v !== null).map((s) => s.v));
      const best = values.filter((s) => s.v === top);
      const cells = values.map(({ f, r, v }) => {
        const fill = v === null ? "#f2f2f2" : v === 0 ? "#fff" : blend(v > 0 ? [26, 128, 60] : [200, 40, 40], 0.12 + 0.68 * Math.abs(v) / scale);
        const ink = v !== null && Math.abs(v) / scale > 0.6 ? "#fff" : "#111";
        const text = v === null ? "" : `<text x="${f + 0.5}" y="${7 - r + 0.63}" fill="${ink}">${v}</text>`;
        const hatch = v !== null && v < 0
          ? `<path d="M${f} ${8 - r - 0.5}L${f + 0.5} ${7 - r}M${f} ${8 - r}L${f + 1} ${7 - r}M${f + 0.5} ${8 - r}L${f + 1} ${8 - r - 0.5}" stroke="${ink}" stroke-width="0.025" opacity="0.6"/>`
          : "";
        return `<rect x="${f}" y="${7 - r}" width="1" height="1" fill="${fill}"/>${hatch}${text}`;
      }).join("");
      const rings = best.map(({ f, r }) => `<rect x="${f + 0.06}" y="${7 - r + 0.06}" width="0.88" height="0.88" fill="none" stroke="#000" stroke-width="0.09"/>`).join("");
      const grid = Array.from({ length: 7 }, (_, i) => `M${i + 1} 0V8M0 ${i + 1}H8`).join("");
      const labels = [..."12345678"].map((n, r) => `<text x="-0.32" y="${7 - r + 0.62}" class="lab">${n}</text>`).join("") +
        [...files].map((c, f) => `<text x="${f + 0.5}" y="8.55" class="lab">${c}</text>`).join("");
      const names = best.map(({ f, r }) => files[f] + (r + 1));
      const sameRank = best.length === 8 && best.every((s) => s.r === best[0].r);
      const where = sameRank ? `all of rank ${best[0].r + 1}` : names.join(" ");
      return `<figure><svg viewBox="-0.6 -0.05 8.7 8.75">${cells}<path d="${grid}" stroke="#bbb" stroke-width="0.03"/>` +
        `<rect width="8" height="8" fill="none" stroke="#000" stroke-width="0.05"/>${rings}${labels}</svg>` +
        `<figcaption>${phase ? "endgame" : "middlegame"} &middot; best ${where} (${top > 0 ? "+" : ""}${top})</figcaption></figure>`;
    };
    const groups = pieces.map(([type, c, name], i) => {
      const all = squares.filter(([, r]) => valid(type, r)).flatMap(([f, r]) => psqBonus(type, f, r).map(Math.abs));
      const scale = Math.max(1, ...all);
      return `<div class="pp"><div class="who">${fig(`psq/${"abcdef"[i]}`)}<!--CAP:${name} piece-square tables--> ${pieceImg(c)} ${name}</div><div class="pair">${heat(type, 0, scale)}${heat(type, 1, scale)}</div></div>`;
    });
    return {
      anchor: "function psqBonus(",
      html: `<h2>The piece-square tables <span class="at">lines ${start + 1}&ndash;${lineOf("const [PSQ_MG, PSQ_EG]")}</span></h2>
<p><code>psqBonus()</code> gives a white piece&rsquo;s bonus in centipawns on each square, once for the middlegame and once
for the endgame. <code>evaluate()</code> adds it to the piece&rsquo;s value and blends the two sums by the game phase.
Plain green squares add and hatched red squares subtract; the deeper the shade, the bigger the number (on one scale per piece);
outlined squares are where the piece most wants to be. Black uses the same tables upside down.</p>
<div class="psq">${groups.join("")}</div>
<p class="small">Pawns never stand on rank 1 or 8, so those squares are left grey. The king flips from hiding behind its
pawns to marching to the centre once the queens and rooks are gone.</p>`,
    };
  }

  // ---- Piece offsets on the 0x88 board.
  function offsets() {
    const anchorLine = lineOf("const KNIGHT_OFFSETS");
    const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33], BISHOP = [-17, -15, 15, 17];
    const ROOK = [-16, -1, 1, 16], KING = [-17, -16, -15, -1, 1, 15, 16, 17];
    const diagram = (title, piece, list, slides) => {
      const rows = [];
      for (let dr = 2; dr >= -2; dr--) {
        const cells = [];
        for (let df = -2; df <= 2; df++) {
          const offset = dr * 16 + df;
          const half = offset / 2;
          const ray = slides && dr % 2 === 0 && df % 2 === 0 && list.includes(half);
          const text = dr === 0 && df === 0 ? pieceImg(piece)
            : list.includes(offset) ? `<b>${offset > 0 ? "+" : "&#8722;"}${Math.abs(offset)}</b>`
            : ray ? "&middot;" : "";
          cells.push(`<td class="${(dr + df) % 2 ? "l" : "d"}">${text}</td>`);
        }
        rows.push(`<tr>${cells.join("")}</tr>`);
      }
      return `<figure><table class="steps">${rows.join("")}</table><figcaption>${fig()} ${title}</figcaption></figure>`;
    };
    // SLIDER_RAYS from isSquareAttacked()'s side: looking out from the square (×) along each ray.
    const rays = () => {
      const rows = [];
      for (let dr = 2; dr >= -2; dr--) {
        const cells = [];
        for (let df = -2; df <= 2; df++) {
          const diagonal = Math.abs(dr) === Math.abs(df), straight = dr === 0 || df === 0;
          const near = Math.max(Math.abs(dr), Math.abs(df)) === 1;
          const text = dr === 0 && df === 0 ? "<b>&times;</b>"
            : diagonal ? (near ? "<b>B</b>" : "&middot;") : straight ? (near ? "<b>R</b>" : "&middot;") : "";
          cells.push(`<td class="${(dr + df) % 2 ? "l" : "d"}">${text}</td>`);
        }
        rows.push(`<tr>${cells.join("")}</tr>`);
      }
      return `<figure><table class="steps">${rows.join("")}</table><figcaption>${fig("rays")} SLIDER_RAYS: looking out from &times;</figcaption></figure>`;
    };
    const lastLine = lineOf("[[BISHOP, BISHOP_OFFSETS], [ROOK, ROOK_OFFSETS]]");
    return {
      anchor: "const KNIGHT_OFFSETS",
      html: `<h2>Piece offsets and slider rays <span class="at">lines ${anchorLine}&ndash;${lastLine}</span></h2>
<p>On the 0x88 board (${ref("x88")}) a step is a fixed number added to the square: up the page is +16,
right is +1.</p>
<div class="diagrams">
${diagram("KNIGHT_OFFSETS: one step", "N", KNIGHT, false)}
${diagram("BISHOP_OFFSETS: slides", "B", BISHOP, true)}
${diagram("ROOK_OFFSETS: slides", "R", ROOK, true)}
${diagram("KING_OFFSETS: one step", "K", KING, false)}
${diagram("The queen slides along KING_OFFSETS", "Q", KING, true)}
${diagram("White pawn captures", "P", [15, 17], false)}
${diagram("Black pawn captures", "p", [-17, -15], false)}
${rays()}
</div>
<p>Knights and kings add each offset once; bishops, rooks and queens keep adding it
(&middot;) until they leave the board or reach a piece (<code>isSlider()</code>). <code>PIECE_OFFSETS</code> is indexed by
piece type, so its pawn slot is empty: pawns are generated apart, pushing by <code>up</code> (+16 or &#8722;16) and
capturing with <code>PAWN_CAPTURE_OFFSETS</code>. <code>isSquareAttacked()</code> uses the same tables backwards: a
square is attacked by a knight if a knight sits one knight step away.</p>
<p><code>SLIDER_RAYS</code> pairs each slider with its offsets, bishop with <code>BISHOP_OFFSETS</code> and rook with
<code>ROOK_OFFSETS</code>. <code>isSquareAttacked()</code> walks out from the square along each ray (${ref("rays")}) and
stops at the first piece: the square is attacked if that piece is the ray&rsquo;s slider (B on diagonals, R on lines)
or a queen. The queen has no
entry of its own, since its rays are the bishop&rsquo;s and the rook&rsquo;s together.</p>`,
    };
  }

  // ---- The bench positions.
  function bench() {
    const about = [
      ["Start position", "20 legal moves; perft 5 is 4,865,609."],
      ["Kiwipete", "Peter McKenzie&rsquo;s perft position: castling both ways, en passant, pins and promotions in one. The usual first stress test of a move generator."],
      ["Perft position 3", "From the Chess Programming Wiki. Kings and rooks share ranks: checks, discovered checks, and after e4 an en passant capture that would expose Black&rsquo;s king."],
      ["Perft position 4", "White is in check from the b6 bishop. Pawns promote for both sides; only Black can castle."],
      ["Perft position 5", "From the Chess Programming Wiki, where it &ldquo;caught bugs in many engines&rdquo;: d7 promotes on d8 or by capturing on c8, and the f2 knight forks Qd1 and Rh1."],
      ["Perft position 6", "Steven Edwards&rsquo; symmetrical middlegame: both sides castled, every minor piece out, Bg5 and Bg4 pinning knights to queens."],
      ["Two Knights Defence", "1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6, White to move: 4.Ng5 attacks f7."],
      ["Sicilian Dragon, Yugoslav Attack", "Kings castled on opposite wings, so both sides race their pawns at the other king."],
      ["Pawn ending", "Locked pawns and two kings: few moves, a small tree, and nothing for the evaluation but material and squares."],
      ["Back-rank mate", "1.Rd8# mates at once: a check that mate scoring works (&ldquo;score mate 1&rdquo;)."],
      ["Central tension", "Pawns facing on d4, e4, d5 and e5, and Black to move, so the bench also searches for Black."],
      ["Bratko&ndash;Kopec 1", "1&hellip;Qd1+! 2.Kxd1 Bg4+ 3.Kc1 (or Ke1) Rd1#. Pedagog finds it at depth 6 but not at the bench&rsquo;s depth 5: the mate is only seen when the side to move at depth 0 is asked for its moves, one ply past Rd1."],
    ];
    const cells = fens.map((fen, i) => {
      const [name, text] = about[i] || [`Position ${i + 1}`, ""];
      const side = fen.split(" ")[1] === "w" ? "White" : "Black";
      return `<div class="pos">${board(fen)}
<p class="name">${fig(`bench/${"abcdefghijklmnopqrstuvwxyz"[i]}`)} <b>${i + 1}. ${name}</b></p>
<p class="facts">${side} to move &middot; ${moveCounts[i]} legal moves &middot; ${thousands(benchNodes[i] ?? 0)} nodes</p>
<p>${text}</p></div>`;
    });
    const sixes = Array.from({ length: Math.ceil(cells.length / 6) }, (_, g) =>
      `<div class="six">${cells.slice(6 * g, 6 * g + 6).join("\n")}</div>`);
    return {
      anchor: "const BENCH_FENS",
      html: `<h2>The bench positions <span class="at">lines ${benchStart}&ndash;${benchStart + 13}</span></h2>
<p class="lead"><code>bun engine.ts bench</code> searches each position to depth ${engineConst(lines, "BENCH_DEPTH")}
at full strength. The node counts are this build&rsquo;s, the signature OpenBench compares.</p>
<div class="positions">${sixes.join("\n")}</div>`,
    };
  }

  // ---- Beyond UCI: the d, perft and bench commands and their output.
  function sampleOutput() {
    const anchorLine = lineOf("function perft(");
    const split = sample.findIndex((l) => l.startsWith("eval ")) + 1;
    const dOut = sample.slice(0, split), perftOut = sample.slice(split);
    const perftTotal = perftOut.pop();
    const block = (text) => `<pre class="out">${escape(text)}</pre>`;
    return {
      anchor: "function infoLine(",
      html: `<h2>Beyond UCI: <code>d</code>, <code>perft</code> and <code>bench</code> <span class="at">lines ${anchorLine}&ndash;${lineOf("/* ---- Start-up and I/O") - 1}</span></h2>
<h3>d</h3>
<div class="dpair"><div>${board(fens[1])}<p class="figcap">${fig()} Kiwipete, the position <code>d</code> prints</p></div><div>${input(`position fen ${fens[1]}\nd`)}${block(dOut.join("\n"))}</div></div>
<p>The board with White in capitals, the FEN written back by <code>toFen()</code>, the Zobrist key, and
<code>evaluate()</code> from the side to move&rsquo;s point of view.</p>
<h3>perft</h3>
${input("position startpos\nperft 3")}
<pre class="out cols">${escape(perftOut.join("\n"))}</pre>
${block(perftTotal)}
<p><code>perftDivide()</code> prints the leaves below each root move. 8,902 is the published count for the start
position at depth 3; when a count is wrong, comparing the divide with another engine&rsquo;s finds the bad move.</p>
<h3>bench</h3>
${input("bun engine.ts bench")}
<pre class="out small">${escape(benchOut.join("\n"))}</pre>
<p>OpenBench reads the last line. A change that should not alter the search (a rename, a faster move generator)
must leave the node count alone; the speed is this machine&rsquo;s on the day.</p>`,
    };
  }

  // ---- An annotated UCI session: what the protocol pins down, quoted from the spec beside a real run.
  function uciSession() {
    const GAME = "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6";
    const MATE_FEN = "k7/2P5/1K6/8/8/8/8/8 w - - 0 1";
    const spec = (text) => `<q class="spec">${text}</q>`;
    const steps = [
      { send: ["uci"], until: "uciok",
        note: `The engine names itself and lists its options, then ends with <code>uciok</code>
${spec("After that the engine should send uciok to acknowledge the uci mode.")}
<code>Hash</code> is offered because the spec asks it of every engine; <code>Threads</code> is a
convention that match runners such as OpenBench expect. Both are accepted and do nothing
(<code>identify()</code>, line ${lineOf("function identify(")}).` },
      { send: ["isready"], until: "readyok",
        note: `${spec("This command must always be answered with readyok and can be sent also when the engine is calculating")}
So the I/O layer answers it while a search runs (line ${lineOf('cmd === "isready" && searching')}).` },
      { send: ["ucinewgame", `position startpos moves ${GAME}`],
        note: `No reply. ${spec("if the game was played from the start position the string startpos will be sent")}
<code>startpos</code> is always the standard position, even with Chess960 on, hence
<code>STANDARD_START_FEN</code>. The GUI resends the whole game each move.` },
      { send: ["go infinite"], late: "stop", until: "bestmove",
        note: `${spec("search until the stop command. Do not exit the search without being told so in this mode!")}
One <code>info</code> line per depth, ${spec("the score from the engine&rsquo;s point of view in centipawns.")}
That is the side to move. The I/O layer sees <code>stop</code> mid-search (line ${lineOf('cmd === "stop"')})
and the search returns the best move so far:
${spec("for every go command a bestmove command is needed!")}` },
      { send: [`position fen ${MATE_FEN}`, "go depth 3"], until: "bestmove",
        note: `${spec("Examples: e2e4, e7e5, e1g1 (white short castling), e7e8q (for promotion)")}
${spec("mate in y moves, not plies. If the engine is getting mated use negative values for y.")}
(<code>infoLine()</code>, line ${lineOf("function infoLine(")}.)` },
      { send: [`position fen ${MATE_FEN} moves c7c8q`, "go depth 3"], until: "bestmove",
        note: `Black is mated and has no move, but a <code>go</code> still needs an answer.
${spec("A nullmove from the Engine to the GUI should be sent as 0000.")}` },
      { send: ["setoption name uci_chess960 value true"],
        note: `No reply. ${spec("The name and value of the option in id should not be case sensitive and can inlude spaces.")}
Unknown options are ignored, as are unknown commands:
${spec("if the engine or the GUI receives an unknown command or token it should just ignore it")}` },
      { send: [`position startpos moves ${GAME} e1h1`, "go depth 3"], until: "bestmove",
        note: `Now White castles, written e1h1. In Chess960 the king may castle onto a square it could
also just step to, so e1g1 would be ambiguous:
${spec("This is why castling moves are sent in the form king &ldquo;takes&rdquo; his own rook.")}
Both ways in (<code>parseMove()</code>, line ${lineOf("function parseMove(")}) and out
(<code>moveToUci()</code>, line ${lineOf("function moveToUci(")}).` },
    ];
    const out = engine(steps.flatMap((s) => [...s.send, ...(s.late ? [s.late] : [])]).join("\n") + "\n");
    const rows = steps.reduce(({ rest, html }, { send, late, until, note }) => {
      const end = until ? rest.findIndex((l) => l.startsWith(until)) + 1 : 0;
      if (until && end === 0) throw new Error(`UCI session: no ${until} after ${send.join(" / ")}`);
      const reply = rest.slice(0, end);
      const gui = (l) => `<span class="gui">&gt; ${escape(l)}</span>`;
      // How deep "go infinite" gets before "stop" arrives depends on the machine, so show the first few depths.
      const infos = reply.slice(0, -1).map(escape);
      const early = infos.length > 3 ? [...infos.slice(0, 3), "&hellip;"] : infos;
      const shown = late ? [...early, gui(late), escape(reply[reply.length - 1])] : reply.map(escape);
      const text = [...send.map(gui), ...shown].join("\n");
      return { rest: rest.slice(end), html: [...html, `<tr><td class="t"><pre>${text}</pre></td><td class="n">${note}</td></tr>`] };
    }, { rest: out, html: [] }).html;
    return {
      anchor: "function infoLine(",
      html: `<h2>A UCI session <span class="at">lines ${lineOf("The Universal Chess Interface") - 1}&ndash;${lineOf("function infoLine(") + 8}</span></h2>
<p>${fig("uci")} A GUI (<b>&gt;</b>) talking to engine.ts. The protocol leaves the engine little choice in
how it answers; on the right, the spec&rsquo;s own words for each rule.</p>
<table class="session">${rows.join("")}</table>
<p class="small"><code>bench</code>, <code>perft</code>, <code>d</code> and <code>eval</code> are not in the spec; they follow
Stockfish, and OpenBench reads the last line of <code>bench</code>.</p>
<p class="ref">Quotes, typos kept, from R. Huber and S. Meyer-Kahlen, <i>Description of the universal chess interface (UCI)</i>,
April 2006 <span class="url">backscattering.de/chess/uci</span></p>`,
    };
  }

  // ---- Same blunders every time: how seesMove() decides, one blind spot in a real level-3 game, and how the
  // seed forks the games. The engine runs in a VM with its clock stopped at 0, so no search is cut short.
  function determinism() {
    const host = () => {
      const output = [];
      const context = createContext({ performance: { now: () => 0 }, console: { log: (line) => output.push(line) } });
      runInContext(engineJs(enginePath), context, { filename: enginePath });
      return { output, read: (expr) => runInContext(expr, context), uci: (line) => context.Engine.uci(line) };
    };
    const e = host();
    const c = e.read("({ parseFen, legalMoves, makeLegalMove, moveToUci, overlookedRootMoves, skillFor, seesMove, mix32, GOLDEN, toFen, STANDARD_START_FEN, LEVEL_SETTINGS })");
    const uci = (m) => c.moveToUci(m, false);
    const play = (moves) => moves.reduce((p, u) => {
      const move = c.legalMoves(p).find((m) => uci(m) === u);
      if (move === undefined) throw new Error(`determinism note: ${u} is not legal`);
      return c.makeLegalMove(p, move);
    }, c.parseFen(c.STANDARD_START_FEN));
    const unseenIn = (p, level) => c.overlookedRootMoves(p, c.skillFor(level, 0), c.legalMoves(p)).map(uci);
    const LEVEL = 3, skill = c.skillFor(LEVEL, 0);
    const game = (seed, plies) => {
      const g = host();
      g.uci(`setoption name Skill_Level value ${LEVEL}`);
      g.uci(`setoption name Skill_Seed value ${seed}`);
      const moves = [];
      for (let i = 0; i < plies; i++) {
        g.output.length = 0;
        g.uci(`position startpos${moves.length ? ` moves ${moves.join(" ")}` : ""}`);
        g.uci("go depth 20");
        moves.push(g.output.find((l) => l.startsWith("bestmove ")).split(" ")[1]);
      }
      return moves;
    };

    // The blind spot: seed 0's game, Black to move after 9.Nd6, which a free capture answers.
    const games = [0, 0, 1, 2].map((seed) => ({ seed, moves: game(seed, 18) }));
    const BLIND_PLY = 17, BLUNDER = "e7d6";
    const before = games[0].moves.slice(0, BLIND_PLY);
    const blindPos = play(before);
    const unseen = unseenIn(blindPos, LEVEL);
    const played = games[0].moves[BLIND_PLY];
    if (!unseen.includes(BLUNDER)) throw new Error(`determinism note expects level ${LEVEL} to overlook ${BLUNDER}; got ${unseen.join(" ")}`);
    const legalCount = c.legalMoves(blindPos).length;
    // Moves are found and tested as UCI, and printed in algebraic notation.
    const sansOf = (moves) => {
      const chess = new Chess();
      return moves.map((u) => chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    };
    const sanAfter = (moves, u) => sansOf([...moves, u]).at(-1);
    const S = (u) => sanAfter(before, u);
    const numbered = (moves, from = 0) => moves.map((m, i) => (i + from) % 2 ? m : `${(i + from) / 2 + 1}.&nbsp;${m}`).join(" ");

    // The same position by two move orders: one key, so one set of blind spots.
    const orders = ["e2e4 e7e5 g1f3 b8c6", "g1f3 e7e5 e2e4 b8c6"].map((o) => o.split(" "));
    const [ta, tb] = orders.map((o) => play(o));
    const [ua, ub] = [unseenIn(ta, LEVEL), unseenIn(tb, LEVEL)];
    if (ta.key !== tb.key || ua.join() !== ub.join()) throw new Error("determinism note: the transposition should share its blind spots");

    // The seed fork: each game beside seed 0's, the moves after the first difference in bold.
    if (games[1].moves.join() !== games[0].moves.join()) throw new Error("determinism note: seed 0 played two different games");
    const forkRows = games.map(({ seed, moves }, k) => {
      const split = k < 2 ? moves.length : moves.findIndex((m, i) => m !== games[0].moves[i]);
      const text = sansOf(moves).map((m, i) => {
        const s = i % 2 ? m : `${i / 2 + 1}.${m}`;
        return i >= split ? `<b>${s}</b>` : s;
      }).join(" ");
      return `<tr><th>seed ${seed}${k === 1 ? ", again" : ""}</th><td>${text}</td></tr>`;
    });

    const pct = (x) => `${Math.round(100 * x)}%`;
    const v = skill.vision / 1024, cv = skill.checkVision / 1024;

    // The two looks at the overlooked capture and at the move played instead, from their real hashes.
    const moveIn = (p, u) => c.legalMoves(p).find((m) => uci(m) === u);
    const hashOf = (p, u) => {
      const m = moveIn(p, u);
      return c.mix32(c.makeLegalMove(p, m).key ^ Math.imul(m, c.GOLDEN) ^ skill.seedKey);
    };
    const looks = (h) => [(h >>> 20) & 1023, (h >>> 8) & 1023];
    const [blunderHash, playedHash] = [hashOf(blindPos, BLUNDER), hashOf(blindPos, played)];
    const [b1, b2] = looks(blunderHash), [p1] = looks(playedHash);
    if (b1 < skill.vision || b2 < skill.vision || p1 >= skill.vision) throw new Error("determinism note: unexpected looks");
    const lookStrip = bitTable(32, [[29, 20, "first look", 0], [17, 8, "second look", 1]], [
      [S(BLUNDER), blunderHash, `${b1} and ${b2}: both &#8805; ${skill.vision}, unseen`],
      [S(played), playedHash, `${p1} &lt; ${skill.vision}, seen (quiet: one look)`],
    ]);

    // Holes in the tree: the same test runs at every ply, for both sides. Moves are real; flags are computed.
    const TREE = [["e7d6"], ["b7b6"], ["b7b5"], ["f6e4", ["d6e4", "f3f7", "d6b5"]], ["b8a6", ["d6c8", "f3e3"]], ["d8a5", ["a1a5"]]];
    const seesIn = (p, u) => c.seesMove(c.makeLegalMove(p, moveIn(p, u)), skill, moveIn(p, u));
    const tree = TREE.map(([u, replies = []]) => {
      const p = c.makeLegalMove(blindPos, moveIn(blindPos, u));
      return { u, seen: !unseen.includes(u), kids: replies.map((r) => ({ u: r, seen: seesIn(p, r) })),
        hidden: c.legalMoves(p).filter((m) => !c.seesMove(c.makeLegalMove(p, m), skill, m)).length, total: c.legalMoves(p).length };
    });
    const flags = tree.map((n) => `${n.seen ? "" : "*"}${n.kids.map((k) => k.seen ? "" : "*").join("")}`).join("|");
    if (flags !== "*|*|*|**|*|") throw new Error(`determinism note: tree flags changed: ${flags}`);
    const T = { W: 510, y: [22, 92, 162], root: 300, ply1: [145, 192, 239, 300, 395, 470], ply2: [[], [], [], [255, 300, 345], [385, 425], [475]] };
    const tEdge = (x1, y1, x2, y2, text, cls, at = 0.5) => {
      const raw = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
      const angle = raw > 90 ? raw - 180 : raw < -90 ? raw + 180 : raw;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>` +
        `<text transform="translate(${(x1 + at * (x2 - x1)).toFixed(1)} ${(y1 + at * (y2 - y1)).toFixed(1)}) rotate(${angle.toFixed(1)})" ` +
        `y="-2.6" text-anchor="middle" class="edge-move ${cls === "past" ? "faint" : cls}">${text}</text>`;
    };
    const tNode = (x, y, seen, cls = "") => `<circle cx="${x}" cy="${y}" r="5.5" class="${seen ? cls : "past"}"/>` +
      (seen ? "" : `<text x="${x}" y="${y + 16}" text-anchor="middle" class="faint small-label">unseen</text>`);
    const treeParts = tree.flatMap((n, i) => {
      const x = T.ply1[i], cls = n.u === played ? "pv" : "";
      return [
        tEdge(T.root, T.y[0], x, T.y[1], S(n.u), n.seen ? cls : "past", 0.66),
        ...n.kids.map((k, j) => tEdge(x, T.y[1], T.ply2[i][j], T.y[2], sanAfter([...before, n.u], k.u), k.seen ? "" : "past")),
        ...n.kids.map((k, j) => tNode(T.ply2[i][j], T.y[2], k.seen)),
        tNode(x, T.y[1], n.seen, cls),
      ];
    });
    const nxe4 = tree.find((n) => n.u === "f6e4");
    const holes = `<svg class="tree" viewBox="0 0 ${T.W} 200" width="${T.W}pt" height="200pt">
<text x="4" y="${T.y[0] + 4}">ply 0</text><text x="40" y="${T.y[0] + 4}" class="row-label">Black to move</text>
<text x="4" y="${T.y[1] + 4}">ply 1</text><text x="40" y="${T.y[1] + 4}" class="row-label">Black&#8217;s moves</text>
<text x="4" y="${T.y[2] + 4}">ply 2</text><text x="40" y="${T.y[2] + 4}" class="row-label">White&#8217;s replies</text>
${treeParts.join("")}<circle cx="${T.root}" cy="${T.y[0]}" r="7"/>
<text x="${T.root + 12}" y="${T.y[0] + 4}" class="small-label">${unseen.length} of ${legalCount} moves unseen</text>
<text x="${T.ply1[3]}" y="${T.y[2] + 30}" text-anchor="middle" class="small-label">${nxe4.hidden} of ${nxe4.total} replies unseen</text>
</svg>`;

    return {
      anchor: "function overlookedRootMoves(",
      html: `<h2>Same blunders every time <span class="at">lines ${lineOf("function seesMove(")}&ndash;${lineOf("function mateOrRandomMove(") + 3}</span></h2>
<p>Nothing in a skill level is random. Whether a player notices a move is a hash of the key of the position the
move leads to, the move, and the seed; the search is single-threaded with a fixed move order. So a level plays
the same move in the same position every time.</p>
<p>A look is a number from 0 to 1023 spread evenly by the hash, so a test <code>look &lt; vision</code> passes with
chance vision/1024. At level ${LEVEL} (vision ${skill.vision}, check vision ${skill.checkVision}) a quiet move is noticed
${pct(v)} of the time, a capture, with two looks, <span class="nobr">1 &#8722; (1 &#8722; ${skill.vision}/1024)<sup>2</sup></span> = ${pct(1 - (1 - v) ** 2)},
and a check ${pct(cv)}.</p>
<div class="dpair beside" style="--in-lines: 0"><div>${board(c.toFen(blindPos, false), false, "", [BLUNDER])}${figcap("blind", `Level ${LEVEL}, seed 0, Black to move: the capture it overlooks, dashed`)}</div>
<div class="blindtext"><p>From seed 0&rsquo;s game below, after ${numbered(sansOf(before).slice(-3), BLIND_PLY - 3)}.
White&rsquo;s knight on d6 is free: ${S(BLUNDER)} takes it. Both looks at that capture came out at or above
${skill.vision}, so Black never tries it, at any depth, and plays ${S(played)}. It overlooks ${unseen.length} of its
${legalCount} moves here, the others ${unseen.filter((m) => m !== BLUNDER).map(S).join(" and ")}. Replay the game and it
misses the knight again.</p></div></div>
<p>${fig("looks")} The hashes behind ${ref("blind")}: <code>mix32(after.key ^ imul(move, GOLDEN) ^ seedKey)</code>
for the capture Black overlooks and the move it plays. Bits 29&ndash;20 are the first look, 17&ndash;8 the second
(as in ${ref("twolooks")}).</p>
${lookStrip}
<p>${fig("holes")} The test runs at every node, for both sides, so the tree has holes at each ply. In
the same position, Black&rsquo;s search drops ${unseen.map(S).join(" and ")} at the root, and
below ${S(nxe4.u)} imagines a White who never plays ${nxe4.kids.filter((k) => !k.seen).map((k) => sanAfter([...before, nxe4.u], k.u)).join(" or ")}.
A move can look safe because the reply that refutes it is not seen: no subtree hangs from a dashed edge. Bold:
the move played.</p>
${holes}
<p>The key is of the position, not of the moves that reached it. After ${numbered(sansOf(orders[0]))} and after
${numbered(sansOf(orders[1]))} the key is the same, <code>${hex32(ta.key)}</code>, and level ${LEVEL} overlooks the same ${ua.length}
moves in both: ${ua.map((m) => sanAfter(orders[0], m)).join(", ")}. A blind spot belongs to a position, as a person&rsquo;s
does.</p>
<p>${fig("fork")} Level ${LEVEL} against itself from the start, by seed. Seed 0 twice plays one game; another seed is
another opponent, from its first different blind spot (bold) on.</p>
<table class="fork">${forkRows.join("")}</table>
<p>Uses: a player can learn an opponent&rsquo;s habits; a match or a reported blunder can be replayed from its FEN,
level and seed; the bench prints the same node count on every machine. Only the clock can break it: a search
stopped by time before the level&rsquo;s depth (${Math.max(...c.LEVEL_SETTINGS.map((s) => s.depth))} plies at most) may choose
differently. A fixed <code>go depth</code> or <code>go nodes</code> is always repeatable.</p>`,
    };
  }

  // ---- Where a level's "measured" rating comes from: the cutechess match, cached in extra/tools/rating-cache.json
  // (written by rating-cache.js) so the book plays no games. One cached game is replayed here, both engines, so a
  // changed engine fails the build instead of printing a stale result.
  function levelRating() {
    const cache = JSON.parse(readFileSync(resolve(root, "extra", "tools", "rating-cache.json"), "utf8"));
    const LEVEL = cache.level;
    const classicPath = resolve(root, "extra", "variants", "engine-classic", "engine-classic.ts");
    const replay = (run) => {
      const { fen, white, moves } = run.sample;
      const firstWhite = fen.split(" ")[1] === "w";
      const players = Object.fromEntries([["L", enginePath], ["prev", classicPath]].map(([name, path]) => {
        const output = [];
        const context = createContext({ performance: { now: () => 0 }, console: { log: (line) => output.push(line) } });
        runInContext(engineJs(path), context, { filename: path });
        context.Engine.uci(`setoption name Skill_Level value ${LEVEL}`);
        return [name, (before) => {
          output.length = 0;
          context.Engine.uci(`position fen ${fen}${before.length ? ` moves ${before.join(" ")}` : ""}`);
          context.Engine.uci("go depth 20");
          return output.find((l) => l.startsWith("bestmove ")).split(" ")[1];
        }];
      }));
      moves.forEach((move, i) => {
        const whiteMoves = (i % 2 === 0) === firstWhite;
        const name = whiteMoves === (white === `L${LEVEL}`) ? "L" : "prev";
        const chosen = players[name](moves.slice(0, i));
        if (chosen !== move) throw new Error(`rating-cache.json is stale (seed ${run.seed}, ply ${i + 1}: ` +
          `${name === "L" ? "engine.ts" : "engine-classic.ts"} plays ${chosen}, cached ${move}); replay the matches, then ` +
          "bun extra/tools/rating-cache.js (see its header)");
      });
    };
    cache.runs.forEach(replay);

    const rate = ({ wins, losses, draws }) => {
      const n = wins + losses + draws;
      const s = Math.min(Math.max((wins + draws / 2) / n, 0.5 / n), 1 - 0.5 / n);
      const diff = -400 * Math.log10(1 / s - 1);
      const margin = 1.96 * (400 / Math.LN10) * Math.sqrt(s * (1 - s) / n) / (s * (1 - s));
      return { n, s, diff, margin };
    };
    const sum = (key) => cache.runs.reduce((t, r) => t + r[key], 0);
    const pooled = { wins: sum("wins"), losses: sum("losses"), draws: sum("draws") };
    const opp = cache.opponentRating;
    const target = Math.round(945 + (LEVEL - 2) * 101.25);
    const row = lines.find((l) => new RegExp(`//\\s+${LEVEL}\\s+\\d+\\s+\\d+\\s*$`).test(l)).trim().split(/\s+/);
    if (Number(row[row.length - 2]) !== target) throw new Error(`level ${LEVEL} target is not ${target}`);
    const printed = Number(row[row.length - 1]);
    const signed = (x) => `${x < 0 ? "&#8722;" : "+"}${Math.abs(Math.round(x))}`;
    const line = (label, r) => {
      const { n, s, diff, margin } = rate(r);
      return `<li>${label}: <span class="nobr">${r.wins}-${r.losses}-${r.draws}</span> of ${n}, score ${(100 * s).toFixed(1)}%,
<span class="nobr">${signed(diff)} &plusmn; ${Math.round(margin)} &rarr; <b>${Math.round(opp + diff)}</b></span></li>`;
    };
    // The command as a shell would take it, wrapped at about 52 columns, one option group per line.
    const wrap = ([command, ...args]) => args.reduce((acc, arg) => {
      const last = acc[acc.length - 1];
      return arg.startsWith("-") || `${last} ${arg}`.length > 52 ? [...acc, `  ${arg}`] : [...acc.slice(0, -1), `${last} ${arg}`];
    }, [command]).join(" \\\n");
    const [first] = cache.runs;
    const now = rate(pooled), then = cache.earlier && rate(cache.earlier);
    return {
      anchor: "const LEVEL_SETTINGS",
      html: `<h2>Measuring a level <span class="at">lines ${lineOf("/* Each level's depth")}&ndash;${lineOf("const LEVEL_SETTINGS") + 11}</span></h2>
<p>The targets are evenly spaced, from level 2 at 945 to level 10 at Maia-1900&rsquo;s 1755:
<span class="nobr">945 + (n &#8722; 2) &times; 101.25</span>, so ${target} for level ${LEVEL}. A level is measured by playing
a rated opponent, here ${cache.opponent} (rated ${opp}), and turning the score into a rating difference.</p>
<p>${fig("match")} Level ${LEVEL}&rsquo;s match: ${cache.runs.length} runs of ${rate(first).n} games, each opening played with
both colours. <code>match.js</code> (left) writes a PGN and a JSON holding the cutechess command it ran (right, seed
${first.seed}). <code>tc=inf</code> sends <code>go infinite</code>, and a level stops at its own depth, so the games
are the same on every run and machine.</p>
<div class="dpair cmds"><pre class="out">${cache.runs.map((r) => escape(wrap(["bun", ...r.match]))).join("\n\n")}</pre>
<pre class="out">${escape(wrap(first.cutechess))}</pre></div>
<p>${fig("rating")} Wins-losses-draws for level ${LEVEL}, and its rating,
<span class="nobr">${opp} &#8722; 400 log<sub>10</sub>(1/score &#8722; 1)</span>, &plusmn; a 95% margin:</p>
<ul class="rating">${cache.runs.map((r) => line(`seed ${r.seed}`, r)).join("\n")}
${line("both", pooled)}
${then ? line(`before ZOBRIST_SEED was ${cache.earlier.zobristSeed}`, cache.earlier) : ""}</ul>
<p>The table says ${printed}${then && Math.round(opp + rate(cache.earlier).diff) === printed
    ? `, measured before the seed change; the same settings now measure ${Math.round(opp + now.diff)}.
The seed decides which moves a level overlooks, so a new seed is a new player of about the same strength`
    : ""}. The book plays no games: the results are cached (<code>rating-cache.json</code>, beside
<code>match.js</code>), and the build replays one game from each run and stops if either engine no longer plays it.</p>`,
    };
  }

  // ---- How the hashing constants were picked.
  function constants() {
    const anchorLine = lineOf("/* Hashing constants");
    const link = (href, text) => `<a href="${href}">${text}</a> <span class="url">${href.replace(/^https:\/\//, "")}</span>`;
    return {
      anchor: "const GOLDEN",
      html: `<h2>The hashing constants <span class="at">lines ${anchorLine}&ndash;${lineOf("const ZOBRIST_SEED")}</span></h2>
<p>Two of the four numbers do work and were chosen with care; the other two are seeds. Changing any of them
changes which moves each skill level overlooks, and so its measured rating, and can change the bench node
counts.</p>
<h3>GOLDEN = 0x9E3779B9 = 2,654,435,769</h3>
<p>2<sup>32</sup> divided by the golden ratio &phi; &asymp; 1.618, rounded down. Multiplying by it scatters numbers
that differ in only a few low bits, such as two moves, across all 32 bits: Knuth&rsquo;s multiplicative or
&ldquo;Fibonacci&rdquo; hashing (<i>The Art of Computer Programming</i>, vol. 3, &sect;6.4). <code>seesMove()</code> uses it as
<code>Math.imul(move, GOLDEN)</code>. The same number is the round constant of the TEA cipher.</p>
<p class="ref">${link("https://en.wikipedia.org/wiki/Hash_function#Fibonacci_hashing", "Wikipedia: Fibonacci hashing")}</p>
<h3>MIX_MULTIPLIER = 0x45d9f3b, in mix32()</h3>
<pre class="out">x = imul(x ^ (x &gt;&gt;&gt; 16), 0x45d9f3b)
x = imul(x ^ (x &gt;&gt;&gt; 16), 0x45d9f3b)
x = x ^ (x &gt;&gt;&gt; 16)</pre>
<p>Thomas Mueller&rsquo;s 32-bit integer hash. He found the multiplier with a program that tests
<em>avalanche</em>: flipping any one input bit should flip each output bit with probability one half.
MurmurHash3&rsquo;s finaliser <code>fmix32</code> has the same shift-multiply shape with other constants.</p>
<p class="ref">${link("https://stackoverflow.com/a/12996028", "Stack Overflow: &ldquo;What integer hash function are good that accepts an integer hash key?&rdquo;")}</p>
<h3>BUILT_IN_SEED = 0x9E3779B9</h3>
<p>Skill_Seed 0 means &ldquo;the built-in opponent&rdquo;. <code>mix32(0)</code> is 0, which would add nothing to the hash,
so 0 is replaced by a nonzero stand-in; GOLDEN was at hand.</p>
<h3>ZOBRIST_SEED = 0x92D68CA2 = 2,463,534,242, and xorshift32&rsquo;s 13, 17, 5</h3>
<p>Both come from Marsaglia&rsquo;s paper: its 32-bit example generator starts at y = 2463534242 and shifts by 13, 17
and 5. The seed must be nonzero, since xorshift maps 0 to 0 forever. The shifts are one of the triples Marsaglia
lists that give a full period: every nonzero 32-bit state, 2<sup>32</sup> &#8722; 1 of them, before the sequence repeats.</p>
<p class="ref">${link("https://www.jstatsoft.org/article/view/v008i14", "Marsaglia, &ldquo;Xorshift RNGs&rdquo;, Journal of Statistical Software 8(14), 2003")}<br>
${link("https://en.wikipedia.org/wiki/Xorshift", "Wikipedia: Xorshift")}</p>`,
    };
  }

  // ---- The Zobrist numbers: what is drawn, in what order.
  // All 1,049 draws as a bitmap, one row of 32 bits per number (bit 31 at the left), in blocks of 64 per piece code,
  // then castling, en passant and side. Runs of 1 bits become one rect each, so the SVG stays small.
  function zobDraws() {
    const seed = Number(engineConst(lines, "ZOBRIST_SEED"));
    const draws = [];
    for (let i = 0, state = seed | 0; i < 1049; i++) {
      const a = state ^ (state << 13), b = a ^ (a >>> 17);
      state = (b ^ (b << 5)) | 0;
      draws.push(state);
    }
    if (draws[0] !== hashBits().next) throw new Error("Zobrist draws: first draw differs from xorshift32's step");
    return draws;
  }
  const PIECE_CHARS_PRINT = ".PNBRQK..pnbrqk";
  if (!lineOf(`const PIECE_CHARS = "${PIECE_CHARS_PRINT}"`)) throw new Error("PIECE_CHARS changed");
  const hex8 = (v) => (v >>> 0).toString(16).padStart(8, "0");
  const PIECE_NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

  function zobrist() {
    return {
      anchor: "function zobristKeys",
      html: `<h2>The Zobrist numbers <span class="at">lines ${lineOf("S5  ZOBRIST HASHING") - 1}&ndash;${lineOf("const { zobPiece")}</span></h2>
<p><code>zobristKeys()</code> draws 1,049 numbers from xorshift32 into one array and hands out four views of it.
Piece codes run 0&ndash;15 (type | colour &lt;&lt; 3), so the piece-square numbers form 16 bands of 64, one per code,
and a piece on a square uses <code>zobPiece[piece * 64 + index64(sq)]</code>. Four codes (0, 7, 8 and 15) are never pieces: their
numbers are drawn but never read, which keeps the index a plain multiplication.</p>
<p>They are drawn in this order:</p>
<ul class="draws">
<li><code>zobPiece</code>: draws 0&ndash;1023, the 16 bands of 64</li>
<li><code>zobCastle[rights]</code>: draws 1024&ndash;1039, one per set of castling rights (4 bits: 16 sets)</li>
<li><code>zobEp[file]</code>: draws 1040&ndash;1047, one per en passant file</li>
<li><code>zobSide</code>: draw 1048, XORed in when Black is to move</li>
</ul>`,
    };
  }

  // Section colours shared by the three Zobrist layout figures; each is also labelled, for black and white.
  const ZSEC = { piece: "#1f5fa8", castle: "#a0522d", ep: "#2e7d32", side: "#b22222" };

  // The 1,049 numbers as cells: 16 rows of 64 (piece code by index64), then the castling, en passant and side rows.
  // A cell's grey is the number's top byte.
  function zobristGrid(draws) {
    const L = 30, C = 4, TOP = 11, chars = PIECE_CHARS_PRINT;
    const shade = (v, faint) => {
      const g = v >>> 24, h = faint ? Math.round(215 + g * 40 / 255) : g;
      return `rgb(${h},${h},${h})`;
    };
    const cells = (x, y, values, faint) => values.map((v, i) =>
      `<rect x="${x + i * C}" y="${y}" width="${C}" height="${C}" fill="${shade(v, faint)}"/>`).join("");
    const parts = [];
    for (let r = 0; r < 8; r++) {
      parts.push(`<text x="${L + r * 32 + 16}" y="${TOP - 2}" text-anchor="middle">rank ${r + 1} (a${r + 1} to h${r + 1})</text>`);
      if (r) parts.push(`<line x1="${L + r * 32}" y1="${TOP - 1.5}" x2="${L + r * 32}" y2="${TOP + 64}" stroke="#fff" stroke-width="0.6"/>`);
    }
    for (let code = 0; code < 16; code++) {
      const used = (chars[code] ?? ".") !== ".", y = TOP + code * C;
      parts.push(`<text x="${L - 2}" y="${y + 3.1}" text-anchor="end">${code} ${used ? chars[code] : "unused"}</text>`);
      parts.push(cells(L, y, draws.slice(code * 64, code * 64 + 64), !used));
    }
    const frame = (x, y, w, h, colour, label, sub) =>
      `<rect x="${x - 0.6}" y="${y - 0.6}" width="${w + 1.2}" height="${h + 1.2}" fill="none" stroke="${colour}" stroke-width="1.2"/>` +
      `<text x="${x + w + 4}" y="${y + Math.min(h, 8) / 2 + 1.4}" fill="${colour}" font-weight="bold">${label}</text>` +
      (sub ? `<text x="${x + w + 4}" y="${y + Math.min(h, 8) / 2 + 6}">${sub}</text>` : "");
    parts.push(frame(L, TOP, 256, 64, ZSEC.piece, "zobPiece", "16 &times; 64 = 1,024"));
    parts.push(`<rect x="${L - 0.3}" y="${TOP + 2 * C - 0.3}" width="${256.6}" height="${C + 0.6}" fill="none" stroke="#000" stroke-width="0.6" stroke-dasharray="1.5 1"/>`);
    const y1 = TOP + 64 + 7, y2 = y1 + C + 6, y3 = y2 + C + 6;
    parts.push(`<text x="${L - 2}" y="${y1 + 3.1}" text-anchor="end">rights</text>`, cells(L, y1, draws.slice(1024, 1040)),
      frame(L, y1, 16 * C, C, ZSEC.castle, "zobCastle", "16, one per set of rights"));
    parts.push(`<text x="${L - 2}" y="${y2 + 3.1}" text-anchor="end">file</text>`, cells(L, y2, draws.slice(1040, 1048)),
      frame(L, y2, 8 * C, C, ZSEC.ep, "zobEp", "8, one per file"));
    parts.push(cells(L, y3, draws.slice(1048)), frame(L, y3, C, C, ZSEC.side, "zobSide", "1, Black to move"));
    const width = L + 256 + 44, height = y3 + C + 8;
    return `<div class="zobgrid"><svg viewBox="0 0 ${width} ${height}" width="100%" font-size="3.4" font-family="Cambria, serif">${parts.join("")}</svg></div>`;
  }

  // One piece code's 64 numbers on the board, beside a strip of all 1,049 draws with that band marked.
  function zobristKnight(draws) {
    const code = 2, S = 34, B = 12, files = "abcdefgh";
    const parts = [];
    for (let rank = 7; rank >= 0; rank--) {
      for (let file = 0; file < 8; file++) {
        const x = B + file * S, y = (7 - rank) * S, i = rank * 8 + file;
        parts.push(`<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="${(rank + file) % 2 ? "#fff" : "#e2e2e2"}"/>`);
        parts.push(`<text x="${x + 2}" y="${y + 6}" font-size="4.6" fill="#555">${files[file]}${rank + 1} &#183; ${code * 64 + i}</text>`);
        parts.push(`<text x="${x + S / 2}" y="${y + S / 2 + 4}" text-anchor="middle" font-size="6.3" font-family="Consolas, monospace">${hex8(draws[code * 64 + i])}</text>`);
      }
      parts.push(`<text x="${B / 2}" y="${(7 - rank) * S + S / 2 + 2}" text-anchor="middle" font-size="6">${rank + 1}</text>`);
    }
    for (let file = 0; file < 8; file++) parts.push(`<text x="${B + file * S + S / 2}" y="${8 * S + 8}" text-anchor="middle" font-size="6">${files[file]}</text>`);
    parts.push(`<rect x="${B}" y="0" width="${8 * S}" height="${8 * S}" fill="none" stroke="#000" stroke-width="0.8"/>`);
    // The strip: draws 0 at the top to 1048 at the bottom, scaled to the board's height.
    const X = B + 8 * S + 28, W = 14, k = (8 * S) / 1049, chars = PIECE_CHARS_PRINT;
    for (let c = 0; c < 16; c++) {
      const y = c * 64 * k, used = (chars[c] ?? ".") !== ".";
      parts.push(`<rect x="${X}" y="${y}" width="${W}" height="${64 * k}" fill="${c === code ? ZSEC.piece : used ? "#fff" : "#d0d0d0"}" stroke="${ZSEC.piece}" stroke-width="0.5"/>`);
      parts.push(`<text x="${X - 2}" y="${y + 64 * k / 2 + 1.8}" text-anchor="end" font-size="5">${used ? chars[c] : "&#183;"}</text>`);
    }
    const tail = (from, n, colour) => `<rect x="${X}" y="${from * k}" width="${W}" height="${n * k}" fill="${colour}"/>`;
    parts.push(tail(1024, 16, ZSEC.castle), tail(1040, 8, ZSEC.ep), tail(1048, 1, ZSEC.side));
    parts.push(`<text x="${X + W / 2}" y="${-3}" text-anchor="middle" font-size="5">draw 0</text>`);
    // The last 25 draws, magnified.
    const ZX = X + W + 22, ZW = 14, zk = 7, zy = 8 * S - 25 * zk;
    parts.push(`<path d="M${X + W} ${1024 * k} L${ZX} ${zy} M${X + W} ${8 * S} L${ZX} ${8 * S}" stroke="#888" stroke-width="0.4" fill="none"/>`);
    const zoom = (from, n, colour, label) =>
      `<rect x="${ZX}" y="${zy + (from - 1024) * zk}" width="${ZW}" height="${n * zk}" fill="${colour}" stroke="#fff" stroke-width="0.3"/>` +
      `<text x="${ZX + ZW + 3}" y="${zy + (from - 1024 + n / 2) * zk + 1.8}" font-size="5" fill="${colour}" font-weight="bold">${label}</text>`;
    parts.push(zoom(1024, 16, ZSEC.castle, "zobCastle"), zoom(1040, 8, ZSEC.ep, "zobEp"), zoom(1048, 1, ZSEC.side, "zobSide"));
    parts.push(`<text x="${ZX}" y="${zy - 4}" font-size="5">draws 1024 to 1048</text>`);
    parts.push(`<text x="${X + W + 3}" y="${2 * 64 * k + 64 * k / 2 + 1.8}" font-size="5" fill="${ZSEC.piece}" font-weight="bold">&#8592; N, shown left</text>`);
    const width = ZX + ZW + 34, height = 8 * S + 11;
    return `<div class="zobknight"><svg viewBox="0 -8 ${width} ${height + 8}" width="100%" font-family="Cambria, serif">${parts.join("")}</svg></div>`;
  }

  function zobristTable() {
    const draws = zobDraws();
    return {
      anchor: "function zobristKeys",
      html: `<h2>The Zobrist numbers, laid out <span class="at">line ${lineOf("const { zobPiece")}</span></h2>
<p>The same 1,049 numbers as a table: one row of 64 for each piece code, a column for each square in
<code>index64()</code> order, then the short castling, en passant and side rows. Each section is framed in its own colour;
the dashed row is the white knight, below on its board.</p>
${zobristGrid(draws)}
${figcap("zobgrid", "The four sections of <code>zobristKeys()</code>, one cell per number; the grey is its top byte. The unused codes are faded.")}
${zobristKnight(draws)}
${figcap("zobknight", "The white knight&rsquo;s 64 numbers, <code>zobPiece[2 * 64 + index64(sq)]</code>, each with its square and draw. Right: where its band sits among all 1,049 draws, and the last 25 magnified.")}`,
    };
  }

  // The key of the position after 1. e4, built the way parseFen() builds it, one XOR per row.
  function zobristSum() {
    const draws = zobDraws();
    const fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";
    const shown = engine(`position fen ${fen}\nd\n`).find((l) => l.startsWith("key "));
    const rows = [];
    fen.split(" ")[0].split("/").forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { file += Number(ch); continue; }
        const rank = 7 - r, code = PIECE_CHARS_PRINT.indexOf(ch), i = code * 64 + rank * 8 + file;
        const colour = ch === ch.toUpperCase() ? "white" : "black";
        rows.push(["piece", `${colour} ${PIECE_NAMES[ch.toLowerCase()]} ${"abcdefgh"[file]}${rank + 1}`,
          `zobPiece[${code} * 64 + ${rank * 8 + file}]`, draws[i]]);
        file++;
      }
    });
    rows.push(["side", "Black to move", "zobSide", draws[1048]]);
    rows.push(["castle", "rights KQkq = 15", "zobCastle[15]", draws[1024 + 15]]);
    rows.push(["ep", "en passant e3: file e", "zobEp[4]", draws[1040 + 4]]);
    const keys = rows.reduce((acc, row) => [...acc, (acc.at(-1) ?? 0) ^ row[3]], []);
    if (`key ${hex8(keys.at(-1))}` !== shown) throw new Error(`Zobrist sum: ${hex8(keys.at(-1))} but engine prints "${shown}"`);
    const names = { piece: "zobPiece: one per piece (32)", side: "zobSide", castle: "zobCastle", ep: "zobEp" };
    const body = rows.map(([sec, what, entry, v], n) => {
      const first = n === 0 || rows[n - 1][0] !== sec;
      const span = rows.filter((r) => r[0] === sec).length;
      return `<tr class="z${sec}">${first ? `<td class="sec" rowspan="${span}" style="border-left-color:${ZSEC[sec]};color:${ZSEC[sec]}">${names[sec]}</td>` : ""}` +
        `<td>${what}</td><td class="hex">${entry}</td><td class="hex">${hex8(v)}</td><td class="hex">${hex8(keys[n])}</td></tr>`;
    }).join("\n");
    return {
      anchor: "function zobristKeys",
      html: `<h2>One key, number by number <span class="at">line ${lineOf("const { zobPiece")}</span></h2>
<p>A key is the XOR of one number from each section that applies. After 1. e4 every section does: 32 pieces,
Black to move, all four castling rights and an en passant square, 35 numbers in all. <code>parseFen()</code> takes them
in this order; XOR does not care about order, so <code>makeMove()</code> can reach the same key by changing only what
moved.</p>
<div class="zsum"><div class="zsumboard">${board(fen).replace(/<!--POS:.*?-->/, "")}</div>
<table class="zkey"><caption>${fig("zobsum")} The key of <code>${fen}</code>, built a row at a time.<!--CAP:The key after 1. e4, built a row at a time--></caption>
<tr><th>section</th><th>what</th><th>entry</th><th>number</th><th>key so far</th></tr>
${body}</table></div>
<p>The last row is the key: <code>d</code> prints <code>${shown}</code> for this position.</p>`,
    };
  }

  function zobristUse() {
    return {
      anchor: "function zobristKeys",
      html: `<h2>Zobrist keys in use <span class="at">line ${lineOf("const { zobPiece")}</span></h2>
<h3>Keeping the key up to date</h3>
<p><code>parseFen()</code> builds a key from nothing: every piece&rsquo;s number, then the side, castling and en passant.
<code>makeMove()</code> keeps it up to date with XOR alone, as XOR is its own inverse:</p>
<pre class="out">key ^= zobSide                          the other side is to move
key ^= zobEp[old file]                  if there was an en passant square
lift(from), put(to)                     each XORs zobPiece[piece * 64 + index64(sq)]
lift(to) first                          if the move captures
key ^= zobEp[new file]                  if a pawn moved two squares
key ^= zobCastle[old] ^ zobCastle[new]  castling rights before and after</pre>
<p>Two different positions can share a key: among about 77,000 positions there are even odds that some two
share one of 2<sup>32</sup> keys (the birthday bound). Repetition detection (<code>isDraw()</code>) compares a key only
with earlier positions in the same line, so that rarely matters here.</p>
<p class="ref"><a href="https://chessprogramming.org/Zobrist_Hashing">Chess Programming Wiki: Zobrist Hashing</a>
<span class="url">chessprogramming.org/Zobrist_Hashing</span> &middot; A. L. Zobrist, &ldquo;A New Hashing Method with
Application for Game Playing&rdquo;, 1970.</p>`,
    };
  }

  // ---- The start position, and FEN field by field.
  function startPosition() {
    const anchorLine = lineOf("const STANDARD_START_FEN");
    const startFen = fens[0];
    const fields = startFen.split(" ");
    const about = [
      "piece placement, rank 8 first, files a&ndash;h; White in capitals; digits count empty squares",
      "side to move: w or b",
      "castling rights: K, Q for White, k, q for Black; - for none",
      "en passant target square, the square a pawn just skipped; - for none",
      "halfmove clock: plies since a capture or pawn move, for the fifty-move rule",
      "fullmove number: starts at 1, goes up after Black&rsquo;s move",
    ];
    return {
      anchor: "const STANDARD_START_FEN",
      html: `<h2>The start position <span class="at">line ${anchorLine}</span></h2>
<pre class="fen">${escape(startFen)}</pre>
<ol class="fields">${fields.map((f, i) => `<li><code>${escape(f)}</code> ${about[i]}</li>`).join("")}</ol>
<p><code>parseFen()</code> reads the fields in this order and <code>toFen()</code> writes them back. In Chess960 the
castling field may name the rook&rsquo;s file instead (Shredder-FEN, e.g. HAha), since a rook need not start in
the corner.</p>
<div class="dpair"><div>${board(startFen)}${figcap("start", "The start position")}</div><div>${input("position startpos\nd")}<pre class="out">${escape(startD.join("\n"))}</pre></div></div>
<p>Chess960 shuffles the back rank: bishops on opposite colours, the king between the rooks, Black mirroring
White. Start position 419 of the 960 puts the rooks on b and g. Given <code>KQkq</code>, the engine finds the
outermost rook on each side of the king and writes the rights back as files, <code>GBgb</code>.</p>
<div class="dpair" style="--in-lines: 3"><div>${board(fenOf(sp419D), false, "b1 g1")}${figcap("sp419", "Chess960 start position 419, rooks framed")}</div><div>${input(SP419_IN)}<pre class="out">${escape(sp419D.join("\n"))}</pre></div></div>`,
    };
  }

  function enPassant() {
    return {
      anchor: "const STANDARD_START_FEN",
      html: `<h2>En passant <span class="at">line ${lineOf("const STANDARD_START_FEN")}</span></h2>
<p>After 1.&nbsp;e4 c5 2.&nbsp;e5 d5, Black&rsquo;s pawn has just skipped d6, so the fourth field is <code>d6</code>:
for this one move White&rsquo;s e5 pawn may capture it as if it had stopped there.</p>
<div class="dpair"><div>${board(fenOf(epD), false, "d6")}${figcap("ep", "The en passant square, d6, framed")}</div><div>${input(`position startpos moves ${EP_MOVES}\nd`)}<pre class="out">${escape(epD.join("\n"))}</pre></div></div>
<p>The capture <code>e5d6</code> lands on d6 and removes the pawn on d5. The field goes back to <code>-</code>: the right
lasts one move, so it is gone whether White takes or not.</p>
<div class="dpair"><div>${board(fenOf(epTakenD))}${figcap("eptaken", "After e5xd6 en passant")}</div><div>${input(`position startpos moves ${EP_MOVES} e5d6\nd`)}<pre class="out">${escape(epTakenD.join("\n"))}</pre></div></div>`,
    };
  }

  function castling() {
    return {
      anchor: "const STANDARD_START_FEN",
      html: `<h2>Castling <span class="at">line ${lineOf("const STANDARD_START_FEN")}</span></h2>
<p>After 1.&nbsp;e4 e5 2.&nbsp;Nf3 Nc6 3.&nbsp;Bc4 Nf6, nothing stands between White&rsquo;s king and the h1 rook, and
neither has moved: the third field is still <code>KQkq</code>. UCI writes castling as the king&rsquo;s two-square
step, <code>e1g1</code>; inside, the engine stores it as king-takes-own-rook, <code>e1h1</code>.</p>
<div class="dpair"><div>${board(fenOf(castleD), false, "e1 h1")}${figcap("castle", "Before castling, king and rook framed")}</div><div>${input(`position startpos moves ${CASTLE_MOVES}\nd`)}<pre class="out">${escape(castleD.join("\n"))}</pre></div></div>
<p>The king lands on g1 and the rook on f1. White loses both rights, <code>K</code> and <code>Q</code>, and the field
becomes <code>kq</code>. Moving the king or a rook, or losing a rook on its square, takes rights away the same way
(${ref("rights")}).</p>
<div class="dpair"><div>${board(fenOf(castledD), false, "g1 f1")}${figcap("castled", "After e1g1, castling kingside")}</div><div>${input(`position startpos moves ${CASTLE_MOVES} e1g1\nd`)}<pre class="out">${escape(castledD.join("\n"))}</pre></div></div>`,
    };
  }

  // ---- The fifty-move rule, beside isDraw(): the same position with the halfmove clock at 0 and at 99.
  function fiftyMove() {
    const [fresh, late] = fiftyRuns;
    const pair = (run, mark, key, caption) =>
      `<div class="dpair" style="--in-lines: 3"><div>${board(run.fen, false, mark)}${figcap(key, caption)}</div><div>${input(`position fen ${run.fen}\nd\ngo depth 6`)}<pre class="out">${escape(run.out.join("\n"))}</pre></div></div>`;
    return {
      anchor: "function isDraw(",
      html: `<h2>The fifty-move rule <span class="at">line ${lineOf("function isDraw(")}</span></h2>
<p>The fifth FEN field, the halfmove clock, counts plies since the last capture or pawn move; <code>makeMove()</code>
adds one and resets it to 0 on either. At 100 plies (fifty moves each) <code>isDraw()</code> calls the game drawn.
With the clock at 0, White, a rook and a pawn up, brings the king over first.</p>
${pair(fresh, "e1", "fifty0", "Clock 0: the king steps up, e1f2")}
<p>The same position at 99: any rook or king move makes it 100, a draw. Only the pawn resets the clock, so the
search pushes it now, <code>e2e3</code>, and the score stays winning. (The engine counts moves from the position it
is given, so <code>d</code> prints move 1 rather than 120.)</p>
${pair(late, "e2", "fifty99", "Clock 99: only a pawn move keeps the win, e2e3")}`,
    };
  }

  // ---- Textbook beside ours: a published outline of an algorithm on the left, our lines on the right, row by
  // row. Our lines are read from engine.ts, so a page fails to build if the code drifts. A line ending "…" is a
  // prefix. Marks: = the same step, ≈ the same step done differently, + ours only, − theirs only.
  // The first engine.ts line at or after line `from` (wrapping round) that starts with `text`, trimmed. `text`'s
  // own leading spaces set the indentation shown. "}" is the brace that closes the declaration at line `from`.
  function ours(text, from) {
    const elided = text.endsWith("…");
    const prefix = (elided ? text.slice(0, -1) : text).trim();
    const indent = text.length - text.trimStart().length;
    if (prefix === "}") {
      const close = lines[from - 1].match(/^ */)[0] + "}";
      if (!lines.slice(from).some((l) => l === close)) throw new Error(`comparison: no closing brace after line ${from}`);
      return " ".repeat(indent) + "}";
    }
    const order = [...lines.keys()].map((k) => (k + from - 1) % lines.length);
    const at = order.find((k) => lines[k].trim().startsWith(prefix));
    if (at === undefined) throw new Error(`comparison: no engine.ts line starting "${prefix}"`);
    return " ".repeat(indent) + (elided ? `${prefix} …` : lines[at].trim());
  }
  function comparison({ title, anchor, at, theirsName, oursName, prose, rows, closing, parts, credit, after = "" }) {
    const marks = { "=": "=", "~": "&#8776;", "+": "+", "-": "&#8722;", " ": "" };
    let noteCount = 0;
    const notes = [];
    const table = (part) => {
      // A "break" entry in the rows starts the next row on a new page in the sideways book.
      const entries = [...part.rows, part.closing ?? [" ", [], ["}"]]];
      const rows = entries.filter((r) => r !== "break");
      const breakBefore = new Set(entries.flatMap((r, i) => r === "break" ? [entries.slice(0, i).filter((e) => e !== "break").length] : []));
      const body = rows.map(([mark, theirs, ourLines, note], i) => {
        const n = note ? (notes.push(note), ++noteCount) : 0;
        const left = theirs.map(escape).join("\n");
        const right = ourLines.map((t) => escape(ours(t, lineOf(part.at)))).join("\n");
        return `<tr class="m${mark === "+" ? "plus" : mark === "-" ? "minus" : mark === "=" ? "same" : "diff"}${breakBefore.has(i) ? " brk" : ""}">` +
          `<td class="mark">${marks[mark]}${n ? `<sup>${n}</sup>` : ""}</td>` +
          `<td class="theirs"><pre>${left}</pre></td><td class="ours"><pre>${right}</pre></td></tr>`;
      }).join("\n");
      // Lines as printed, counting a long textbook line as the several it wraps to.
      const height = rows.reduce((sum, [, theirs, ourLines]) =>
        sum + Math.max(theirs.reduce((n, t) => n + Math.ceil(Math.max(t.length, 1) / 45), 0), ourLines.length, 1), 0);
      // A short listing is kept on one page where the page is short (the sideways book).
      return `<!--LST:${part.oursName}|${part.theirsName}--><table class="cmp${height <= 16 ? " short" : ""}"><caption><span class="fig">Listing&nbsp;@@LST@@</span></caption>` +
        `<tr><th></th><th>${part.theirsName}</th><th>${part.oursName}</th></tr>\n${body}</table>`;
    };
    const tables = parts ?? [{ at, theirsName, oursName, rows, closing }];
    const where = tables.length > 1 ? `lines ${tables.map((p) => lineOf(p.at)).join(", ")}` : `line ${lineOf(tables[0].at)}`;
    return {
      anchor,
      html: `<h2>${title} <span class="at">${where}</span></h2>
${prose}
${tables.map(table).join("\n")}
<p class="cmp-key">= the same step &#160; &#8776; the same step, done differently &#160; + ours only &#160; &#8722; theirs
only.</p>
<ol class="cmp-notes">${notes.map((t) => `<li>${t}</li>`).join("")}</ol>
${after}<p class="credit">${credit}</p>`,
    };
  }

  const WIKI = (page) => `Left: pseudocode from Wikipedia, &ldquo;${page}&rdquo;, CC BY-SA 4.0.`;

  function searchCompare() {
    return comparison({
      title: "<code>search()</code> beside the textbook",
      anchor: "const overlookedAll",
      at: "  search(",
      theirsName: "Negamax with alpha&ndash;beta (Wikipedia)",
      oursName: "<code>Search.search()</code>",
      prose: `<p>Wikipedia&rsquo;s negamax with alpha&ndash;beta pruning is the shape most engines start from. Ours keeps
every step of it, adds what a real game needs (a clock, draws, mate, legality), and adds the skill&rsquo;s blind spots.</p>`,
      rows: [
        ["~", ["function negamax(node, depth, α, β, color) is"],
          ["search(", "  pos: Position, alpha: Score, beta: Score, draft: number, ply: number,", "): Line {"],
          "<code>draft</code> is Wikipedia&rsquo;s <code>depth</code>. No <code>color</code>: <code>evaluate()</code> already scores for the side to move. <code>ply</code> counts from the root, for mate scores and the skill. A <code>Line</code> is the score and the moves that lead to it."],
        ["+", [], ["if (this.countNodeAndCheckStop()) return STOPPED;"], "Node count, clock and stop request."],
        ["+", [], ["if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };"], "Repetition and the fifty-move rule."],
        ["~", ["if depth = 0 or node is a terminal node then", "    return color × the heuristic value of node"],
          ["const atLeaf = draft === 0 || ply >= MAX_PLY - 1;", "if (atLeaf) return { score: evaluate(pos), pv: NO_LINE };"],
          "Also a leaf at the ply cap. Terminal nodes (mate, stalemate) are found after the loop, when no move was legal."],
        ["~", ["childNodes := generateMoves(node)", "childNodes := orderMoves(childNodes)", "value := −∞"],
          ["let bestScore = -INF, pv = NO_LINE;", "let legalMoveCount = 0;"],
          "Generating and ordering happen in the <code>for</code> line below. Besides the value we keep the line and count legal moves."],
        "break",
        ["=", ["foreach child in childNodes do"], ["for (const move of orderMoves(pos, generateMoves(pos))) {"]],
        ["+", [], ["const next = makeMove(pos, move);", "if (next === null) continue;", "legalMoveCount++;"],
          "Moves are pseudo-legal; <code>makeMove()</code> returns null when the king would be left in check."],
        ["+", [], ["if (this.overlooks(next, move, ply)) continue;"], "The skill level: a move the player does not see is not searched."],
        ["~", ["value := max(value, −negamax(child, depth − 1, −β, −α, −color))"],
          ["const child = this.search(next, -beta, -Math.max(alpha, bestScore),", "  draft - 1, ply + 1);", "if (this.stopped) return STOPPED;",
            "const score = -child.score;", "if (score > bestScore) {", "  bestScore = score;"],
          "The same recursive call; <code>max</code> becomes an <code>if</code> so the line can follow the best move. A stopped search unwinds at once."],
        ["~", ["α := max(α, value)"], ["  if (score > alpha) {", "    pv = [move, ...child.pv];"],
          "α is not stored: it is always <code>max(alpha, bestScore)</code>, worked out where it is passed down (we never reassign a parameter). A move that beats alpha brings its line, the principal variation."],
        ["=", ["if α ≥ β then", "    break (* cut-off *)"], ["    if (score >= beta) break;"]],
        ["+", [], ["if (legalMoveCount === 0)", "  return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };"],
          "Checkmate or stalemate. <code>-MATE + ply</code> makes a nearer mate score higher for the winner."],
        ["+", [], ["const overlookedAll = bestScore === -INF;", "if (overlookedAll)", "  return { score: evaluate(pos), pv: NO_LINE };"],
          "The skill overlooked every legal move: judge the position as it stands."],
        ["=", ["return value"], ["return { score: bestScore, pv };"],
          null],
      ],
      credit: `${WIKI("Negamax")} Both are fail-soft: the score returned may lie outside alpha..beta.`,
    });
  }

  function perftCompare() {
    return comparison({
      title: "<code>perft()</code> beside the textbook",
      anchor: "function perftDivide(",
      at: "function perft(",
      theirsName: "Perft, pseudo-legal moves (Chess Programming Wiki)",
      oursName: "<code>perft()</code>",
      prose: `<p>The Chess Programming Wiki&rsquo;s perft for a pseudo-legal move generator is ours line for line, except that
we copy positions instead of making and unmaking moves on one board.</p>`,
      rows: [
        ["~", ["u64 Perft(int depth)", "{"], ["function perft(pos: Position, depth: number): number {"],
          "The position is an argument, not a global board: copy-make."],
        ["-", ["  MOVE move_list[256];", "  int n_moves, i;"], [], "Our move list is a new array from <code>generateMoves()</code>."],
        ["~", ["  u64 nodes = 0;"], [], "Ours is declared after the depth test, below."],
        ["=", ["  if (depth == 0)", "    return 1ULL;"], ["  if (depth === 0) return 1;"]],
        ["~", [], ["  let count = 0;"]],
        ["=", ["  n_moves = GenerateMoves(move_list);", "  for (i = 0; i < n_moves; i++) {"], ["  for (const move of generateMoves(pos)) {"]],
        ["~", ["    MakeMove(move_list[i]);"], ["    const next = makeMove(pos, move);"], "Returns a new position; <code>pos</code> is unchanged."],
        ["~", ["    if (!IsIncheck())", "      nodes += Perft(depth - 1);"], ["    if (next !== null) count += perft(next, depth - 1);"],
          "<code>makeMove()</code> does the in-check test itself and returns null for an illegal move."],
        ["-", ["    UndoMove(move_list[i]);"], [], "Nothing to undo: the old position was never changed."],
        ["=", ["  return nodes;"], ["  return count;"]],
      ],
      closing: ["=", ["}"], ["}"]],
      credit: "Left: C from &ldquo;Perft&rdquo;, Chess Programming Wiki (chessprogramming.org), Pseudo Legal Moves, CC BY-SA 3.0.",
    });
  }

  function zobristCompare() {
    return comparison({
      title: "Zobrist keys beside the textbook",
      anchor: "const { zobPiece, zobCastle, zobEp, zobSide }",
      prose: `<p>Wikipedia fills a table with random numbers, then hashes a board by XORing the numbers of what is on it.
Ours does the same, with a fixed seed and extra numbers for castling and en passant, and computes the key once, in
<code>parseFen()</code>; <code>makeMove()</code> updates it from there.</p>`,
      parts: [{
        at: "function zobristKeys",
        theirsName: "Filling the table (Wikipedia)",
        oursName: "<code>zobristKeys()</code>",
        rows: [
          ["~", ["function init_zobrist():", "    table := a 2-d array of size 64×12"],
            ["function zobristKeys(seed: number) {", "  const draws = new Int32Array(16 * 64 + 16 + 8 + 1);"],
            "One flat array: 16 piece codes &times; 64 squares (some codes unused), then 16 castling, 8 en passant files and the side."],
          ["~", ["    for i from 1 to 64:", "        for j from 1 to 12:", "            table[i][j] := random_bitstring()"],
            ["  for (let i = 0, state = seed; i < draws.length; i++) {", "    state = xorshift32(state);", "    draws[i] = state;"],
            "A seeded xorshift generator, so every machine draws the same keys."],
          ["~", ["    table.black_to_move = random_bitstring()"],
            ["  return {", "    zobPiece: draws.subarray(0, 1024),", "    zobCastle: draws.subarray(1024, 1040),", "    zobEp: draws.subarray(1040, 1048),", "    zobSide: draws[1048],"],
            "Wikipedia keys only pieces and the side; a position also differs by castling rights and en passant."],
        ],
      }, {
        at: "function parseFen(",
        theirsName: "Hashing a board (Wikipedia)",
        oursName: "<code>parseFen()</code>",
        rows: [
          ["~", ["function hash(board):", "    h := 0"], ["function parseFen(fen: string): Position {", "  let key = 0;"]],
          ["~", ["    if is_black_turn(board):", "        h := h XOR table.black_to_move"], [],
            "Ours XORs the side after the pieces, below."],
          ["=", ["    for i from 1 to 64:", "        if board[i] ≠ empty:", "            j := the piece at board[i]", "            h := h XOR table[i][j]"],
            ["  for (const ch of parts[0]) {", "      key ^= zobPiece[piece * 64 + index64(sq)];"]],
          ["=", [], ["  if (sideToMove === BLACK) key ^= zobSide;"]],
          ["+", [], ["  key ^= zobCastle[castlingRights];", "  if (epSquare !== NO_SQUARE) key ^= zobEp[fileOf(epSquare)];"]],
          ["~", ["    return h"], ["    epSquare, halfmoveClock: toInteger(parts[4], 0), key,"], "The key goes into the new position."],
        ],
      }],
      credit: `${WIKI("Zobrist hashing")} One line of it is shortened (the piece index).`,
    });
  }

  function mixCompare() {
    return comparison({
      title: "<code>mix32()</code> beside its source",
      anchor: "return (b ^ (b >>> 16)) >>> 0;",
      at: "function mix32(",
      theirsName: "Thomas Mueller&rsquo;s integer hash (C)",
      oursName: "<code>mix32()</code>",
      prose: `<p><code>mix32()</code> scrambles a position key, a move and the skill&rsquo;s seed into the number behind each of the skill&rsquo;s choices.
It is a widely copied 32-bit hash, two rounds of shift-XOR then multiply, and a last shift-XOR.</p>`,
      rows: [
        ["=", ["uint32_t hash(uint32_t x) {"], ["function mix32(x: number): number {"]],
        ["~", ["    x = ((x >> 16) ^ x) * 0x45d9f3bu;"], ["  const a = Math.imul(x ^ (x >>> 16), MIX_MULTIPLIER);"],
          "JavaScript numbers are doubles: <code>Math.imul</code> multiplies as 32-bit integers, and <code>&gt;&gt;&gt;</code> shifts in zeros like C&rsquo;s unsigned shift."],
        ["~", ["    x = ((x >> 16) ^ x) * 0x45d9f3bu;"], ["  const b = Math.imul(a ^ (a >>> 16), MIX_MULTIPLIER);"],
          "New names <code>a</code>, <code>b</code> instead of reassigning the parameter."],
        ["~", ["    x = (x >> 16) ^ x;", "    return x;"], ["  return (b ^ (b >>> 16)) >>> 0;"],         "<code>&gt;&gt;&gt; 0</code> makes the result unsigned."],
              ],
              closing: ["=", ["}"], ["}"]],
      after: `<p>The constant <code>0x45d9f3b</code> (our <code>MIX_MULTIPLIER</code>) was found by a test program,
<code>CalculateHashConstant.java</code> from the H2 database, that ran for many hours scoring the <em>avalanche effect</em>
(a property, not a program): flipping one input bit should flip each output bit half the time.</p>`,
      credit: "Left: from Thomas Mueller&rsquo;s answer to &ldquo;What integer hash function are good that accepts an integer hash key?&rdquo;, " +
        "Stack Overflow, 2012, CC BY-SA 4.0.",
    });
  }

  const sheets = [boardLayout(), bitsPacked(), bitsCastling(), bitsMixing(), bitsXorshift(), depthPly(), constants(), determinism(), levelRating(),
    psqTables(), startPosition(), enPassant(), castling(), fiftyMove(),
    searchCompare(), perftCompare(), zobristCompare(), mixCompare(),
    offsets(), zobrist(), zobristTable(), zobristSum(), zobristUse(), uciSession(), sampleOutput(), bench()]
    .sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));
  // Figures, tables and listings are numbered by chapter (Fig. 2.3, Table A.1) when a sheet names one, else straight
  // through. A figure's panels, fig("key/a"), share its number; ref("key") cites the whole figure.
  const counts = new Map();
  const next = (series, chapter) => {
    const n = (counts.get(`${series} ${chapter}`) ?? 0) + 1;
    counts.set(`${series} ${chapter}`, n);
    return chapter === undefined ? `${n}` : `${chapter}.${n}`;
  };
  const numbers = new Map();
  const label = (key, chapter) => {
    const word = TABLES.has(key) ? "Table" : "Fig.";
    numbers.set(key, `${word}&nbsp;${next(word, chapter)}`);
    return numbers.get(key);
  };
  const numbered = sheets.map((s) => s.html
    .replace(/@@LST@@/g, () => next("Listing", s.chapter))
    .replace(/@@FIG:(\w+)(?:\/([a-z]))?@@/g, (_, key, panel) =>
      (panel && numbers.has(key) ? numbers.get(key) : label(key, s.chapter)) + (panel ?? "")))
    .map((h) => h.replace(/@@REF:(\w+)(?:\/([a-z]))?@@/g, (_, key, panel) => {
      if (!numbers.has(key)) throw new Error(`no figure ${key}`);
      return numbers.get(key) + (panel ?? "");
    }));
  // Cambria's en dash is barely longer than a hyphen; ranges (0–15, files a–h) get a wider one, like TeX's --.
  const html = numbered.map((h) => `<section class="note">\n${h}\n</section>`).join("\n")
    .replace(/(\d|\b[a-h])&ndash;(?=\d|[a-h]\b)/g, '$1<span class="range">&ndash;</span>');
  // For the index pages: every listing and every board, with the note (k) it is on.
  // Keeps <code>, so the index sets identifiers such as makePiece() in the code face.
  const plain = (h) => h.replace(/<(?!\/?code>)[^>]*>/g, "").replace(/\s+/g, " ").trim();
  // Each entry: word ("Fig." or "Table"), n (its number, such as 2.3 or 2.3a), and order, its place in the book.
  const NUM = String.raw`(Fig\.|Table)&nbsp;([0-9A-Z]+(?:\.\d+)?[a-z]?)`;
  const listingIndex = numbered.flatMap((h, k) => [...h.matchAll(/<!--LST:(.*?)\|(.*?)-->[\s\S]*?Listing&nbsp;([0-9A-Z.]+)/g)]
    .map(([, ours, theirs, n]) => ({ n, ours, theirs, k })));
  const positionIndex = numbered.flatMap((h, k) =>
    [...h.matchAll(new RegExp(String.raw`<!--POS:(.*?)-->[\s\S]*?${NUM}<\/span>([\s\S]*?)<\/p>`, "g"))]
      .map((m) => ({ word: m[2], n: m[3], order: k * 1e6 + m.index, fen: m[1], caption: plain(m[4]), k })));
  // Every other figure: its caption runs from the number to the end of the heading, paragraph or figcaption.
  const boards = new Set(positionIndex.map((p) => p.n));
  const figureIndex = numbered.flatMap((h, k) =>
    [...h.matchAll(new RegExp(String.raw`${NUM}<\/span>([\s\S]*?)<\/(?:p|h3|div|figcaption|caption)>`, "g"))]
      .map((m) => {
        const [, word, n, caption] = m;
        // A figure may name itself for the index (<!--CAP:...-->); otherwise its caption's first sentence.
        const named = caption.match(/<!--CAP:(.*?)-->/);
        return { word, n, order: k * 1e6 + m.index, caption: named ? named[1] : plain(caption).replace(/^(.*?\.)\s.*$/, "$1"), k };
      }))
    .filter((f) => !boards.has(f.n));
  return {
    html, anchors: sheets.map((s) => s.anchor), css: CSS,
    listings: listingIndex, positions: positionIndex, figures: figureIndex,
  };
}

function benchFens(lines, start) {
  const fens = [];
  for (let i = start; i < lines.length && !lines[i].startsWith("];"); i++) {
    const text = lines[i].trim();
    if (text === "STANDARD_START_FEN,") fens.push("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    else if (text.startsWith('"')) fens.push(text.slice(1, text.lastIndexOf('"')));
  }
  return fens;
}

function engineConst(lines, name) {
  const line = lines.find((l) => l.startsWith(`const ${name} =`));
  const value = line && /=\s*([^;]+);/.exec(line);
  return value ? value[1].trim() : "?";
}


const CSS = `
section.note { break-before: page; }
.fig { font-weight: bold; font-style: normal; color: #444; white-space: nowrap; margin-right: 0.25em; }
.zobgrid { margin: 0.5em auto 0; width: 100%; }
.zobknight { margin: 0.8em auto 0; width: 88%; }
table.zkey { border-collapse: collapse; font-size: 7.6pt; margin: 0.4em auto; }
table.zkey caption { font-size: 8pt; color: #333; margin-bottom: 0.3em; }
table.zkey th { font-weight: normal; color: #555; text-align: left; border-bottom: 0.6pt solid #999; padding: 0 0.6em; }
table.zkey td { padding: 0.05em 0.6em; line-height: 1.15; }
table.zkey td.hex { font-family: "Cascadia Mono", Consolas, monospace; font-feature-settings: "zero"; }
table.zkey td.sec { border-left: 3pt solid; font-weight: bold; vertical-align: middle; width: 7em; }
table.zkey tr.zside td, table.zkey tr.zcastle td, table.zkey tr.zep td { border-top: 0.5pt solid #ccc; }
table.zkey tr:last-child td.hex:last-child { font-weight: bold; }
.zsum { display: flex; justify-content: center; align-items: flex-start; gap: 1.6em; }
.zsum table.zkey { margin-top: 0; }
.zsumboard { margin-top: 2.2em; } /* level with the table's first row, below its caption */
p.figcap { text-align: center; font-size: 8pt; margin: 0.2em 0 1.6em; color: #333; }
table.bits { border-collapse: collapse; margin: 0.35em 0 0.1em; font: 7pt Consolas, monospace; }
table.bits th { font-weight: normal; text-align: right; padding-right: 5pt; white-space: nowrap; }
table.bits th img { width: 11pt; height: 11pt; vertical-align: middle; }
table.bits td { width: 13pt; height: 11pt; padding: 0; text-align: center; border: 0.4pt solid #bbb; }
table.bits.w32 td { width: 10.2pt; }
table.bits td.n { border: none; font-size: 5.5pt; color: #888; height: 8pt; }
table.bits td.name { border: none; font: 7pt "Segoe UI", Helvetica, Arial, sans-serif; color: #333; border-top: 0.6pt solid #666; }
table.bits td.note { border: none; text-align: left; padding-left: 6pt; width: auto; white-space: nowrap; color: #444; }
table.bits td.edge { border-right: 1.2pt solid #333; } table.bits td.nib { border-right: 0.8pt solid #888; }
table.bits td.f0 { background: #dbe8f6; } table.bits td.f1 { background: #f6e3c8; }
table.bits td.f2 { background: #dcefd8; } table.bits td.f3 { background: #eadcf3; }
table.bits td.u { background: #f4f4f4; color: #999; }
pre.ops { font-size: 7.5pt; line-height: 1.25; margin: 0.2em 0 0; }
ul.draws { margin: 0.3em 0 0; padding-left: 1.4em; }
.psq { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em 1.2em; margin-top: 0.6em; }
.psq .pp { break-inside: avoid; }
/* A figure's caption stays on the figure's page, whether it comes above the figure or below it. */
section.note p:has(> span.fig:first-child) { break-after: avoid; }
section.note p.figcap { break-before: avoid; }
/* A caption below its figure: the two are kept on one page, the figure unbroken. */
section.note :has(+ p.figcap) { break-inside: avoid; break-after: avoid; }
section.note figure, section.note svg { break-inside: avoid; }
.psq .who { font-size: 9pt; display: flex; align-items: center; gap: 0.3em; }
.psq .who img { width: 15pt; height: 15pt; }
.psq .pair { display: flex; gap: 0.5em; }
.psq figure { margin: 0; }
.psq svg { width: 112pt; height: 112pt; display: block; font-family: Consolas, monospace; font-size: 0.34px; text-anchor: middle; }
.psq svg .lab { font-family: "Segoe UI", Helvetica, Arial, sans-serif; font-size: 0.36px; fill: #333; }
.psq figcaption { font-size: 6.5pt; color: #444; max-width: 112pt; }
section.note h2 .at { float: right; font-size: 9pt; color: #777; margin-top: 0.7em; }
section.note p { margin: 0.5em 0 0; text-align: justify; hyphens: auto; }
section.note h3 { margin: 1em 0 0.2em; font-size: 11pt; font-style: italic; font-weight: normal; }
section.note ul { margin: 0.2em 0 0; padding-left: 1.1em; }
section.note li { margin: 0.25em 0; }
.tree { display: block; margin: 0.6em auto 0.5em; font: 9pt Cambria, Georgia, serif; }
.tree .band.b0 { fill: #fdf3ec; stroke: #c8c8c8; stroke-width: 0.5; } .tree .band.b1 { fill: #b9c9e4; }
.tree .band.past { fill: #f2f2f2; }
.tree rect.stm-black { fill: #111; stroke: #111; stroke-width: 0.6; }
.tree line { stroke: #888; stroke-width: 0.9; }
.tree line.pv { stroke: #111; stroke-width: 2.4; }
.tree line.past { stroke: #aaa; stroke-dasharray: 2 2; }
.tree line.horizon { stroke: #444; stroke-width: 0.9; stroke-dasharray: 6 3; }
.tree circle { fill: #fff; stroke: #555; stroke-width: 0.9; }
.tree circle.pv { fill: #111; stroke: #111; }
.tree circle.past { stroke: #aaa; stroke-dasharray: 2 1.5; }
.tree text { fill: #333; }
.tree .band-label { font-style: italic; font-size: 8.5pt; fill: #555; }
.tree .row-label { font-size: 8.5pt; }
.tree .horizon-label { font-style: italic; font-weight: bold; font-size: 8.5pt; fill: #222; }
.tree .small-label { font-size: 8pt; fill: #555; }
.tree .invariant { font-size: 8.5pt; font-weight: bold; fill: #222; }
.tree .faint { fill: #999; }
.tree .bracket { fill: none; stroke: #777; stroke-width: 0.8; }
.tree text.call, .tree text.move { font: 8.5pt Consolas, monospace; fill: #111; }
.tree text.edge-move { font: 6.8pt Consolas, monospace; fill: #333; paint-order: stroke; stroke: #fff; stroke-width: 2.2px; stroke-linejoin: round; }
.tree text.edge-move.pv { font-weight: bold; fill: #000; }
.tree text.edge-move.faint { fill: #999; }
.tree rect.stm-white { fill: #fff; stroke: #444; stroke-width: 0.6; }
.tree rect.frame { fill: none; stroke: #444; stroke-width: 0.6; }
.tree line.leader { stroke: #999; stroke-width: 0.6; }
.two { display: flex; gap: 1.6em; break-inside: avoid; } /* two lists side by side: split, each column breaks on its own */
.nobr { white-space: nowrap; }
.dpair.beside { grid-template-columns: max-content minmax(0, 1fr); }
.blindtext p { margin-top: 0 !important; max-width: 27em; }
table.fork { border-collapse: collapse; font: 7.2pt Consolas, monospace; margin: 0.3em 0 0.6em; }
table.fork th { font: 8pt Cambria, Georgia, serif; text-align: left; padding: 0.15em 0.9em 0.15em 0; white-space: nowrap; color: #333; font-weight: normal; }
table.fork td { padding: 0.15em 0; color: #555; }
table.fork td b { color: #000; }
.dpair.cmds { gap: 1.5em; }
.dpair.cmds pre.out { font-size: 7.2pt; margin: 0.3em 0 0.6em; }
ul.rating { margin: 0.3em 0 0.6em; padding-left: 1.2em; max-width: 36em; }
.two > dl { flex: 1; margin: 0; }
dt { font-weight: bold; margin-top: 0.45em; }
dd { margin: 0.1em 0 0; text-align: justify; hyphens: auto; }
table.x88 { border-collapse: collapse; margin: 0.7em auto; font: 6.5pt Consolas, monospace; }
table.x88 td { width: 25pt; height: 19pt; text-align: center; border: 0.4pt solid #aaa; color: #666; line-height: 1.1; }
table.x88 td b { display: block; font: bold 8pt "Cascadia Mono", Consolas, monospace; font-feature-settings: "zero"; color: #111; }
table.x88 th { font: 8pt "Segoe UI", Helvetica, Arial, sans-serif; color: #222; font-weight: normal; }
table.x88 th.rank { padding-right: 4pt; text-align: right; } table.x88 th.file { padding-top: 2pt; }
table.x88 th.file.off { color: #999; font-style: italic; }
table.x88 td.l { background: #f4f4f4; } table.x88 td.d { background: #d6d6d6; }
table.x88 td.off { background: #ececec; color: #999; }
.diagrams { display: grid; grid-template-columns: repeat(4, max-content); justify-content: center; gap: 0.6em 1em; margin: 0.7em 0 0.3em; }
.diagrams figure { margin: 0; text-align: center; }
.diagrams figcaption { font-size: 8pt; color: #444; margin-top: 0.2em; max-width: 100pt; }
table.steps { border-collapse: collapse; margin: 0 auto; font: 7.5pt Consolas, monospace; }
table.steps td { width: 20pt; height: 20pt; padding: 0; text-align: center; border: 0.4pt solid #aaa; line-height: 1.05; }
table.steps td b { display: block; }
table.steps td small { display: block; font-size: 5.2pt; color: #555; }
table.steps td.l { background: #f4f4f4; } table.steps td.d { background: #d6d6d6; }
table.steps img { width: 16pt; height: 16pt; display: block; margin: auto; }
.lead { margin-bottom: 0.6em !important; }
.positions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.9em 1.1em; margin-top: 0.6em; }
.positions .six { display: contents; } /* groups of six, for page sizes that put each group on its own page */
.pos { break-inside: avoid; font-size: 7.8pt; line-height: 1.25; }
.pos p { margin: 0.15em 0 0 !important; text-align: left !important; }
.pos .name { font-size: 8.6pt; margin-top: 0.3em !important; }
.pos .facts { color: #666; }
.diagram { display: grid; grid-template-columns: 7pt 1.42in; grid-template-rows: 1.42in 8pt; width: max-content;
  font: 6pt "Segoe UI", Helvetica, Arial, sans-serif; color: #222; }
.diagram .ranks { display: flex; flex-direction: column; justify-content: space-around; }
.diagram .files { grid-column: 2; display: flex; justify-content: space-around; align-items: flex-end; }
.dpair { display: flex; gap: 2.2em; align-items: flex-start; }
.dpair p.figcap { text-align: left; }
/* The board is exactly the height of d's eight rank lines (8.5pt type, 1.2 leading), file letters one line more. */
.dpair { --line: 10.2pt; --in-line: 9.36pt; }
.dpair pre.in { font-size: 7.8pt; margin-top: 0; }
.dpair pre.out { margin-top: 0; }
/* The board drops below the two command lines (7.8pt type, 1.2 leading) to start level with rank 8. */
.dpair > div:first-child { margin-top: calc(var(--in-lines, 2) * var(--in-line)); } /* the board's top at the output's */
.dpair .diagram { grid-template-columns: 7pt calc(8 * var(--line)); grid-template-rows: calc(8 * var(--line)) var(--line); }
table.cmp { border-collapse: collapse; width: 100%; margin: 0.5em 0 0.3em; }
table.cmp caption { text-align: left; font-size: 8pt; margin-bottom: 0.2em; }
.ops .to { font: 11pt Cambria, serif; line-height: 1; }
.range { display: inline-block; transform: scaleX(1.25); margin: 0 0.08em; }
table.cmp th { font-weight: normal; font-size: 8pt; color: #555; text-align: left; padding: 0 0.6em 0.2em 0; border-bottom: 0.6pt solid #999; }
table.cmp td { vertical-align: top; padding: 0.22em 0.6em 0.22em 0; }
table.cmp td pre { margin: 0; font-size: 7.2pt; line-height: 1.25; white-space: pre; }
table.cmp td.mark { width: 1.6em; font-weight: bold; text-align: center; padding-right: 0.3em; }
table.cmp td.mark sup { font-weight: normal; font-size: 6pt; }
table.cmp td.theirs { width: 42%; color: #333; }
table.cmp tr.mplus td.ours { background: #eee; }
table.cmp tr.mminus td.theirs { background: #eee; }
p.cmp-key { font-size: 7.5pt; color: #555; margin: 0.2em 0 0.4em; }
ol.cmp-notes { font-size: 8pt; margin: 0.2em 0 0.4em; padding-left: 1.6em; }
ol.cmp-notes li { margin: 0.1em 0; }
p.credit { font-size: 7.5pt; color: #555; font-style: italic; }
.dpair .board { width: calc(8 * var(--line)); height: calc(8 * var(--line)); }
.dpair p.figcap { width: calc(7pt + 8 * var(--line)); }
.board { width: 1.42in; height: 1.42in; position: relative; }
.board .stm { position: absolute; right: -13pt; width: 6pt; height: 6pt; border: 0.6pt solid #444; }
.board .stm.white { bottom: 0; background: #fff; } .board .stm.black { top: 0; background: #111; }
.board svg { display: block; overflow: visible; }
table.session { border-collapse: collapse; width: 100%; margin: 0.4em 0; }
table.session td { vertical-align: top; padding: 0.3em 0; border-top: 0.5pt solid #ddd; }
table.session td.t { width: 60%; padding-right: 0.8em; }
table.session pre { margin: 0; font-size: 6.6pt; line-height: 1.25; white-space: pre-wrap; color: #333; }
table.session .gui { font-weight: bold; color: #000; }
table.session td.n { font-size: 7.8pt; line-height: 1.3; color: #222; }
q.spec { display: block; margin: 0.2em 0 0.2em 0.6em; padding-left: 0.5em; border-left: 1.5pt solid #999; font-style: italic; }
pre.in, pre.out { margin: 0.3em 0 0; font-size: 8.5pt; line-height: 1.2; }
pre.in { color: #111; font-weight: bold; }
pre.in span { font-weight: normal; color: #888; }
pre.out { color: #333; padding-left: 0.7em; border-left: 1.5pt solid #ccc; }
pre.out.cols { columns: 4; column-gap: 1.5em; }
pre.out.small { font-size: 7.2pt; }
.ref { font-size: 8.5pt; color: #444; text-align: left !important; }
a { color: inherit; }
.url { font: 7.5pt Consolas, monospace; color: #777; }
.small { font-size: 8.5pt; color: #555; }
.big { width: max-content; margin: 0.8em auto 0.3em; }
.big .diagram { grid-template-columns: 12pt 3.6in; grid-template-rows: 3.6in 13pt; font-size: 9pt; }
.big .board { width: 3.6in; height: 3.6in; }

pre.fen { text-align: center; font-size: 9.5pt; margin: 0.6em 0 0.2em; }
ol.fields { margin: 0.2em 0 0; padding-left: 1.4em; }
ol.fields li { margin: 0.15em 0; }
`;
