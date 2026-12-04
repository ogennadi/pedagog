// Note pages for the printed engine.ts, used by print-engine.js. Each note is one page and names the text
// it annotates (its anchor); note-pages.py puts it right after the page where that text is printed.
// The board diagrams, legal-move counts and sample output come from running engine.ts at build time.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const thousands = (n) => n.toLocaleString("en-US");

export function notes(root, lines) {
  const enginePath = resolve(root, "engine.ts");
  const engine = (input, args = []) => {
    const run = spawnSync(process.execPath, [enginePath, ...args], { input, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`engine.ts failed: ${run.stderr}`);
    return run.stdout.replace(/\r\n/g, "\n").trimEnd().split("\n");
  };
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
  const fig = (key = `auto${++figCount}`) => `<span class="fig">Fig.&nbsp;@@FIG:${key}@@</span>`;
  const ref = (key) => `Fig.&nbsp;@@REF:${key}@@`;
  const figcap = (key, text) => `<p class="figcap">${fig(key)} ${text}</p>`;

  const benchStart = lineOf("const BENCH_FENS");
  const fens = benchFens(lines, benchStart);
  const benchOut = engine("", ["bench"]);
  const benchNodes = benchOut.filter((l) => l.startsWith("info string")).map((l) => Number(l.split(" ")[2]));
  const moveCounts = engine(fens.map((fen) => `position fen ${fen}\nperft 1\n`).join(""))
    .filter((l) => l.startsWith("perft 1 nodes")).map((l) => Number(l.split(" ")[3]));
  const sample = engine(`position fen ${fens[1]}\nd\nposition startpos\nperft 3\n`);
  const startD = engine("position startpos\nd\n");

  // Board diagrams are inline SVG, one unit per square, so they print as vectors: white light squares, and
  // dark squares hatched with thin lines rising to the right, as in Farnsworth's chesstactics.org figures.
  const pieceSvgs = Object.fromEntries([..."PNBRQKpnbrqk"].map((c) => {
    const name = (c === c.toUpperCase() ? "w" : "b") + c.toUpperCase();
    const svg = readFileSync(resolve(pieceDir, `${name}.svg`), "utf8");
    return [c, svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>"))];
  }));
  let clipCount = 0;
  const boardUnits = (fen, linesPerSquare, lineWidth) => {
    const id = `dark${++clipCount}`;
    const dark = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)])
      .filter(([f, r]) => (f + r) % 2).map(([f, r]) => `<rect x="${f}" y="${r}" width="1" height="1"/>`).join("");
    const hatch = Array.from({ length: 16 * linesPerSquare - 1 }, (_, k) => {
      const c = (k + 1) / linesPerSquare;
      return `M${+(c - 8).toFixed(4)} 8L${+c.toFixed(4)} 0`;
    }).join("");
    const pieces = fen.split(" ")[0].split("/").flatMap((row, r) =>
      [...row].flatMap((c) => /\d/.test(c) ? Array(Number(c)).fill("") : [c]).map((c, f) =>
        c ? `<svg x="${f}" y="${r}" width="1" height="1" viewBox="0 0 45 45">${pieceSvgs[c]}</svg>` : ""));
    return `<defs><clipPath id="${id}">${dark}</clipPath></defs><rect width="8" height="8" fill="#fff"/>` +
      `<path d="${hatch}" clip-path="url(#${id})" stroke="#000" stroke-width="${lineWidth}" fill="none"/>` +
      `${pieces.join("")}<rect width="8" height="8" fill="none" stroke="#000" stroke-width="${lineWidth * 2.5}"/>`;
  };

  function board(fen, big = false) {
    const side = fen.split(" ")[1] === "b" ? "black" : "white";
    const ranks = [..."87654321"].map((r) => `<span>${r}</span>`).join("");
    const files = [..."abcdefgh"].map((f) => `<span>${f}</span>`).join("");
    const units = big ? boardUnits(fen, 10, 0.011) : boardUnits(fen, 5, 0.022);
    return `<div class="diagram"><div class="ranks">${ranks}</div><div class="board">` +
      `<svg viewBox="0 0 8 8" width="100%" height="100%">${units}</svg>` +
      `<b class="stm ${side}" title="${side} to move"></b></div><div class="files">${files}</div></div>`;
  }

  // ---- Search tree terms: one iteration at depth 3, after Wikipedia's negamax figure. The position and the
  // principal variation are real: at depth 3 the engine plays f4 f5 Qxd5 and never sees ...Rxd5.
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
    const boardSvg = `<g transform="translate(${boardX} ${boardY}) scale(${sq})">${boardUnits(fen, 4, 0.03)}</g>` +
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
      html: `<h2>Search tree terms <span class="at">line ${anchorLine}</span></h2>
<p>${fig("tree")} One iteration of <code>think()</code> at depth 3 from the position shown, drawing three of White&rsquo;s
${legal} moves and two replies to each. Each band is one ply: light for White&rsquo;s moves, dark for Black&rsquo;s, marked with a white or black square. The bold line is the principal variation the
engine really finds.</p>
${svg}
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
<table class="x88">${grid.join("")}</table>
${figcap("x88", "Square numbers on the 0x88 board")}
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
<p class="small">Castling is written king-takes-own-rook (e1h1), so it works in Chess960 too. No real move has
from = to = a1, so 0 is free to mean <code>NO_MOVE</code>.</p>
<h3>${fig()} Castling rights: <code>hasRight()</code> and <code>castlingRightsMask</code></h3>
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

  // ---- Bit operations, part 2: hashing (xorshift32, mix32, seesMove, signed and unsigned).
  function bitsHashing() {
    const seed = Number(engineConst(lines, "ZOBRIST_SEED"));
    const x = seed | 0, xl = x << 13, a = x ^ xl, ar = a >>> 17, b = a ^ ar, bl = b << 5, next = (b ^ bl) | 0;
    const m = 0x12345678, mr = m >>> 16, folded = m ^ mr;
    const mix32 = (v) => {
      const p = Math.imul(v ^ (v >>> 16), Number(engineConst(lines, "MIX_MULTIPLIER")));
      const q = Math.imul(p ^ (p >>> 16), Number(engineConst(lines, "MIX_MULTIPLIER")));
      return (q ^ (q >>> 16)) >>> 0;
    };
    const hash = mix32(m), first = (hash >>> 20) & 1023, second = (hash >>> 8) & 1023;
    const whole = [[31, 0, "", 0]];
    return {
      anchor: "function now(",
      html: `<h2>Bit operations: hashing <span class="at">lines ${lineOf("function seesMove(")}&ndash;${lineOf("const { zobPiece")}</span></h2>
<p>JavaScript&rsquo;s bit operators work on 32-bit integers. <code>^</code> (XOR) sets a bit where the two inputs differ,
so XORing the same number twice changes nothing: that is how a Zobrist key takes a piece in and out.
<code>&gt;&gt;&gt;</code> shifts right filling with 0; <code>&gt;&gt;</code> would copy the top (sign) bit instead.</p>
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
<h3>${fig()} Folding in <code>mix32()</code>: <code>x ^ (x &gt;&gt;&gt; 16)</code></h3>
${bitTable(32, whole, [
  ["x", m, hex32(m)],
  ["x &gt;&gt;&gt; 16", mr, hex32(mr)],
  ["x ^ (x &gt;&gt;&gt; 16)", folded, hex32(folded)],
])}
<p class="small">The high half is XORed onto the low half, so the multiplication that follows
(<code>Math.imul</code>, which keeps the low 32 bits of the product) carries high bits into the low ones as well.</p>
<h3>${fig()} Two looks from one hash in <code>seesMove()</code></h3>
${bitTable(32, [[29, 20, "first look", 0], [17, 8, "second look", 1]], [
  ["hash", hash, hex32(hash)],
])}
${ops(`firstLook  = (hash &gt;&gt;&gt; 20) &amp; 1023   = ${first}      1023 = 0x3FF, ten 1 bits
secondLook = (hash &gt;&gt;&gt; 8) &amp; 1023    = ${second}      seen if a look &lt; vision (out of 1024)`)}
<h3>${fig()} Signed and unsigned</h3>
${bitTable(32, whole, [["ZOBRIST_SEED", seed, hex32(seed)]])}
${ops(`seed | 0    = ${thousands(seed | 0)}    as a signed int32: the top bit counts &#8722;2<sup>31</sup>
seed &gt;&gt;&gt; 0  =  ${thousands(seed >>> 0)}    as unsigned`)}
<p class="small">The same 32 bits either way. <code>xorshift32()</code> ends in <code>| 0</code> and keys are held signed;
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
    const groups = pieces.map(([type, c, name]) => {
      const all = squares.filter(([, r]) => valid(type, r)).flatMap(([f, r]) => psqBonus(type, f, r).map(Math.abs));
      const scale = Math.max(1, ...all);
      return `<div class="pp"><div class="who">${fig()} ${pieceImg(c)} ${name}</div><div class="pair">${heat(type, 0, scale)}${heat(type, 1, scale)}</div></div>`;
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
    return {
      anchor: "const KNIGHT_OFFSETS",
      html: `<h2>Piece offsets <span class="at">lines ${anchorLine}&ndash;${anchorLine + 14}</span></h2>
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
</div>
<p>Knights and kings add each offset once; bishops, rooks and queens keep adding it
(&middot;) until they leave the board or reach a piece (<code>isSlider()</code>). <code>PIECE_OFFSETS</code> is indexed by
piece type, so its pawn slot is empty: pawns are generated apart, pushing by <code>up</code> (+16 or &#8722;16) and
capturing with <code>PAWN_CAPTURE_OFFSETS</code>. <code>isSquareAttacked()</code> uses the same tables backwards: a
square is attacked by a knight if a knight sits one knight step away.</p>`,
    };
  }

  // ---- The bench positions.
  function bench() {
    const about = [
      ["Start position", "20 legal moves; perft 5 is 4,865,609."],
      ["Kiwipete", "Peter McKenzie&rsquo;s perft position: castling both ways, en passant, pins and promotions in one. The usual first stress test of a move generator."],
      ["Perft position 3", "From the Chess Programming Wiki. Kings and rooks share ranks: checks, discovered checks, and after e2e4 an en passant capture that would expose Black&rsquo;s king."],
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
<p class="name">${fig()} <b>${i + 1}. ${name}</b></p>
<p class="facts">${side} to move &middot; ${moveCounts[i]} legal moves &middot; ${thousands(benchNodes[i] ?? 0)} nodes</p>
<p>${text}</p></div>`;
    });
    return {
      anchor: "const BENCH_FENS",
      html: `<h2>The bench positions <span class="at">lines ${benchStart}&ndash;${benchStart + 13}</span></h2>
<p class="lead"><code>bun engine.ts bench</code> searches each position to depth ${engineConst(lines, "BENCH_DEPTH")}
at full strength. The node counts are this build&rsquo;s, the signature OpenBench compares.</p>
<div class="positions">${cells.join("\n")}</div>`,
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
      html: `<h2>A UCI session <span class="at">lines ${lineOf("The Universal Chess Interface") - 1}&ndash;${lineOf("function infoLine(") + 10}</span></h2>
<p>${fig("uci")} A GUI (<b>&gt;</b>) talking to engine.ts. The protocol leaves the engine little choice in
how it answers; on the right, the spec&rsquo;s own words for each rule.</p>
<table class="session">${rows.join("")}</table>
<p class="small"><code>bench</code>, <code>perft</code>, <code>d</code> and <code>eval</code> are not in the spec; they follow
Stockfish, and OpenBench reads the last line of <code>bench</code>.</p>
<p class="ref">Quotes, typos kept, from R. Huber and S. Meyer-Kahlen, <i>Description of the universal chess interface (UCI)</i>,
April 2006 <span class="url">backscattering.de/chess/uci</span></p>`,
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
</ul>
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
with earlier positions in the same line, so that rarely matters here; a transposition table holding
millions would want 64 bits.</p>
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
<div class="dpair"><div>${board(startFen)}${figcap("start", "The start position")}</div><div>${input("position startpos\nd")}<pre class="out">${escape(startD.join("\n"))}</pre></div></div>`,
    };
  }

  const sheets = [boardLayout(), bitsPacked(), bitsHashing(), depthPly(), constants(), psqTables(), startPosition(),
    offsets(), zobrist(), uciSession(), sampleOutput(), bench()]
    .sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));
  const numbers = new Map();
  const html = sheets.map((s) => `<section class="note">\n${s.html}\n</section>`).join("\n")
    .replace(/@@FIG:(\w+)@@/g, (_, key) => { numbers.set(key, numbers.size + 1); return numbers.size; })
    .replace(/@@REF:(\w+)@@/g, (_, key) => {
      if (!numbers.has(key)) throw new Error(`no figure ${key}`);
      return numbers.get(key);
    });
  return { html, anchors: sheets.map((s) => s.anchor), css: CSS };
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
p.figcap { text-align: center; font-size: 8pt; margin: 0.25em 0 0.6em; color: #333; }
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
.two { display: flex; gap: 1.6em; }
.two > dl { flex: 1; margin: 0; }
dt { font-weight: bold; margin-top: 0.45em; }
dd { margin: 0.1em 0 0; text-align: justify; hyphens: auto; }
table.x88 { border-collapse: collapse; margin: 0.7em auto; font: 6.5pt Consolas, monospace; }
table.x88 td { width: 25pt; height: 19pt; text-align: center; border: 0.4pt solid #aaa; color: #666; line-height: 1.1; }
table.x88 td b { display: block; font: bold 8pt Consolas, monospace; color: #111; }
table.x88 th { font: 8pt "Segoe UI", Helvetica, Arial, sans-serif; color: #222; font-weight: normal; }
table.x88 th.rank { padding-right: 4pt; text-align: right; } table.x88 th.file { padding-top: 2pt; }
table.x88 th.file.off { color: #999; font-style: italic; }
table.x88 td.l { background: #f4f4f4; } table.x88 td.d { background: #d6d6d6; }
table.x88 td.off { background: #ececec; color: #999; }
.diagrams { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6em 1em; margin: 0.7em 0 0.3em; }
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
.dpair > div:first-child { margin-top: calc(2 * var(--in-line)); }
.dpair .diagram { grid-template-columns: 7pt calc(8 * var(--line)); grid-template-rows: calc(8 * var(--line)) var(--line); }
.dpair .board { width: calc(8 * var(--line)); height: calc(8 * var(--line)); }
.dpair p.figcap { width: calc(7pt + 8 * var(--line)); }
.board { width: 1.42in; height: 1.42in; position: relative; }
.board .stm { position: absolute; right: -9pt; width: 6pt; height: 6pt; border: 0.6pt solid #444; }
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
