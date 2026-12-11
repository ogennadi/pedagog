// Worked examples of think() and Search.search(), traced by trace.js:
//   bun extra/variants/search-think/examples-doc.js    writes examples-letter.pdf beside this file
// Every trace, picture, count and answer is computed from engine.ts as the doc is built. Each note is pinned to
// the trace line it explains by a piece of that line's text (searching on from the previous note's line), and the
// build fails if no line has it, so a note cannot silently drift from its line.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE_CSS, engineLines, escape, lineOf, printPdf, root } from "./common.js";
import { LISTING_CSS, listing, searchBlock, thinkBlock } from "./explain.js";
import { EXAMPLES, blendText, evaluation, evaluationText, options, traceRun } from "./trace.js";

const lines = engineLines();
const inSearch = lineOf(lines, "class Search {");
const ln = (text, from = 1) => lineOf(lines, text, from);
// engine.ts lines the notes cite.
const at = {
  rootCall: ln("return this.search(pos, -INF, INF, depth, 0);"),
  leaf: ln("if (atLeaf) return"),
  draw: ln("if (rules.isDraw(pos)) return { score: DRAW"),
  childCall: ln("const child = this.search(next, -beta, -Math.max(alpha, bestScore),"),
  skip: ln("if (this.overlooks(next, move, ply)) continue;"),
  negate: ln("const score = -child.score;"),
  better: ln("if (score > bestScore) {", inSearch),
  aboveAlpha: ln("if (score > alpha) {", inSearch),
  cut: ln("if (score >= beta) break;"),
  noLegal: ln("if (legalMoveCount === 0)"),
  allOverlooked: ln("const overlookedAll = bestScore === -INF;"),
  ret: ln("return { score: bestScore, pv };"),
  think: ln("function think("),
  thinkStep4: ln("// Step 4. Iterative deepening"),
  stopped: ln("if (search.stopped) break;"),
  orderMoves: ln("function orderMoves("),
  seesMove: ln("function seesMove("),
  rootOverlooks: ln("function overlookedRootMoves("),
  mateScore: ln("noLegalMoveScore: (pos, ply) => inCheck(pos) ? -MATE + ply : DRAW,"),
};
const L = (key) => `line ${at[key]}`;

const TRACE_JS = "bun extra/variants/search-think/trace.js";
const childPath = (path, move) => path ? `${path} ${move}` : move;
const parentPath = (path) => path.includes(" ") ? path.slice(0, path.lastIndexOf(" ")) : "";
const lastMove = (path) => path.slice(path.lastIndexOf(" ") + 1);

// trace.js run on [FEN, extra options], with the command that does the same.
function traced([fen, extra = ""]) {
  const { step, ...opts } = options([fen, ...extra.split(" ").filter(Boolean)]);
  return { fen, command: `${TRACE_JS} "${fen}"${extra ? ` ${extra}` : ""}`, ...traceRun(opts) };
}

/* ---- Traces ------------------------------------------------------- */

const CH = 7.3 * 0.55;   // pt per character of the trace's Consolas
const guidesOf = (t) => /^(?:\|  )*/.exec(t)[0];

function lineHtml(n, t, cls = "") {
  const guides = guidesOf(t);
  const pad = 4 + guides.length;
  const body = escape(t.slice(guides.length)).replace(/Step \d/g, "<b>$&</b>").replace(/CUT OFF/g, "<b>$&</b>");
  return `<div class="tl ${cls}" style="padding-left:${pad}ch;text-indent:-${pad}ch"><span class="n">`
    + `${String(n).padStart(3)}</span> <span class="g">${guides}</span>${body}</div>`;
}

// The 1-based number of the first trace line at or after `from` containing `find`.
function lineWith(text, find, from = 1) {
  const i = text.findIndex((t, j) => j >= from - 1 && t.includes(find));
  if (i < 0) throw new Error(`no trace line from ${from} on contains "${find}"`);
  return i + 1;
}

// The trace with each note under the line it is pinned to. `show`: [first, last] line ranges to print (default:
// all), the rest shown as a gap.
function traceHtml(r, notes, show = [[1, r.text.length]]) {
  const pinned = new Map();
  let from = 1;
  for (const [find, html] of notes) {
    const n = lineWith(r.text, find, from);
    if (!show.some(([a, b]) => n >= a && n <= b)) throw new Error(`note on hidden line ${n}: ${find}`);
    pinned.set(n, html);
    from = n + 1;
  }
  const out = [];
  show.forEach(([a, b], k) => {
    const prev = k ? show[k - 1][1] : 0;
    if (a > prev + 1) out.push(`<div class="gap">\u22ee lines ${prev + 1}\u2013${a - 1} not shown</div>`);
    for (let n = a; n <= b; n++) {
      const t = r.text[n - 1];
      out.push(lineHtml(n, t, pinned.has(n) ? "hit" : ""));
      if (pinned.has(n))
        out.push(`<div class="note" style="margin-left:${((4 + guidesOf(t).length) * CH).toFixed(1)}pt">${pinned.get(n)}</div>`);
    }
  });
  const last = show.at(-1)[1];
  if (last < r.text.length) out.push(`<div class="gap">\u22ee lines ${last + 1}\u2013${r.text.length} not shown</div>`);
  return `<div class="trace">${out.join("\n")}</div>`;
}

/* ---- Tree pictures ------------------------------------------------ */

function numText(v, inf) {
  if (v >= inf) return "+\u221e";
  if (v <= -inf) return "\u2212\u221e";
  return v < 0 ? `\u2212${-v}` : String(v);
}

// What a node's search() returned, for White: its score, with >= or <= when it is a bound.
function valueText(rec, inf) {
  if (rec.kind === "stopped") return "?";
  const v = rec.side === 0 ? rec.score : -rec.score;
  if (rec.kind !== "lower" && rec.kind !== "upper") return numText(v, inf);
  return ((rec.kind === "lower") === (rec.side === 0) ? "\u2265" : "\u2264") + numText(v, inf);
}

// The window a node got, for White.
function windowText(rec, inf) {
  const [lo, hi] = rec.side === 0 ? [rec.alpha, rec.beta] : [-rec.beta, -rec.alpha];
  return `[${numText(lo, inf)}, ${numText(hi, inf)}]`;
}

// The nodes to draw for root search `iteration`, laid out: leaves evenly spaced in order, a parent centred over
// its children. The moves a cutoff skipped at a node share one edge, labelled with the move or how many.
function layout(r, iteration) {
  const ofIteration = r.records.filter((n) => n.iteration === iteration);
  const recs = new Map(ofIteration.filter((n) => !n.cut).map((n) => [n.path, n]));
  const cuts = Map.groupBy(ofIteration.filter((n) => n.cut), (n) => parentPath(n.path));
  const build = (path, side, parentSeen) => {
    const rec = recs.get(path);
    const state = rec.overlooked ? "unseen" : "seen";
    const kids = [...recs.keys()].filter((p) => p !== "" && parentPath(p) === path)
      .map((p) => build(p, 1 - side, state === "seen"));
    const skipped = (cuts.get(path) ?? []).map((n) => lastMove(n.path));
    const cut = skipped.length ? [{ path: childPath(path, skipped.join("+")), side: 1 - side, state: "gone",
      parentSeen: true, kids: [], move: skipped.length === 1 ? skipped[0] : `${skipped.length} moves` }] : [];
    return { path, side, rec, state, parentSeen, move: lastMove(path), kids: [...kids, ...cut] };
  };
  const place = (node, y, start) => {
    if (!node.kids.length) return { placed: { ...node, x: start, y }, next: start + 1 };
    const kids = [];
    let next = start;
    for (const kid of node.kids) {
      const p = place(kid, y + 1, next);
      kids.push(p.placed);
      next = p.next;
    }
    return { placed: { ...node, kids, x: (kids[0].x + kids.at(-1).x) / 2, y }, next };
  };
  const { placed, next } = place(build("", 0, false), 0, 0);
  return { tree: placed, leaves: next, recs };
}

const flatten = (node) => [node, ...node.kids.flatMap(flatten)];
const svgText = (x, y, text, attrs = "") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${attrs}>${escape(text)}</text>`;
const HALO = `paint-order="stroke" stroke="#fff" stroke-width="3" stroke-linejoin="round"`;

// A picture of root search `iteration` (see the legend on page 1).
function treeSvg(r, { iteration = 0, maxWidth = 720, title = "" } = {}) {
  const { tree, leaves, recs } = layout(r, iteration);
  const rootRec = recs.get("");
  const pvText = /line (.+?);/.exec(r.text[rootRec.end - 1])?.[1] ?? "(none)";
  const pvMoves = pvText === "(none)" ? [] : pvText.split(" ");
  const pv = new Set(pvMoves.map((_, i) => pvMoves.slice(0, i + 1).join(" ")));
  const W = 38, H = 28, BOX = [30, 22];
  const gap = Math.min(84, (maxWidth - 96) / leaves);
  const nodes = flatten(tree);
  const levels = Math.max(...nodes.map((n) => n.y));
  const X = (x) => 40 + gap * (x + 0.5);
  const Y = (y) => (title ? 36 : 22) + 58 * y;
  const width = Math.ceil(X(leaves - 0.5) + 56);
  const height = Math.ceil(Y(levels) + 34);
  const isLeaf = (n) => !n.kids.length;
  const top = (n) => Y(n.y) - (isLeaf(n) ? BOX[1] / 2 : H / 2);
  const tagWidth = (n) => 5.2 * String(n.rec.at).length + 5;
  // Where a node's drawing starts on the left: its box, or for an inner node its tag.
  const leftEdge = (n) => isLeaf(n) ? X(n.x) - BOX[0] / 2 : X(n.x) - W / 2 - (n.rec ? tagWidth(n) + 1 : 0);
  const textWidth = (s) => 4.4 * s.length;
  const out = [];
  if (title) out.push(svgText(4, 12, title, `font-size="11" font-weight="bold"`));
  // Edges, then their marks and labels.
  for (const parent of nodes) for (const n of parent.kids) {
    const [x1, y1, x2, y2] = [X(parent.x), Y(parent.y) + H / 2, X(n.x), top(n)];
    const along = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    const style = n.state === "seen" ? `stroke="#000" stroke-width="${pv.has(n.path) ? 3.2 : 1}"`
      : n.state === "unseen" ? `stroke="#333" stroke-width="1.2" stroke-dasharray="1.2 2.6"`
        : `stroke="#9a9a9a" stroke-width="1" stroke-dasharray="4 3"`;
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${style}/>`);
    const len = Math.hypot(x2 - x1, y2 - y1), [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
    // The outer side of the edge (left of a left edge, right of a right or vertical one) takes the move label; in
    // a crowded fan, the label sits on the edge near the child, where the edges are furthest apart.
    const crowded = parent.kids.length >= 4;
    const vertical = !crowded && Math.abs(ux) < 0.3;
    const [ox, oy] = ux < -0.01 ? [-uy, ux] : [uy, -ux];
    const [lx, ly] = along(crowded ? 0.8 : vertical ? 0.55 : Math.abs(ux) > 0.85 ? 0.45 : 0.7);
    const off = crowded ? 0 : 8;
    out.push(vertical
      ? svgText(lx + 5, ly + 3.5, n.move, `font-size="9.5" font-style="italic" ${HALO}` + (n.state === "seen" ? "" : ` fill="#777"`))
      : svgText(lx + ox * off, ly + oy * off + 3.5, n.move, `font-size="9.5" font-style="italic" text-anchor="middle" ${HALO}`
        + (n.state === "seen" ? "" : ` fill="#777"`)));
    const [mx, my] = along(crowded ? 0.45 : 0.68);
    if (n.state === "gone" && n.parentSeen) {
      // Two strokes across the edge, slanted like "//" (never level, so a vertical edge does not get "=").
      const [px, py] = Math.abs(ux) < 0.3 ? [0.53, -0.85] : [-uy, ux];
      for (const s of [-2.4, 2.4]) {
        const [cx, cy] = [mx + ux * s, my + uy * s];
        out.push(`<line x1="${cx - px * 5}" y1="${cy - py * 5}" x2="${cx + px * 5}" y2="${cy + py * 5}" stroke="#000" stroke-width="1.2"/>`);
      }
    }
    if (n.state === "unseen" && !crowded)
      out.push(svgText(mx - ox * 6, my - oy * 6 + 3, "unseen", `font-size="8" font-style="italic" ${HALO} `
        + `text-anchor="${-ox >= 0 ? "start" : "end"}"`));
  }
  // Nodes: shape, value, trace-line tag, window.
  for (const n of nodes) {
    const [cx, cy] = [X(n.x), Y(n.y)];
    const style = n.state === "seen" ? `fill="#fff" stroke="#000" stroke-width="1.2"`
      : n.state === "unseen" ? `fill="#fff" stroke="#333" stroke-width="1.1" stroke-dasharray="1.2 2.2"`
        : `fill="#fff" stroke="#9a9a9a" stroke-width="1" stroke-dasharray="3 2"`;
    const leaf = isLeaf(n);
    if (leaf) {
      out.push(`<rect x="${cx - BOX[0] / 2}" y="${cy - BOX[1] / 2}" width="${BOX[0]}" height="${BOX[1]}" rx="2" ${style}/>`);
    } else {
      const pts = n.side === 0 ? [[cx, cy - H / 2], [cx - W / 2, cy + H / 2], [cx + W / 2, cy + H / 2]]
        : [[cx - W / 2, cy - H / 2], [cx + W / 2, cy - H / 2], [cx, cy + H / 2]];
      out.push(`<polygon points="${pts.map((p) => p.join(",")).join(" ")}" ${style}/>`);
    }
    const label = n.state === "seen" ? valueText(n.rec, r.inf) : "";
    const ty = leaf ? cy + 4 : n.side === 0 ? cy + 9.5 : cy - 2.5;
    if (label) out.push(svgText(cx, ty, label, `font-size="10.5" text-anchor="middle"`));
    if (n.rec) {
      const tag = String(n.rec.at);
      const tw = tagWidth(n);
      const [tx, tyy] = leaf ? [cx - tw / 2, cy + BOX[1] / 2 + 2.5] : [cx - W / 2 - tw - 1, cy - 5];
      out.push(`<rect x="${tx}" y="${tyy}" width="${tw}" height="10" rx="2" fill="#3a3a3a"/>`,
        svgText(tx + tw / 2, tyy + 7.8, tag, `font-size="8.5" fill="#fff" text-anchor="middle"`));
    }
    if (n.state === "seen" && !leaf) {
      // The window goes right of the node, on two lines if one does not fit before the next node on the row (or
      // its tag), and is left out (the trace has it) if neither fits.
      const text = windowText(n.rec, r.inf);
      const at = cx + W / 2 + 2;
      const room = Math.min(width, ...nodes.filter((m) => m.y === n.y && m.x > n.x).map(leftEdge)) - at - 3;
      const [a, b] = text.split(", ");
      const attrs = `font-size="8.3" font-style="italic" fill="#333"`;
      if (textWidth(text) <= room) out.push(svgText(at, cy + 3, text, attrs));
      else if (textWidth(`${a},`) <= room && textWidth(b) <= room)
        out.push(svgText(at, cy - 1.5, `${a},`, attrs), svgText(at + 4, cy + 7.5, b, attrs));
    }
  }
  return `<svg class="tree" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" `
    + `font-family="Georgia, serif">${out.join("")}</svg>`;
}

/* ---- Boards -------------------------------------------------------- */

const pieceUris = new Map();
function pieceUri(ch) {
  const name = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}`;
  if (!pieceUris.has(name)) {
    const svg = readFileSync(resolve(root, "extra", "web", "vendor", "pieces", "cburnett", `${name}.svg`));
    pieceUris.set(name, `data:image/svg+xml;base64,${svg.toString("base64")}`);
  }
  return pieceUris.get(name);
}

// A board's width beyond its squares: the rank labels on the left, the side-to-move square on the right.
const BOARD_SIZE = 118, BOARD_EXTRA = 22;

export function boardSvg(fen, size = BOARD_SIZE) {
  const sq = size / 8, left = 10;
  const out = [];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++)
    out.push(`<rect x="${left + f * sq}" y="${r * sq}" width="${sq}" height="${sq}" fill="${(r + f) % 2 ? "#b9b9b9" : "#fff"}"/>`);
  fen.split(" ")[0].split("/").forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      out.push(`<image href="${pieceUri(ch)}" x="${left + f * sq}" y="${r * sq}" width="${sq}" height="${sq}"/>`);
      f++;
    }
  });
  out.push(`<rect x="${left}" y="0" width="${size}" height="${size}" fill="none" stroke="#000" stroke-width="1"/>`);
  for (let i = 0; i < 8; i++) {
    out.push(svgText(left + (i + 0.5) * sq, size + 10, "abcdefgh"[i], `font-size="8.5" text-anchor="middle"`));
    out.push(svgText(4, (i + 0.5) * sq + 3, String(8 - i), `font-size="8.5" text-anchor="middle"`));
  }
  // Side to move, as in the book's boards (print-notes.js board()): a small square just right of the board, white
  // at the bottom when White is to move, black at the top when Black is.
  const white = fen.split(" ")[1] === "w";
  out.push(`<rect x="${left + size + 5}" y="${white ? size - 6 : 0}" width="6" height="6" fill="${white ? "#fff" : "#111"}" `
    + `stroke="#444" stroke-width="0.6"><title>${white ? "White" : "Black"} to move</title></rect>`);
  return `<svg class="board" xmlns="http://www.w3.org/2000/svg" width="${BOARD_EXTRA + size}" height="${size + 12}" `
    + `font-family="Georgia, serif">${out.join("")}</svg>`;
}

/* ---- Facts about runs, for answers --------------------------------- */

const resultLine = (r) => r.text.find((t) => t.startsWith("Result:"));
const scoreAndLine = (r) => /score (.+), line (.+)$/.exec(resultLine(r)).slice(1);
const nodeCount = (r) => r.iterations.map((i) => `${i.nodes} calls (minimax ${i.minimax})`).join(", ");
// The record of the call at `path` in root search `iteration`.
const recAt = (r, path, iteration = 0) => r.records.find((n) => n.iteration === iteration && n.path === path && !n.cut);
// Each cutoff: where, and the moves it skipped.
const cutoffs = (r) => r.records.filter((n) => n.kind === "lower").map((n) => {
  const skipped = /so (.+) not searched/.exec(r.text[n.end - 1])?.[1];
  return `${n.path || "the root"} (${skipped ? `skips ${skipped.split(" ").join(", ")}` : "its last move: skips nothing"})`;
});
const reports = (r) => r.text.filter((t) => t.startsWith("think() reports"))
  .map((t) => /depth (\d+): best move ([^,]+), score ([^,]+)/.exec(t).slice(1))
  .map(([d, m, s]) => `depth ${d} plays ${m}, score ${s}`).join("; ");
// The doc's text states these facts; the build fails if a run no longer shows them.
const expect = (ok, what) => { if (!ok) throw new Error(`a run changed, update the text: ${what}`); };

/* ---- The examples -------------------------------------------------- */

const run = EXAMPLES.map(traced);
if (run.length !== 7) throw new Error("trace.js's EXAMPLES changed: update examples-doc.js");
const [basic, mirrored, threePly, deepening, level3, pawnEnding, mate] = run;
const value = (r, path, iteration = 0) => valueText(recAt(r, path, iteration), r.inf);
expect(scoreAndLine(basic).join() === "-132,h8g7 e8d7", "example 1's score or line");
expect(scoreAndLine(mirrored).join() === "-132,a8b7 d8d7", "example 2's score or line");
expect(reports(deepening) === "depth 1 plays a1c3, score 145; depth 2 plays a1b2, score 127", "example 4's reports");
expect(scoreAndLine(level3)[1].startsWith("a1c3 ") && recAt(level3, "a1c3 d4c3").overlooked, "example 5's blunder");

const EX = [
  {
    r: basic, title: "Two plies: kings and a pawn",
    goal: "White moves, Black replies, and evaluate() scores the position after, in centipawns (a pawn is about 100) "
      + "for the side to move. Black is a pawn up, so every score is bad for White. What does White play, and "
      + "which positions does search() never need to look at?",
    predict: ["What does White play, and what is it worth?",
      "After h8g7, White is sure of something. What? So what window does Black\u2019s search(h8h7) get?",
      "Which of Black\u2019s replies are never looked at?"],
    answers: "h8g7, worth \u2212132; Black answers e8d7. After h8g7 White is sure of \u2212132, so h8h7 matters only if it "
      + "gives White more: White\u2019s window there is \u2212132..+\u221e, which is \u2212\u221e..132 in Black\u2019s own terms. Cutoffs: "
      + `${cutoffs(basic).join("; ")}. ${nodeCount(basic)}.`,
    notes: [
      ["search(root)", `Search.root() starts it: <code>search(pos, -INF, INF, 2, 0)</code> (${L("rootCall")}): `
        + "nothing known yet, 2 plies to search, at ply 0 (the root)."],
      ["Step 3, a leaf: evaluate() returns -129", `Draft 0, so Step 3 (${L("leaf")}): a leaf returns `
        + "<code>evaluate()</code> and no line. White is to move, so \u2212129 is White\u2019s: a pawn down. The window plays "
        + "no part at a leaf."],
      ["c6c5: score -(-129) = 129", `Back in Black\u2019s search(h8g7), Step 5 (${L("negate")}). Negamax: every score is `
        + "for the side to move, so Black negates the child\u2019s \u2212129: 129 for Black. It is the best so far (anything "
        + "beats \u2212INF) and above alpha, so Black keeps it and its line, c6c5."],
      ["e8d7: search(h8g7 e8d7)  window -inf..-129", "The next child\u2019s window is <code>-beta .. -max(alpha, "
        + `bestScore)</code> (${L("childCall")}) = \u2212(+\u221e)..\u2212max(\u2212\u221e, 129) = \u2212\u221e..\u2212129. For White after e8d7: `
        + "Black already has a reply that holds White to \u2212129, so \u2212129 or more here is more than Black will allow."],
      ["e8e7: score -(-132) = 132: not better than 132", "e8d7 gave Black 132, a new best. e8e7 ties it, and a tie "
        + `keeps the first move (the test is <code>score &gt; bestScore</code>, ${L("better")}).`],
      ["Step 6: returns 132, line e8d7; exact", `Black\u2019s loop is done; Step 6 (${L("ret")}) returns the best, 132, `
        + "and its line. 132 is inside Black\u2019s window, so it is exact: h8g7 is worth exactly \u2212132 to White."],
      ["h8g7: score -(132) = -132: best so far", "The root\u2019s Step 5: White now has \u2212132, and the line h8g7 e8d7. "
        + "Every later root move is searched with <code>max(alpha, bestScore)</code> = \u2212132 as its alpha."],
      ["h8h7: search(h8h7)  window -inf..132", "For Black, beta 132 means White has \u2212132 elsewhere: once Black finds "
        + "a reply worth 132 or more to Black, White will not play h8h7."],
      ["at least beta 132: CUT OFF", "Black\u2019s first reply gives Black 144 \u2265 beta 132: a cutoff, the <code>break</code> "
        + `at ${L("cut")}. h8h7 is worse for White than h8g7, whatever Black\u2019s other five replies are.`],
      ["Step 5, cut off: returns 144", "A cutoff returns a bound, not an exact score: Black gets at least 144, so White "
        + "at most \u2212144 (\u2264\u2212144 in the picture). White needs no more: it will not play h8h7 either way. h8g8 "
        + "goes the same way."],
    ],
    show: (r) => [[1, lineWith(r.text, "h8h7: score")], [lineWith(r.text, "Step 6: returns -132"), r.text.length]],
  },
  {
    r: mirrored, title: "The same position mirrored: best move second",
    goal: "Example 1\u2019s position mirrored left to right: the same game, so the same "
      + "answer. But moves are generated square by square, so White\u2019s best king move, first in example 1, is second "
      + "here. Does the work change?",
    predict: ["The score and the move?", `How many calls? (Example 1 made ${basic.iterations[0].nodes}.)`],
    answers: `Still \u2212132, now as ${scoreAndLine(mirrored)[1]}, the mirror of h8g7 e8d7. ${nodeCount(mirrored)}, where `
      + `example 1 made ${basic.iterations[0].nodes}: a8a7 costs all 6 of Black\u2019s replies, and a8b7 all 4. What `
      + "alpha-beta saves depends wholly on the order of the moves: it is why orderMoves() tries captures first, the "
      + "moves most likely to be best.",
    show: (r) => [[1, lineWith(r.text, "d8c7: score")], [lineWith(r.text, "Step 6: returns 147"), r.text.length]],
    notes: [
      ["a8a7: search(a8a7)", `Moves come in the order generated; orderMoves() (${L("orderMoves")}) only puts captures `
        + "first, and there are none. So a8a7 comes first, with the full window: every reply must be searched."],
      ["a8a7: score -(147) = -147: best so far", "White\u2019s first sure thing is \u2212147, worse than the \u2212132 example 1 "
        + "had at this point."],
      ["a8b7: search(a8b7)  window -inf..147", "With only \u2212147 in hand, White drops a8b7 only once Black finds a reply "
        + "worth 147 or more to Black. None is, so all 4 replies are searched, and a8b7 returns exactly \u2212132: a new best."],
      ["at least beta 132: CUT OFF", "Only now does a cutoff come: a8b8, as in example 1, is refuted by Black\u2019s first "
        + "reply."],
    ],
  },
  {
    r: threePly, title: "Three plies: cutoffs deep and shallow",
    show: (r) => [[1, lineWith(r.text, "g6f5: score")], [lineWith(r.text, "Step 6: returns -258, line g6f5"),
      lineWith(r.text, "f8e8: search") - 1], [lineWith(r.text, "h7g6: score"), r.text.length]],
    goal: "White, Black, White, then leaves with Black to move. Black\u2019s b-pawn runs; White\u2019s king can take g7 if "
      + "Black\u2019s king walks away. One cutoff two plies down, under h7g6; one just below the root, at h7h8. And a bound "
      + "the root finds reaches three plies down.",
    predict: ["At h7g6 b4b3 g6f5, evaluate() returns 258: whose score is it?",
      "At h7g6 f8e7, White\u2019s g6g7 takes the pawn, but Black has 258 from b4b3. What happens?",
      "After h7h8 b4b3 White has one move. Is its score exact?"],
    answers: "Black\u2019s: scores are for the side to move, so it is White\u2019s \u2212258. f8e7 is cut off after g6g7: White "
      + "would get \u2212156 there, more than the \u2212258 Black holds it to with b4b3, so Black plays b4b3 instead. No: "
      + "h8h7 does not beat alpha \u2212258, so h7h8 b4b3 returns \u2212288 as an upper bound. Cutoffs: "
      + `${cutoffs(threePly).join("; ")}. ${nodeCount(threePly)}.`,
    notes: [
      ["Step 3, a leaf: evaluate() returns 258", "At ply 3 Black is to move, so evaluate() scores for Black: 258 for "
        + "Black is White\u2019s \u2212258."],
      ["Step 6: returns -258, line g6f5;", "White after h7g6 b4b3 takes g6f5: \u2212258, its least bad."],
      ["f8e7: search(h7g6 f8e7)  window -inf..-258", "Black at h7g6 has 258 from b4b3. So White after f8e7 is told: "
        + "\u2212258 or more is no use, Black would play b4b3 instead. Beta \u2212258."],
      ["at least beta -258: CUT OFF", "White\u2019s first move, g6g7, takes the pawn: \u2212156 \u2265 \u2212258, cut off. The deep "
        + "cutoff, two plies below the root: White\u2019s other 4 moves are never searched. f8e8 and f8g8 go the same way."],
      ["h8h7: search(h7h8 b4b3 h8h7)  window -inf..258", "Watch alpha travel: the root\u2019s \u2212258 from h7g6 reaches "
        + "h8h7, three plies down, as Black\u2019s window \u2212\u221e..258."],
      ["best so far, but not above alpha -258: no line", "White\u2019s only move is its best so far but not above alpha "
        + `\u2212258, so no line is kept (the inner <code>if</code>, ${L("aboveAlpha")}).`],
      ["White gets at most that: no move beat alpha -258", "No move beat alpha: the node fails low, returning \u2212288 "
        + "as an upper bound (at most), with no line. \u2212288 is in fact exact, but under a narrow window search() cannot know."],
      ["at least beta 258: CUT OFF", "Back at h7h8, Black\u2019s first reply holds White to at most \u2212288, below \u2212258: "
        + "h7h8 is refuted. The shallow cutoff skips Black\u2019s 5 other replies."],
    ],
  },
  {
    r: deepening, title: "think(): iterative deepening",
    show: (r) => [[1, lineWith(r.text, "Step 2, a draw")],
      [lineWith(r.text, "think() reports depth 1"), lineWith(r.text, "search(root)", lineWith(r.text, "depth 2"))],
      [lineWith(r.text, "Step 6: returns -127"), lineWith(r.text, "a1c3: score -(198)")],
      [r.text.length - 2, r.text.length]],
    goal: "think() runs search() again and again, one ply deeper each time, and reports each finished depth. White\u2019s "
      + "bishop can take the pawn, or go to b2 or c3, where the pawn can take it.",
    predict: ["Depth 1 stops after White\u2019s move. Which move looks best?",
      "Depth 2 adds Black\u2019s replies. Which move is best now?", "think()\u2019s total count of calls?"],
    answers: `${reports(deepening)}. Depth 1 scores each move by evaluate() alone, so it cannot see d4c3 take the `
      + `bishop. Depth 2 does: a1c3 is worth ${value(deepening, "a1c3", 1)}. a1d4 is 0 at once: Step 2 (${L("draw")}) `
      + "scores it a draw, as king and bishop cannot mate. "
      + `${deepening.iterations.map((i) => i.nodes).join(" + ")} = ${deepening.iterations.reduce((s, i) => s + i.nodes, 0)}`
      + " calls: nothing carries over from depth 1 but its answer.",
    notes: [
      ["think(): level 10 seeing every move", `think() (${L("think")}): Step 1 checks for a legal move; Step 2 is `
        + "level 1\u2019s random move (not here); Step 3 picks the root moves this level overlooks (none) and the depth "
        + `limit; Step 4 (${L("thinkStep4")}) deepens: depth 1, then 2, \u2026`],
      ["Step 2, a draw: returns 0", "a1d4 takes the pawn: king and bishop against king cannot mate, so the rules call "
        + `it a draw, and Step 2 (${L("draw")}) returns 0 before looking at the draft.`],
      ["think() reports depth 1", "Depth 1: White\u2019s moves lead to leaves, scored by evaluate() (picture). a1c3 "
        + "looks best: evaluate() does not look at moves, so it cannot see the pawn take the bishop. report() calls "
        + "<code>io.onInfo</code>: in the UCI engine, the <code>info depth 1 \u2026 pv a1c3</code> line a GUI shows."],
      ["== Search.root(): depth 2", "Depth 2 starts again at the root, from scratch: pedagog keeps nothing of depth 1 "
        + "but its answer."],
      ["at least beta -127: CUT OFF", `Under a1c3, orderMoves() (${L("orderMoves")}) puts Black\u2019s capture d4c3 first: `
        + "White is a bishop down, and a1c3 is cut off at once."],
      ["think() reports depth 2", "Depth 2 replaces depth 1\u2019s answer: a1b2, worth 127."],
      ["think() returns: play a1b2", "The loop ends at the depth limit, and think() returns the deepest finished depth "
        + `with the total count. Had time run out during depth 2, <code>search.stopped</code> (${L("stopped")}) would `
        + "have thrown depth 2 away, and a1c3 would have been played."],
    ],
  },
  {
    r: level3, title: "A weaker level overlooks moves",
    show: (r) => [[1, lineWith(r.text, "f6g5: overlooked")], [lineWith(r.text, "Step 6: returns -127"),
      lineWith(r.text, "search(a1c3 f6e5)") + 2], [lineWith(r.text, "Step 6: returns -133"), r.text.length]],
    goal: "Weaker levels do not add noise to the scores: they overlook moves. Example 4\u2019s position, two plies, for a "
      + "level-3 player with seed 32 (the seed fixes its random choices, so every run is the same).",
    predict: [`It overlooks ${level3.records.filter((n) => n.overlooked).map((n) => n.path).join(", ")}. What does it `
      + "play, and what does it think the move is worth?", "What is that move really worth?"],
    answers: `a1c3, thinking it worth ${scoreAndLine(level3)[0]}; really ${value(deepening, "a1c3", 1)}, as d4c3 takes `
      + "the bishop (example 4), and a1b2 (127) was best.",
    notes: [
      ["f6f5: overlooked by the skill", `Below the root, seesMove() (${L("seesMove")}) decides, move by move, at random `
        + `with the level\u2019s vision. Step 4 skips an overlooked move: <code>if (this.overlooks(next, move, ply)) `
        + `continue;</code> (${L("skip")}), after counting it as legal, so a position whose moves are all overlooked is `
        + `not scored as mate: Step 6 evaluates it (${L("allOverlooked")}).`],
      ["d4c3: overlooked by the skill", "The capture that refutes a1c3 goes unseen."],
      ["a1c3: score -(-133) = 133: best so far", "So a1c3 looks worth 133: of the replies it sees, Black\u2019s best is "
        + "f6e5."],
      ["h8g8: overlooked by the skill", "At the root the overlooked moves were picked before the search: think()\u2019s "
        + `Step 3 calls overlookedRootMoves() (${L("rootOverlooks")}).`],
      ["Result:", "It plays a1c3, believing 133, and loses the bishop. The real search(), unchanged, makes a weak "
        + "player\u2019s mistake because it never sees some moves."],
    ],
  },
  {
    r: pawnEnding, title: "A king and pawn ending",
    goal: "White has 2 legal moves (Kb1 and Kd1: b2 and d2 touch Black\u2019s king, and the pawn is blocked), Black 4 "
      + "replies to each.",
    predict: ["Which root move is searched first, and with what window?",
      "Will alpha-beta save any calls? (Where does Black\u2019s best reply come in the move order?)"],
    answers: `c1b1, with \u2212\u221e..+\u221e. No: Black\u2019s best reply, c3d4, comes last both times, so the only cutoff is on the `
      + `last move: ${nodeCount(pawnEnding)}.`,
    notes: [
      ["c1b1: search(c1b1)", `Moves come in the order generated; orderMoves() (${L("orderMoves")}) would put captures `
        + "first, but there are none."],
      ["Step 3, a leaf: evaluate() returns 105", "At ply 2 White is to move, so evaluate() scores for White: 105."],
      ["c3d4: score -(75) = -75: best so far", "Black\u2019s best reply is Kd4, which leaves White 75 (Black\u2019s \u221275)."],
      ["c1d1: search(c1d1)  window -inf..-75", "Kd1 must now beat 75 for White."],
      ["at least beta -75: CUT OFF", "Kd4 again holds White to 75: a cutoff, on Black\u2019s last reply, so nothing is "
        + "saved. Kd1 is worth at most 75, a tie, and ties keep the first move: c1b1."],
    ],
  },
  {
    r: mate, title: "A back-rank mate", table: true,
    show: (r) => [[1, lineWith(r.text, "a1b1: search(a1b1)")],
      [lineWith(r.text, "Step 6: returns -495"), lineWith(r.text, "a1c1: score")],
      [lineWith(r.text, "a1a7: score"), lineWith(r.text, "g1f1: score")],
      [r.text.length - 1, r.text.length]],
    goal: `Mate in one: Ra8#. White has ${mate.records.filter((n) => n.path && !n.path.includes(" ") && !n.cut).length} `
      + `moves, and the trace is ${mate.text.length} lines; shown here are its start, one quick refutation, the mate and `
      + "what follows it. The table lists every root move.",
    predict: ["a1a8 is searched with draft 1, and Black has no legal reply. Which Step returns, with what score?",
      "Once the mate is found, how many calls does each later root move cost?"],
    answers: "Step 6: no legal move, so noLegalMoveScore(): \u2212MATE + ply = \u221232000 + 1 = \u221231999 for Black, mated at "
      + `ply 1. 2 each: the move and Black\u2019s first reply, which already holds White below a mate. ${nodeCount(mate)}.`,
    notes: [
      ["a1b1: search(a1b1)", "The first root move gets the full window, so all 8 of Black\u2019s replies are searched. "
        + "The best for Black leaves White 495."],
      ["a1c1: search(a1c1)  window -inf..-495", "Every later root move must beat 495 for White."],
      ["CUT OFF", "Black\u2019s second reply already holds White to 495: a cutoff, and six replies are skipped."],
      ["a1a8: search(a1a8)", "Ra8+. Draft 1, so not a leaf: the loop runs, but every Black move leaves the king in "
        + "check, so makeMove() returns null for each and none counts as legal."],
      ["Step 6, no legal move", `Step 6 (${L("noLegal")}) asks the rules. Chess\u2019s noLegalMoveScore() (`
        + `${L("mateScore")}) is \u2212MATE + ply when in check (mate), else 0 (stalemate): \u221232000 + 1.`],
      ["a1a8: score -(-31999", "For White +31999: a mate at ply 1. A mate nearer the root scores higher, so the "
        + "search prefers the fastest."],
      ["g1f1: search(g1f1)", "Now every other move must beat a mate: Black\u2019s first reply refutes each at once."],
      ["Result:", `${mate.tail[0].replace("Depth 2: ", "")} Try it with <code>--depth 1</code>: a1a8 is then a leaf, `
        + "evaluate() cannot see the mate, and White plays something else (Your turn, 6)."],
    ],
  },
];

// Every root move of `r`: its window and result for White, and the calls under it.
function rootTable(r) {
  const recs = r.records.filter((n) => n.iteration === 0 && !n.overlooked && !n.cut);
  const rows = recs.filter((n) => n.path && !n.path.includes(" ")).map((n) => {
    const calls = recs.filter((m) => m.path === n.path || m.path.startsWith(`${n.path} `)).length;
    const value = valueText(n, r.inf).replace("31999", "31999 mate");
    return `<tr><td>${escape(n.path)}</td><td>${windowText(n, r.inf)}</td><td>${value}</td><td>${calls}</td></tr>`;
  });
  const half = Math.ceil(rows.length / 2);
  const table = (part) => `<table class="roots"><tr><th>move</th><th>window</th><th>returned</th><th>calls</th></tr>`
    + `${part.join("")}</table>`;
  return `<div class="rootsbox"><div class="cap">Every root move, for White (\u2264: at most, a cutoff below it)</div>`
    + `<div class="two">${table(rows.slice(0, half))}${table(rows.slice(half))}</div></div>`;
}

// An example's page. The boards share a row with the first picture if it fits beside them, else with the Predict
// box; other pictures get a row each.
function examplePage(ex, k) {
  const { r } = ex;
  const multi = r.iterations.length > 1;
  const boards = (ex.boards ?? [r.fen]).map((fen) => boardSvg(fen));
  // Widths in px (the page is 720 wide): a board is 138, the 10pt gap 13, and the Predict box (190pt) 253. A
  // picture fits a width if its leaves get at least 39 each (treeSvg's width is 96 plus the leaves').
  const room = 720 - (BOARD_EXTRA + BOARD_SIZE + 11) * boards.length;
  const fits = (p, width) => (width - 96) / p.leaves >= 39;
  const pics = ex.table ? [] : r.iterations.map((it, i) => ({ i, it, leaves: layout(r, i).leaves }));
  const beside = pics.filter((p, j) => j === 0 && fits(p, room));
  const below = pics.filter((p) => !beside.includes(p));
  const svg = (p, maxWidth) => treeSvg(r, { iteration: p.i, maxWidth, title: multi ? `Depth ${p.it.depth}` : "" });
  // The Predict box joins the boards' row when nothing is beside them, or when the picture beside them is narrow.
  const narrow = room - 270;
  const predictBeside = !ex.table && (!beside.length || fits(beside[0], narrow));
  const pictureWidth = predictBeside ? narrow : room;
  const predict = `<div class="predict"><b>Predict first</b><ol>${ex.predict.map((q) => `<li>${q}</li>`).join("")}</ol></div>`;
  return `<section class="page ex">
<h1>${k + 1}. ${ex.title}</h1>
<div class="top"><div class="lead"><p>${ex.goal}</p><div class="cmd">${escape(r.command)}</div></div>${predictBeside ? "" : predict}</div>
<div class="pics">${boards.join("")}${ex.table ? rootTable(r) : ""}${beside.map((p) => svg(p, pictureWidth)).join("")}${predictBeside ? predict : ""}</div>
${below.map((p) => `<div class="pics">${svg(p, 720)}</div>`).join("\n")}
${traceHtml(r, ex.notes, ex.show?.(r))}
<div class="answers"><b>Answers.</b> ${ex.answers}</div>
</section>`;
}

/* ---- Page 1: how to read a trace and a picture --------------------- */

const legendRun = traced(["6K1/7p/7k/8/8/8/8/8 w - - 0 1", "--level 3 --seed 5"]);
const states = new Set(flatten(layout(legendRun, 0).tree).map((n) => `${n.state}${n.parentSeen ? "+" : ""}`));
for (const s of ["seen+", "gone+", "unseen+"]) if (!states.has(s)) throw new Error(`legend picture lacks ${s}`);

const anatomy = [
  ["h8h7: search(h8h7)  window", "A call of search(), indented one bar per ply. <i>h8h7:</i> the move that led "
    + "here; <i>search(h8h7)</i>, the position, named by the moves from the root; <i>window</i>, the alpha..beta it "
    + "got, in its own side\u2019s terms; <i>from</i>, how its parent made it from the parent\u2019s own window and best "
    + `score so far, <code>-beta .. -max(alpha, bestScore)</code> (${L("childCall")}); <i>draft</i>, the plies still `
    + "to search (0: a leaf); <i>ply</i>, the distance from the root."],
  ["Step 3, a leaf: evaluate() returns -144", "How a call returned, and from which Step of search(). Step 3: draft "
    + "0, so the static evaluation, with no line. Step 2 (a game already over) and Step 6 (no legal move) look alike."],
  ["at least beta 132: CUT OFF", "Back in the parent: its Step 5 for that child. Negate the child\u2019s score "
    + "(negamax: each score is for the side to move). Then three tests in order: better than the best so far "
    + `(${L("better")})? Above alpha, so keep its line (${L("aboveAlpha")})? At least beta, so cut off (${L("cut")})?`],
  ["Step 5, cut off: returns 144", "The call\u2019s return: the Step it left from, its score and line, and what the "
    + "score means: <i>exact</i> (inside the window), <i>at least</i> (a cutoff: a lower bound) or <i>at most</i> "
    + "(nothing beat alpha: an upper bound). A cutoff also lists the moves it left unsearched."],
];

const introPage = `<section class="page">
<h1>search() and think(): worked examples</h1>
<p class="sub">${EXAMPLES.length} runs of pedagog\u2019s own search() and think() on real positions, traced call by
call, each with the board, a picture, notes on the lines that matter, and questions to answer before reading the
trace. Everything here is computed from engine.ts when this document is built; line numbers are engine.ts\u2019s, as
in the book.</p>
<h2>The tool</h2>
<p><b>trace.js</b> runs engine.ts unchanged on a chess position (a FEN) and wraps search(), overlooks() and
Search.root() so that each call is written down as it happens: the window it got, how it returned, and what its
caller did with the score. The positions are small endgames, picked from thousands of random ones for short traces
that show each idea: two kings and a pawn or two give each side 2 to 8 moves, so a two-ply search is 10 to 20 calls.
Scores are centipawns (a pawn is about 100) for the side to move.</p>
<div class="cmd">${escape([
  `${TRACE_JS} examples                      the examples in this document`,
  `${TRACE_JS} "${basic.fen}"      or "startpos moves e2e4 e7e5"`,
  "    --depth N (default 2)   --think: depth 1, 2, ... N   --step: one line per Enter",
  "    --level L --seed S: a skill level 1-10, which overlooks moves at random",
].join("\n"))}</div>
<p><b>How to use these pages.</b> Answer the Predict questions from the board and the picture. Then cover the trace
with a sheet of paper and slide it down a line at a time, predicting each line before you see it (or run the command
with <code>--step</code>). A wrong guess points at a piece of search() to reread; the notes give its line.</p>
<h2>Reading a trace</h2>
<div class="anatomy">${anatomy.map(([find, html]) => {
  const n = lineWith(basic.text, find);
  return `<div class="trace">${lineHtml(n, basic.text[n - 1])}</div><p class="say">${html}</p>`;
}).join("")}</div>
<h2>Reading a picture</h2>
<div class="legend">${treeSvg(legendRun, { maxWidth: 330 })}
<div><ul>
<li>\u25b3 White to move, \u25bd Black; \u25a1 a call that searched no moves: a leaf (Step 3) or a finished game (Step 2).</li>
<li>The number in a node is what its search() returned, always for White; \u2265 and \u2264 mark bounds.</li>
<li>[\u03b1, \u03b2] beside a node: the window it got, for White (left out where there is no room).</li>
<li>The dark tag: the trace line where the node\u2019s call starts.</li>
<li>Thick edges: the line of best play (pv) the root returned.</li>
<li>Grey dashed, crossed //: moves cut off, never searched. A node\u2019s cut moves share one edge, labelled with the
move, or with how many.</li>
<li>Dotted, <i>unseen</i>: a move the skill overlooked.</li>
</ul><div class="cmd small">${escape(legendRun.command)}</div></div></div>
<h2>Four facts that explain every line</h2>
<ol class="facts">
<li><b>Negamax.</b> One function plays both sides: every score is for the side to move, and a parent negates its
child\u2019s. Black\u2019s 132 is White\u2019s \u2212132.</li>
<li><b>The window.</b> Alpha is what the side to move can already get by another route: it will not settle for less.
Beta is what its opponent can already get by another route: it will not be allowed more. Each child gets its
parent\u2019s window, flipped, and narrowed by the best score so far.</li>
<li><b>Exact or bound.</b> A score inside the window is exact. A cutoff returns a lower bound (at least); a node where
nothing beat alpha, an upper bound (at most). Either way the parent learns all it needs: it will not pick that
move.</li>
<li><b>The cutoff.</b> Once a move scores beta or more, the opponent, who has beta elsewhere, will never let the game
reach this position: the other moves cannot matter, and the loop breaks.</li>
</ol>
</section>`;

const codePage = `<section class="page codepage">
<h1>For reference: search(), and think()\u2019s loop</h1>
<p class="sub">The Steps in the traces are these Step comments. Keep this page beside the examples.</p>
${listing(searchBlock.start, searchBlock.end, new Map(), null)}
<h2>think(), Step 4: iterative deepening</h2>
${listing(ln("// Step 4. Iterative deepening", thinkBlock.start), thinkBlock.end, new Map(), null)}
</section>`;

/* ---- Your turn ------------------------------------------------------ */

// Small real positions, White to move, found by searching random few-piece positions for short traces that
// show each idea.
const POS = {
  basic: "k1K5/8/2p5/8/8/8/8/8 w - - 0 1",
  capture: "5k2/7K/6p1/8/8/8/8/8 w - - 0 1",
  pawn: "5k1K/8/8/8/8/4P3/8/8 w - - 0 1",
  mateOrPawn: "k1K5/p7/1P6/8/1P6/8/8/8 w - - 0 1",
};
const ex = (fen, extra) => ({ fen, r: traced([fen, extra]) });
const ex1 = ex(POS.basic, "--depth 2");
const ex2 = ex(POS.capture, "--depth 2");
const ex3 = ex(POS.pawn, "--depth 3");
const ex4 = ex(POS.mateOrPawn, "--depth 2 --think");
const ex5 = ex(POS.mateOrPawn, "--depth 2 --level 3 --seed 2");
const ex6 = ex(mate.fen, "--depth 1");

const rootMoves = (r, iteration = 0) => r.records.filter((n) => n.iteration === iteration && n.path && !n.path.includes(" ") && !n.cut);

const ex2Answer = (() => {
  const [first, ...rest] = rootMoves(ex2.r).filter((n) => !n.overlooked);
  expect(first.path === "h7g6", "exercise 2 no longer searches the capture h7g6 first");
  return `${first.path}, the capture: orderMoves() (${L("orderMoves")}) tries captures first. It leaves bare kings, `
    + `worth ${valueText(first, ex2.r.inf)}. Then ${rest.map((n) => n.path).join(" and ")} must beat 0, and Black\u2019s first `
    + `reply to each (a king move, still a pawn up) refutes it: cutoffs ${cutoffs(ex2.r).join("; ")}. `
    + `${nodeCount(ex2.r)}.`;
})();
const ex4Answer = (() => {
  const depth1 = rootMoves(ex4.r, 0).map((n) => `${n.path} ${valueText(n, ex4.r.inf)}`).join(", ");
  return `${reports(ex4.r)}. Depth 1 sees only evaluate() after each move (${depth1}): b6a7 wins a pawn, and b6b7 is `
    + "a leaf, so nobody asks whether Black can move. At depth 2 b6b7 is searched with draft 1: Black has no legal "
    + `move, and Step 6 scores it mate (${L("noLegal")}).`;
})();
const ex5Answer = (() => {
  const [score, line] = scoreAndLine(ex5.r);
  const overlooked = ex5.r.records.filter((n) => n.overlooked).map((n) => n.path);
  expect(overlooked.includes("b6b7"), "exercise 5 no longer overlooks b6b7");
  return `It overlooks ${overlooked.join(", ")}: the mate. It plays ${line.split(" ")[0]}, thinking it worth ${score} `
    + "(a pawn up), which is right for that move; but b6b7 mates (exercise 4). It never sees the move at all.";
})();
const ex6Answer = (() => {
  const [score, line] = scoreAndLine(ex6.r);
  const a8 = ex6.r.records.find((n) => n.path === "a1a8");
  return `It plays ${line} (${score}). At depth 1, a1a8 is a leaf and evaluate() gives it ${valueText(a8, ex6.r.inf)}: `
    + "evaluate() does not look at moves, so it cannot know Black has none. Seeing a mate takes the ply after it.";
})();

const EXERCISES = [
  [ex1, "Kings and a black pawn, two plies. Score and line? Which root moves are cut off, and what do the cutoffs skip? "
    + "How many calls?",
    `${scoreAndLine(ex1.r).join(", line ")} (Black is a pawn up). Cutoffs ${cutoffs(ex1.r).join("; ")}. ${nodeCount(ex1.r)}.`],
  [ex2, "White can take the pawn. Which root move does search() try first, and why? Why so few calls?", ex2Answer],
  [ex3, "Three plies: White, Black, White. Score and line? Where are the cutoffs (one ply down, two plies down), and "
    + "what do they skip?",
    `${scoreAndLine(ex3.r).join(", line ")}. Cutoffs ${cutoffs(ex3.r).join("; ")}. ${nodeCount(ex3.r)}.`],
  [ex4, "Through think(): what does each depth play, and why do they differ?", ex4Answer],
  [ex5, "The same position for a level-3 player (seed 2). Which moves does it overlook? What does it play, and what "
    + "does it think the move is worth?", ex5Answer],
  [ex6, "Example 7\u2019s position searched one ply deep. What does White play, and why not a1a8?", ex6Answer],
  [{ fen: POS.pawn, r: { command: `${ex3.r.command} --step` } }, "Run exercise 3 with --step, predicting every line "
    + "before pressing Enter. Each line you get wrong points at a piece of search() to reread.", "Your own."],
];

const yourTurnPage = `<section class="page">
<h1>Your turn</h1>
<p class="sub">Real positions, White to move. Predict, then check with trace.js (add <code>--step</code> to go a line
at a time). Answers on the next page, computed by the same runs.</p>
<ol class="exercises">${EXERCISES.map(([{ fen, r }, q]) => `<li class="exrow">${boardSvg(fen, 96)}<div>`
  + `<div class="cmd">${escape(r.command)}</div>${q}</div></li>`).join("")}</ol>
</section>
<section class="page">
<h1>Answers</h1>
<ol class="exercises">${EXERCISES.map(([, , a]) => `<li>${a}</li>`).join("")}</ol>
</section>`;
/* ---- evaluate() by hand ---------------------------------------------- */

// Positions from the exercises and their trees: `spec` for --eval, and the question.
const ex3Line = scoreAndLine(ex3.r)[1];
const ex4Depth1 = Object.fromEntries(rootMoves(ex4.r, 0).map((n) => [n.path, n]));
const atFen = (fen, moves) => `fen ${fen} moves ${moves}`;
const handEvals = [
  [POS.basic, "Exercise 1\u2019s position: kings and a pawn, so the phase is 0 and only the endgame sum counts. What "
    + "does evaluate() return? (Mirror the black pawn: c6 scores like a white pawn on c3, negated.)"],
  [atFen(POS.mateOrPawn, "b6b7"), `Exercise 4, depth 1, after b6b7. Black is to move. What does evaluate() return? `
    + `Depth 1 scores b6a7 ${valueText(ex4Depth1.b6a7, ex4.r.inf)} for White and b6b7 `
    + `${valueText(ex4Depth1.b6b7, ex4.r.inf)}: where does the difference come from?`],
  [atFen(POS.pawn, ex3Line), `Exercise 3\u2019s best line, ${ex3Line}: the leaf at ply 3. Who is to move, what does `
    + `evaluate() return, and how does it become the root\u2019s ${scoreAndLine(ex3.r)[0]}?`],
  [atFen(mate.fen, "a1a8"), "Exercise 6 after a1a8 (mate, but evaluate() does not know). A rook: the phase is 2, so "
    + "blend the middlegame and endgame sums. Cross out the mirror pairs first. What does evaluate() return?"],
].map(([spec, question]) => ({ spec, question, e: evaluation(spec) }));
expect(handEvals[1].e.score === ex4Depth1.b6b7.score, "exercise 4's b6b7 leaf score changed");
expect(handEvals[2].e.score === Number(scoreAndLine(ex3.r)[0]) * (handEvals[2].e.whiteToMove ? 1 : -1),
  "exercise 3's best line no longer ends at the root score");

const N = (v) => numText(v, Infinity);
const D = (x) => x < 0 ? `\u2212${(-x).toFixed(2)}` : x.toFixed(2);
// blendText() (trace.js) with a real minus and times sign.
const blendDoc = (e) => blendText(e, N, D).replace(/ - /g, " \u2212 ").replace(/ \* /g, " \u00d7 ");
const crossedOut = (e) => e.pieces.filter((p) => p.white && p.mirror)
  .map((p) => `${p.name}${p.square}\u2013${p.name.toLowerCase()}${p.mirror}`);
const handAnswers = [
  (e) => `Endgame sum ${N(e.eg)}; White is to move, so ${N(e.score)}: a pawn down.`,
  (e) => {
    const pawn = -e.pieces.find((p) => p.name === "p").eg[0], diff = -ex4Depth1.b6a7.score - e.white;
    expect(diff === pawn, "exercise 4's b6a7 no longer scores a pawn more than b6b7");
    return `For White ${N(e.white)}; Black is to move, so ${N(e.score)}, and the root negates it back. b6a7 scores `
      + `${diff} more: it takes the a7 pawn (${pawn} in the endgame), and a white pawn on a7 earns the same bonus as on b7.`;
  },
  (e) => `${e.whiteToMove ? "White" : "Black"} is to move at ply 3, so evaluate() gives ${N(e.score)}. Each ply up `
    + `negates it: ${N(-e.score)} at ply 2, ${N(e.score)} at ply 1, ${N(-e.score)} at the root: White\u2019s ${N(e.white)}.`,
  (e) => {
    const left = e.pieces.filter((p) => !p.mirror);
    expect(left.length === 1 && left[0].name === "R", "exercise 6 after a1a8 is no longer the rook alone");
    return `Crossed out: ${crossedOut(e).join(", ")}. The rook on a8 is left: middlegame ${N(e.mg)}, endgame `
      + `${N(e.eg)}. Blend: ${blendDoc(e)}; for Black, ${N(e.score)}. A rook up, as material goes; the mate is `
      + `search()\u2019s to find.`;
  },
];

// psqBonus()'s `centre` for (f, r): 0 on the edge to 3 in the middle.
const centreOf = (f, r) => 3 - Math.floor((Math.max(Math.abs(2 * f - 7), Math.abs(2 * r - 7)) - 1) / 2);
const signed = (v) => v > 0 ? `+${v}` : N(v);
const TYPE_NAME = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };

/* Worked by hand, the way you would on paper: for each piece left after crossing out mirror pairs, the square it
   scores as (a black piece's rank mirrored), (f, r), and psqBonus()'s formula with the numbers in, negated for
   Black. The bonuses are worked here from the formulas and checked against the engine's. */
function workedRow(p) {
  const white = p.white, type = p.name.toUpperCase();
  const f = p.square.charCodeAt(0) - 97, rank = Number(p.square[1]), r = white ? rank - 1 : 8 - rank;
  const grid = centreOf(f, r) - 2;
  const [mg, mgText, eg, egText] = (() => {
    switch (type) {
      case "K": {
        const shelter = f <= 2 || f >= 5 ? 20 : -10;
        return [-Math.min(r, 3) * 25 + shelter, `\u2212${Math.min(r, 3)}\u00b725 ${shelter < 0 ? "\u2212 10" : "+ 20"} `
          + `(shelter)`, 15 * grid, `15\u00b7${grid < 0 ? `(${N(grid)})` : grid} (grid)`];
      }
      case "P": {
        const centrePawn = (f === 3 || f === 4) && (r === 3 || r === 4);
        return [(r - 1) * 3 + (centrePawn ? 15 : 0), `(${r} \u2212 1)\u00b73${centrePawn ? " + 15 (centre pawn)" : ""}`,
          (r - 1) * 12, `(${r} \u2212 1)\u00b712`];
      }
      case "R": {
        const seventh = r === 6 ? 15 : 0, de = f === 3 || f === 4 ? 5 : 0;
        const why = [de && "5 (d/e file)", seventh && "15 (7th rank)"].filter(Boolean);
        return [de + seventh, why.join(" + ") || "0 (not d/e file, not 7th)", seventh,
          seventh ? "15 (7th rank)" : "0 (not 7th)"];
      }
      default: throw new Error(`workedRow() has no formula for ${type}`);
    }
  })();
  const sign = white ? 1 : -1;
  expect(sign * mg === p.mg[1] && sign * eg === p.eg[1], `psqBonus() changed for ${p.name} ${p.square}`);
  return `<tr><td>${white ? "White" : "Black"} ${TYPE_NAME[type]} ${p.square}</td>`
    + `<td>${p.square[0]}${r + 1}${white ? "" : " (mirrored)"}</td><td>(${f}, ${r})</td>`
    + `<td>${mgText} = ${N(mg)}</td><td>${egText} = ${N(eg)}</td>`
    + `<td>${N(sign * mg)}</td><td>${N(sign * eg)}</td></tr>`;
}

// Who has extra material, by type, once same-type pieces pair off: "White has a rook more".
function materialText(e) {
  const count = (name) => e.pieces.filter((p) => p.name === name).length;
  const extra = "QRBNP".split("").map((t) => [t, count(t) - count(t.toLowerCase())]).filter(([, n]) => n);
  return extra.length ? extra.map(([t, n]) => `${n > 0 ? "White" : "Black"} has `
    + `${Math.abs(n) === 1 ? `a ${TYPE_NAME[t]}` : `${Math.abs(n)} ${TYPE_NAME[t]}s`} more`).join(", ") : "even";
}

function workedExample({ spec, title, intro, e }) {
  const pairs = crossedOut(e), left = e.pieces.filter((p) => !p.mirror);
  const sumOf = (list, key, i) => list.reduce((s, p) => s + p[key][i], 0);
  const material = [sumOf(e.pieces, "mg", 0), sumOf(e.pieces, "eg", 0)];
  expect(material[0] + sumOf(left, "mg", 1) === e.mg && material[1] + sumOf(left, "eg", 1) === e.eg,
    `the shortcuts no longer add up for ${spec}`);
  const phasePieces = e.pieces.filter((p) => p.phase);
  const steps = [
    `<b>Cross out mirror pairs.</b> ${pairs.length ? `${pairs.join(", ")}: each pair cancels.`
      : "None here: no piece has its mirror image on the board."}`,
    `<b>Material.</b> ${materialText(e)}: ${N(material[0])} middlegame, ${N(material[1])} endgame.`,
    `<b>Bonuses.</b> One row for each piece left; Black\u2019s count negative.`,
    `<b>Sums.</b> Middlegame ${N(e.mg)}, endgame ${N(e.eg)}: the last two columns added up.`,
    `<b>Blend.</b> The phase is ${phasePieces.length ? `${phasePieces.map((p) => `${p.name} ${p.phase}`).join(" + ")} = `
      + `${e.phase}` : "0 (kings and pawns weigh 0)"}. ${blendDoc(e)}, for White.`,
    `<b>Side to move.</b> ${e.whiteToMove ? "White, so as is" : "Black, so negated"}: evaluate() returns `
      + `<b>${N(e.score)}</b>.`,
  ];
  return `<div class="worked"><h2>${title}</h2><div class="exrow">${boardSvg(e.fen, 96)}<div>${intro}`
    + `<div class="cmd">${escape(`${TRACE_JS} "${spec}" --eval`)}</div><ol>${steps.map((s) => `<li>${s}</li>`).join("")}`
    + `</ol></div></div><table class="work"><tr><th>piece</th><th>scores as White on</th><th>(f, r)</th>`
    + `<th>middlegame bonus</th><th>endgame bonus</th><th>middlegame</th><th>endgame</th></tr>`
    + (pairs.length ? `<tr><td colspan="5">Mirror pairs: <s>${pairs.join(", ")}</s></td><td>0</td><td>0</td></tr>` : "")
    + `<tr><td colspan="5">Material: ${materialText(e)}</td><td>${N(material[0])}</td><td>${N(material[1])}</td></tr>`
    + `${left.map(workedRow).join("")}<tr class="sum"><td colspan="5">sums</td><td>${N(e.mg)}</td>`
    + `<td>${N(e.eg)}</td></tr></table></div>`;
}

const ex1Line = scoreAndLine(ex1.r)[1];
expect(rootMoves(ex6.r).some((n) => n.path === "a1a7"), "exercise 6 no longer searches a1a7");
const worked = [
  { spec: atFen(POS.basic, ex1Line), title: `Worked: exercise 1 after ${ex1Line}`,
    intro: "The end of exercise 1\u2019s best line: kings and a pawn, White to move. With no other pieces only the "
      + "endgame column will count, but the table fills in both, as evaluate() does." },
  { spec: atFen(mate.fen, "a1a7"), title: "Worked: exercise 6 after a1a7",
    intro: "One of White\u2019s moves in exercise 6: the rook to the 7th rank, Black to move. The rook gives the phase "
      + "a weight, so the two sums are blended." },
].map((w) => ({ ...w, e: evaluation(w.spec) }));
expect(worked[0].e.score === Number(scoreAndLine(ex1.r)[0]), "exercise 1's best line no longer ends at its score");

// centre − 2 for each square, as a grid: psqBonus()'s `centre` shifted so the weights multiply it directly.
function centreGridSvg(sq = 18) {
  const left = 10, out = [];
  for (let rank = 7; rank >= 0; rank--) for (let f = 0; f < 8; f++) {
    const centre = centreOf(f, rank), x = left + f * sq, y = (7 - rank) * sq;
    out.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" fill="${["#fff", "#eee", "#d4d4d4", "#b9b9b9"][centre]}" `
      + `stroke="#999" stroke-width="0.5"/>`, svgText(x + sq / 2, y + sq / 2 + 3, signed(centre - 2), `font-size="8.5" text-anchor="middle"`));
  }
  for (let i = 0; i < 8; i++) {
    out.push(svgText(left + (i + 0.5) * sq, 8 * sq + 9, "abcdefgh"[i], `font-size="7.5" text-anchor="middle"`));
    out.push(svgText(4, (i + 0.5) * sq + 3, String(8 - i), `font-size="7.5" text-anchor="middle"`));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${left + 8 * sq + 2}" height="${8 * sq + 12}" `
    + `font-family="Georgia, serif">${out.join("")}</svg>`;
}

// Every square: its name, psqBonus()'s (f, r), and engine.ts's Square (0x88: rank * 16 + file) in hex and decimal.
const squareLine = ln("type Square = number;");
const cheatSheet = (() => {
  const rows = [7, 6, 5, 4, 3, 2, 1, 0].map((r) => `<tr><th>${r + 1}</th>${[0, 1, 2, 3, 4, 5, 6, 7].map((f) => {
    const sq = r * 16 + f;
    return `<td class="${(r + f) % 2 ? "light" : "dark"}"><b>${"abcdefgh"[f]}${r + 1}</b> <span class="m">(${f},${r})</span><br>`
      + `<span class="m">0x${sq.toString(16).padStart(2, "0")} \u00b7 ${sq}</span></td>`;
  }).join("")}</tr>`).join("");
  return `<div class="cheat"><h2>Cheat sheet: every square</h2>
<p>Each square: its name, then (f, r) (psqBonus(); for a black piece use the mirrored square, same file, rank
9 \u2212 rank), then engine.ts\u2019s Square (line ${squareLine}), rank\u00b716 + file, in hex and decimal. The hex
digits look reversed, r then f, because it is a number, not a pair: rank is multiplied by 16, so it is the high
digit, as tens come before units (e4: (4, 3), 0x34).</p>
<table class="squares">${rows}<tr><th></th>${"abcdefgh".split("").map((c) => `<th>${c}</th>`).join("")}</tr></table></div>`;
})();

const evalCode = [ln("const MG_VALUE"), ln("/* psqBonus() for every piece") - 2,
  ln("function evaluate("), ln("return pos.sideToMove === WHITE ? score : -score;") + 1];
const evalPage = `<section class="page">
<h1>evaluate() by hand</h1>
<p class="sub">Every leaf in the traces is a call to evaluate() (line ${evalCode[2]}), and it is small enough to do by
hand: each piece\u2019s value plus a bonus for its square, summed white minus black, once for the middlegame and once
for the endgame, then blended by the phase (how much material is left). Two worked examples follow, then exercises; check
yourself with <code>--eval</code>, which prints the sum piece by piece.</p>
<div class="evalrules"><b>Reading psqBonus().</b> (f, r) count from 0: file a is 0, rank 1 is 0. A black piece scores
as a white piece on the mirrored rank (rank 8 as rank 1, 7 as 2, \u2026), negated. <code>centre</code> is 0 on the edge
squares, then 1 and 2 ring by ring, and 3 on d4, e4, d5, e5; the grid below gives centre \u2212 2, the form the
shortcuts (next page) use. The phase sums PHASE_WEIGHT: kings and pawns give 0, so
the score is the endgame sum alone. The score is for the side to move: negate it when Black is to move.</div>
${listing(evalCode[0], evalCode[1], new Map(), null)}${listing(evalCode[2], evalCode[3], new Map(), null)}
<div class="centregrid">${centreGridSvg()}<p><b>centre \u2212 2, square by square</b> (centre is line
${ln("const centre = 3 - Math.floor")}): \u22122 on the edge, +1 in the middle. A bonus written as centre\u00b7w \u2212 2w
is w\u00b7(centre \u2212 2): read the grid and multiply. A king\u2019s endgame bonus, centre\u00b715 \u2212 30, is
15\u00b7(centre \u2212 2): \u221230 on the edge, +15 in the middle, so in an ending the king is pulled to the centre.
Black\u2019s squares: mirror the rank first (the grid is the same either way).</p></div>
</section>
<section class="page">
<h1>evaluate() by hand: two worked examples</h1>
<p class="sub">Positions from the exercises\u2019 trees, worked the way you would on paper, line by line of psqBonus()
and evaluate() (previous page). Every number here is checked against the engine as the doc is built.</p>
<div class="evalrules shortcuts"><b>Four shortcuts.</b> Each gives evaluate()\u2019s exact number with less arithmetic.
<ol>
<li><b>Cross out mirror pairs.</b> A white and a black piece of the same type on mirror squares (same file, rank
1\u20138, 2\u20137, \u2026) score exactly opposite, so together they add 0.</li>
<li><b>Material: only the difference.</b> Pieces of the same type pair off; only one side\u2019s extra pieces count
(MG_VALUE, EG_VALUE).</li>
<li><b>Bonuses: weight \u00d7 (centre \u2212 2)</b>, read off the grid: knight 12, bishop 6, queen 3 (middlegame) and 5
(endgame), king 15 (endgame). A knight or bishop on rank 1 adds \u221210 in the middlegame. Pawns, rooks and the
king\u2019s middlegame bonus follow their own lines of psqBonus().</li>
<li><b>Blend: eg + (mg \u2212 eg) \u00d7 t/24</b>, where t is the phase (at most 24). It is the same number as
evaluate()\u2019s (mg\u00b7t + eg\u00b7(24 \u2212 t))/24, with one multiplication. Reduce t/24 first (2/24 = 1/12,
6/24 = 1/4), then truncate the total toward 0. If t is 0, the result is just eg.</li>
</ol></div>
${worked.map(workedExample).join("")}
</section>
<section class="page">
<h1>Your turn: evaluate() by hand</h1>
<p class="sub">Positions from the exercises and their trees. Use the code at the start of \u201cevaluate() by hand\u201d, the worked examples, and the
cheat sheet below; the command checks your sum.</p>
<ol class="exercises">${handEvals.map(({ spec, question, e }) => `<li class="exrow">${boardSvg(e.fen, 96)}<div>`
  + `<div class="cmd">${escape(`${TRACE_JS} "${spec}" --eval`)}</div>${question}</div></li>`).join("")}</ol>
${cheatSheet}
</section>
<section class="page">
<h1>Answers: evaluate() by hand</h1>
<ol class="exercises">${handEvals.map(({ e }, i) => `<li>${handAnswers[i](e)}`
  + `<div class="cmd small">${escape(evaluationText(e).join("\n"))}</div></li>`).join("")}</ol>
</section>`;

/* ---- The document --------------------------------------------------- */

const css = `${BASE_CSS}${LISTING_CSS}
@page { margin: 0.36in 0.5in; }
.cmd { font: 7.6pt/1.3 Consolas, "Cascadia Mono", monospace; background: #efefef; border-left: 2pt solid #333;
  padding: 2pt 5pt; margin: 3pt 0 5pt; white-space: pre-wrap; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.cmd.small { font-size: 6.8pt; }
.top { display: flex; gap: 12pt; align-items: flex-start; }
.lead { flex: 1 1 auto; }
.lead p { margin-bottom: 3pt; }
.predict { flex: 0 0 205pt; border: 1pt solid #000; padding: 3pt 6pt; font-size: 8.5pt; }
.predict ol { margin: 2pt 0 0; padding-left: 13pt; }
.boardrow { display: flex; gap: 10pt; align-items: flex-start; }
.pics { display: flex; gap: 10pt; align-items: flex-start; margin: 2pt 0 4pt; }
.pics > svg, .legend > svg { flex: none; }
.pics .predict { flex: 0 0 190pt; margin-left: auto; }
.trace { font: 7.3pt/1.18 Consolas, "Cascadia Mono", monospace; }
.ex .trace { margin-top: 5pt; }
.tl { white-space: pre-wrap; }
.tl .n { color: #777; }
.tl .g { color: #aaa; }
.tl.hit { background: #dcdcdc; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.note { font: 8pt/1.22 Georgia, serif; background: #f4f4f4; border-left: 2.2pt solid #000; padding: 1pt 5pt;
  margin: 1pt 0 2pt; break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.gap { font: 7.3pt Consolas, monospace; color: #666; padding: 1pt 0 1pt 4ch; font-style: italic; }
.answers { font-size: 8.6pt; border-top: 0.8pt solid #000; margin-top: 5pt; padding-top: 3pt; break-inside: avoid; }
.anatomy .trace { margin-top: 3pt; }
.anatomy .say { margin: 0 0 3pt 4ch; font-size: 8.8pt; }
.legend { display: flex; gap: 12pt; align-items: flex-start; }
.legend ul { margin: 0; padding-left: 12pt; font-size: 8.8pt; }
.facts { margin: 0; padding-left: 14pt; }
.facts li { margin-bottom: 2pt; }
.rootsbox .cap { font-size: 7.8pt; font-style: italic; margin-bottom: 1pt; }
.two { display: flex; gap: 8pt; }
table.roots { border-collapse: collapse; font: 7pt/1.2 Consolas, monospace; }
table.roots th { font: italic 7.2pt Georgia, serif; text-align: left; border-bottom: 0.6pt solid #000; padding: 0 4pt 0 0; }
table.roots td { padding: 0 6pt 0 0; white-space: nowrap; }
.codepage table.listing { font-size: 7pt; }
.codepage table.listing td.tags { width: 0; padding: 0; }
.codepage h2 { margin-top: 6pt; }
.exercises { padding-left: 16pt; }
.exercises li { margin-bottom: 7pt; }
.exrow { display: flex; gap: 10pt; align-items: flex-start; break-inside: avoid; counter-increment: ex; }
.exrow::before { content: counter(ex) "."; flex: none; width: 12pt; margin-left: -16pt; margin-right: -6pt; }
.exrow > svg { flex: none; }
.exrow > div { flex: 1 1 auto; }
ol.exercises:has(.exrow) { list-style: none; counter-reset: ex; }
.evalrules { font-size: 9pt; line-height: 1.3; margin: 2pt 0 4pt; }
.centregrid { display: flex; gap: 10pt; align-items: center; margin-top: 8pt; font-size: 9pt; line-height: 1.3; }
.centregrid > svg { flex: none; }
.worked { margin-top: 8pt; }
.worked h2 { margin: 0 0 4pt; }
.worked .exrow { counter-increment: none; }
.worked .exrow::before { content: none; }
.worked ol { margin: 2pt 0 0; padding-left: 14pt; font-size: 9pt; line-height: 1.3; }
table.work { border-collapse: collapse; width: 100%; margin-top: 5pt; font-size: 8pt; line-height: 1.25; }
table.work th, table.work td { border: 0.6pt solid #888; padding: 1.5pt 3pt; text-align: left; vertical-align: top; }
table.work th { font-weight: bold; background: #eee; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table.work tr.sum td { font-weight: bold; }
table.work td:nth-child(-n+3) { white-space: nowrap; }
table.work td[colspan] { white-space: normal; }
.shortcuts ol { margin: 2pt 0 0; padding-left: 14pt; }
.shortcuts li { margin-bottom: 1pt; }
.cheat { margin-top: 10pt; border-top: 0.8pt solid #888; padding-top: 4pt; font-size: 9pt; line-height: 1.3; }
.cheat h2 { margin: 0 0 3pt; }
.cheat p { margin: 0 0 4pt; }
table.squares { border-collapse: collapse; width: 100%; font-size: 7.5pt; line-height: 1.2; }
table.squares td { border: 0.6pt solid #888; padding: 1.5pt 3pt; text-align: center; white-space: nowrap; }
table.squares td.dark { background: #e6e6e6; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table.squares th { font-weight: normal; padding: 0 3pt; }
table.squares .m { font-family: Consolas, "Cascadia Mono", monospace; font-size: 7pt; }
`;

export const examplesDoc = { css, body: `${introPage}${codePage}${EX.map(examplePage).join("")}${yourTurnPage}${evalPage}` };

if (import.meta.main) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>search() and think(): worked examples</title>
<style>${css}</style></head><body>${examplesDoc.body}</body></html>`;
  const out = resolve(import.meta.dir, "examples-letter.pdf");
  printPdf(html, out);
  console.log(`wrote ${out}`);
}
