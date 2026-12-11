// A reading aid for the two hardest functions in engine.ts, think() and Search.search():
//   bun extra/variants/search-think/explain.js     writes search-think-letter.pdf beside this file
// Page 1 is search(), page 2 think(), each with its Step comments highlighted, every code line tagged with why
// it is there, and the steps retold in plain words. Page 3 is the chain of callers from start-up down to search().
// All code is read from engine.ts when the PDF is built; a tagged line or anchor that is no longer there is an error.
import { resolve } from "node:path";
import { BASE_CSS, block, codeHtml, commentLines, engineLines, escape, lineOf, printPdf } from "./common.js";

const lines = engineLines();

// Why a line is there. A line of plain minimax is M; the rest is what a real engine adds to it.
export const TAGS = {
  M: ["Minimax", "the idea itself: the best of the negated replies"],
  A: ["Alpha-beta", "speed only: skips moves that cannot change the answer"],
  R: ["Rules", "the game says which moves are legal and when it is over"],
  S: ["Skill", "the deliberate weakness of the lower levels"],
  L: ["Limits", "stop in time: depth, node and time limits, stop requests"],
  U: ["Report", "tell the GUI what was found"],
};

// [text the line contains, its tags], in the order the lines appear. Each entry is used once.
const SEARCH_TAGS = [
  ["const { rules } = pos;", "R"],
  ["if (this.countNodeAndCheckStop()) return STOPPED;", "L"],
  ["if (ply > 0) {", "R"],
  ["const end = rules.endScore(pos, ply);", "R"],
  ["if (end !== null) return", "R"],
  ["if (rules.isDraw(pos)) return", "R"],
  ["const atLeaf = draft === 0 || ply >= MAX_PLY - 1;", "ML"],
  ["if (atLeaf) return", "M"],
  ["let bestScore = -INF, pv = NO_LINE;", "M"],
  ["let legalMoveCount = 0;", "R"],
  ["for (const move of orderMoves(pos, rules.generateMoves(pos))) {", "MA"],
  ["const next = rules.makeMove(pos, move);", "M"],
  ["if (next === null) continue;", "R"],
  ["legalMoveCount++;", "R"],
  ["if (this.overlooks(next, move, ply)) continue;", "S"],
  ["const child = this.search(next, -beta, -Math.max(alpha, bestScore),", "MA"],
  ["draft - 1, ply + 1);", "M"],
  ["if (this.stopped) return STOPPED;", "L"],
  ["const score = -child.score;", "M"],
  ["if (score > bestScore) {", "M"],
  ["bestScore = score;", "M"],
  ["if (score > alpha) {", "A"],
  ["pv = [move, ...child.pv];", "M"],
  ["if (score >= beta) break;", "A"],
  ["if (legalMoveCount === 0)", "R"],
  ["return { score: rules.noLegalMoveScore(pos, ply), pv: NO_LINE };", "R"],
  ["const overlookedAll = bestScore === -INF;", "S"],
  ["if (overlookedAll)", "S"],
  ["return { score: rules.evaluate(pos), pv: NO_LINE };", "S"],
  ["return { score: bestScore, pv };", "M"],
];

const THINK_TAGS = [
  ["const startTime = io.now();", "L"],
  ["const rootMoves = legalMoves(pos);", "R"],
  ["if (rootMoves.length === 0)", "R"],
  ["return {", "R"],
  ["bestMove: NO_MOVE, depth: 0, score: 0, nodes: 0, elapsed: 0,", "R"],
  ["pv: NO_LINE,", "R"],
  ["};", "R"],
  ["if (skill.level === 1) {", "S"],
  ["const move = mateOrRandomMove(pos, skill, rootMoves);", "S"],
  ["const result = {", "S"],
  ["bestMove: move, depth: 1, score: 0,", "S"],
  ["nodes: rootMoves.length, elapsed: 0, pv: [move],", "S"],
  ["};", "S"],
  ["io.onInfo(result);", "SU"],
  ["return result;", "S"],
  ["const unseen = overlookedRootMoves(pos, skill, rootMoves);", "S"],
  ["const maxDepth = Math.min(limits.depth, skill.depth);", "LS"],
  ["const search = new Search(limits, skill, io, unseen, startTime);", "M"],
  ["const report = (depth: number, { score, pv }: Line): Result => {", "U"],
  ["const result = {", "U"],
  ["bestMove: pv[0], depth, score, nodes: search.nodes,", "U"],
  ["elapsed: Math.round(io.now() - startTime), pv,", "U"],
  ["};", "U"],
  ["io.onInfo(result);", "U"],
  ["return result;", "U"],
  ["};", "U"],
  ["let best = report(1, search.root(pos, 1));", "MU"],
  ["for (let depth = 2; depth <= maxDepth; depth++) {", "L"],
  ["if (best.elapsed > limits.softMs) break;", "L"],
  ["const line = search.root(pos, depth);", "M"],
  ["if (search.stopped) break;", "L"],
  ["best = report(depth, line);", "U"],
  ["return { ...best, nodes: search.nodes };", "U"],
];

// Each Step retold in plain words, set beside it.
const SEARCH_NOTES = [
  "One call, one node. Every 1024 nodes, check the limits.",
  "Below the root, a game that is already over is scored at once. The root is never scored this way: "
    + "think() needs a move from it, even in a drawn position.",
  "Out of depth: estimate. (MAX_PLY stops a line that never ends.)",
  "Try each move, captures first. Illegal moves are skipped and not counted; overlooked moves are skipped "
    + "but counted. The child gets the window flipped and negated: our (\u03b1, \u03b2) is its (\u2212\u03b2, \u2212\u03b1).",
  "The child's score is the opponent's, so negate it. Keep the best. At \u03b2 or more the opponent would "
    + "never allow this position, so the other moves need no look (a cut-off).",
  "No legal move: mate or stalemate, as the rules say. Legal moves but none noticed: estimate.",
];
const THINK_NOTES = [
  "Nothing to choose: bestMove is NO_MOVE, which go() prints as 0000.",
  "Level 1 does not search: a mate in one if there is one, else a move picked at random.",
  "Decide in advance which root moves this player misses and how deep it may go; report() turns each "
    + "finished depth into a Result and an info line.",
  "Iterative deepening: depth 1, then 2, 3, \u2026 each from scratch. No new depth starts after the soft "
    + "time; a depth cut short by a limit is thrown away, so the last whole one is played.",
];

// The tags of each code line of lines start..end: the first unused entry the line contains.
function tagLines(start, end, entries) {
  const used = new Set(), tags = new Map();
  const comments = commentLines(lines, start, end);
  for (let n = start; n <= end; n++) {
    const text = lines[n - 1];
    if (comments.has(n) || /^\s*\/\//.test(text)) continue;
    const i = entries.findIndex(([part], k) => !used.has(k) && text.includes(part));
    if (i >= 0) { used.add(i); tags.set(n, entries[i][1]); }
  }
  const missing = entries.filter((_, k) => !used.has(k));
  if (missing.length) throw new Error(`tagged lines not found: ${missing.map(([p]) => p).join(" | ")}`);
  return tags;
}

// The Step comments of lines start..end: [first, last] line of each.
export function stepRanges(start, end) {
  const steps = [];
  for (let n = start; n <= end; n++) {
    if (!/^\s*\/\/ Step \d+\./.test(lines[n - 1])) continue;
    let last = n;
    while (/^\s*\/\//.test(lines[last]) && !/^\s*\/\/ Step/.test(lines[last])) last++;
    steps.push([n, last]);
  }
  return steps;
}

const tagChips = (tags = "") => [...tags].map((t) => `<span class="tag t${t}">${t}</span>`).join("");

// A listing of lines start..end: line number, tags, code; Step comments highlighted; each Step's note beside the
// lines from it to the next Step.
export function listing(start, end, tags, notes, extra = () => "") {
  const steps = stepRanges(start, end);
  if (notes && steps.length !== notes.length)
    throw new Error(`${steps.length} steps in engine.ts but ${notes.length} notes`);
  const comments = commentLines(lines, start, end);
  const noteAt = new Map(steps.map(([first], i) =>
    [first, [notes?.[i], (steps[i + 1]?.[0] ?? end + 1) - first, i + 1]]));
  const firstStep = steps[0]?.[0] ?? end + 1;
  const rows = [];
  for (let n = start; n <= end; n++) {
    const text = lines[n - 1];
    const step = steps.find(([a, b]) => n >= a && n <= b);
    const cls = step ? (n === step[0] ? "step first" : "step") : "";
    let code = codeHtml(text, comments.has(n));
    if (step) code = escape(text).replace(/(Step \d+\.)/, "<b>$1</b>");
    let note = "";
    if (notes && n === start) note = `<td class="note" rowspan="${firstStep - start}"></td>`;
    if (notes && noteAt.has(n)) {
      const [text, span, k] = noteAt.get(n);
      note = `<td class="note" rowspan="${span}"><div><b>${k}.</b> ${text}</div></td>`;
    }
    rows.push(`<tr class="${cls}"><td class="ln">${n}</td><td class="tags">${tagChips(tags.get(n))}</td>`
      + `<td class="src">${code || "&nbsp;"}${extra(n)}</td>${note}</tr>`);
  }
  return `<table class="listing">${rows.join("\n")}</table>`;
}

export const legend = (keys = Object.keys(TAGS)) => `<div class="legend">${keys.map((k) =>
  `<span>${tagChips(k)} <b>${TAGS[k][0]}</b>: ${TAGS[k][1]}</span>`).join("")}</div>`;

// Lines of engine.ts, each found by text it contains (searching on from the previous one), with "⋮" for
// the lines left out.
function excerpt(anchors, from = 1) {
  const nums = [];
  for (const a of anchors) nums.push(lineOf(lines, a, nums.at(-1) ?? from));
  const rows = nums.map((n, i) => {
    const gap = i > 0 && n > nums[i - 1] + 1 ? `<tr class="gap"><td class="ln"></td><td>\u22ee</td></tr>` : "";
    return `${gap}<tr><td class="ln">${n}</td><td class="src">${codeHtml(lines[n - 1])}</td></tr>`;
  });
  return `<table class="listing excerpt">${rows.join("")}</table>`;
}

export const searchBlock = block(lines, "  search(", lineOf(lines, "class Search {"));
export const thinkBlock = block(lines, "function think(");
export const searchTags = tagLines(searchBlock.start, searchBlock.end, SEARCH_TAGS);
export const thinkTags = tagLines(thinkBlock.start, thinkBlock.end, THINK_TAGS);

const tally = (tags) => Object.fromEntries(Object.keys(TAGS).map((k) =>
  [k, [...tags.values()].filter((t) => t.includes(k)).length]));
const tallyText = (tags) => {
  const t = tally(tags), total = tags.size;
  return `${total} code lines: ${Object.entries(t).filter(([, c]) => c).map(([k, c]) =>
    `${c} ${TAGS[k][0]}`).join(", ")} (a line may have two tags).`;
};

const searchPage = `<section class="page">
<h1>Search.search(): what one position is worth</h1>
<p class="sub">engine.ts lines ${searchBlock.start}&ndash;${searchBlock.end}. Given a position, how many plies
to look ahead (<i>draft</i>) and how far from the root it is (<i>ply</i>), it returns the score for the side to
move and the line of best play. It calls itself once per move. ${tallyText(searchTags)}
Only the M lines are needed for plain minimax; everything else is what makes it fast, legal, weak on
purpose, or stoppable.</p>
${legend()}
${listing(searchBlock.start, searchBlock.end, searchTags, SEARCH_NOTES)}
</section>`;

const thinkPage = `<section class="page">
<h1>think(): choosing the move to play</h1>
<p class="sub">engine.ts lines ${thinkBlock.start}&ndash;${thinkBlock.end}. It never scores a position itself:
it decides whether to search, sets up a Search, and calls Search.root() (which calls search() with the full
window, &minus;INF to INF, at ply 0) once per depth. ${tallyText(thinkTags)}
Plain minimax would need one line: <code>return search.root(pos, maxDepth)</code>.</p>
${legend()}
${listing(thinkBlock.start, thinkBlock.end, thinkTags, THINK_NOTES)}
</section>`;

const searchClass = lineOf(lines, "class Search {");
const FRAMES = [
  ["Bun, main thread: start-up", "Reads the GUI's commands from stdin and posts them to a worker thread. It handles "
    + "\u201cstop\u201d itself, by setting a flag the two threads share, because the worker is busy searching.",
    ["if (isBun && Bun.isMainThread) {", "const worker = new Worker(Bun.main);", "for await (const line of console) {",
      'else if (cmd === "stop") Atomics.store(flag, 0, 1);',
      'if (cmd === "go") { Atomics.store(flag, 0, 0); searching = true; }', "worker.postMessage(line);"]],
  ["Bun, worker thread", "A message handler, not a loop: each command runs to the end before the next. Its "
    + "<code>io.shouldStop()</code> reads the shared flag.",
    ["} else if (inWorker) {", "shouldStop: () => Atomics.load(stopFlag, 0) !== 0,", "self.onmessage = (e) => {",
      'if (typeof data === "string") session = uciCommand(session, data, io);']],
  ["uciCommand()", "One UCI command; \u201cgo\u201d goes to go().",
    ["function uciCommand(", 'case "go":', "go(session, tokens, io);"]],
  ["go()", "\u201cgo wtime \u2026\u201d becomes Limits; each finished depth becomes an info line; the result, a "
    + "bestmove line.",
    ["function go(", "const limits = limitsFor(", "const result = think(pos, limits, skill, {",
      "shouldStop: io.shouldStop,", "onInfo: (info) => io.out(infoLine(", 'io.out("bestmove " + best);']],
  ["think()", "One Search for the whole move; one root() per depth.",
    ["function think(", "const search = new Search(limits, skill, io, unseen, startTime);",
      "let best = report(1, search.root(pos, 1));", "const line = search.root(pos, depth);"]],
  ["Search.root()", "The root: the full window, ply 0, and the depth noted for countNodeAndCheckStop().",
    ["root(pos: Position, depth: number): Line {", "this.rootDepth = depth;",
      "return this.search(pos, -INF, INF, depth, 0);"], searchClass],
  ["Search.search()", "Calls itself for each move, one ply deeper, until draft is 0.",
    ["  search(", "const child = this.search(next, -beta, -Math.max(alpha, bestScore),", "draft - 1, ply + 1);"],
    searchClass],
];

const frames = FRAMES.map(([title, note, anchors, from], i) => `
<div class="frame"><div class="ftitle"><span class="num">${i + 1}</span> ${title}</div>
${excerpt(anchors, from)}<p class="fnote">${note}</p></div>${i < FRAMES.length - 1 ? `<div class="arrow">\u2193${i === 0
  ? " postMessage(line): to the other thread" : ""}</div>` : '<div class="arrow">\u21bb itself, ply + 1</div>'}`).join("");

const at = (text, from) => lineOf(lines, text, from);
const otherWays = `<h2>Two other ways in</h2>
<p>In a browser page, <code>Engine.uci(line)</code> (line
${at("uci: (line) => { session = uciCommand(session, line, io); },")}) calls uciCommand() itself, in place of
frames 1 and 2.</p>
<p><code>bun engine.ts bench</code>: start-up (line ${at('uciCommand(newSession(), "bench "')}) calls
uciCommand(), which calls bench() (line ${at("function bench(")}), which calls think() (line
${at("const { nodes } = think(", at("function bench("))}) in place of go().</p>`;

const stack = `<div class="side">
<h2>The stack, two plies down</h2>
<p>Searching 1.e4 e5 at depth 3, with the oldest call at the top:</p>
<ol class="stack">
<li>worker <code>onmessage</code></li>
<li><code>uciCommand(\u2026 "go \u2026")</code></li>
<li><code>go()</code></li>
<li><code>think()</code></li>
<li><code>root(pos, 3)</code></li>
<li><code>search</code> ply 0, draft 3<br><small>window \u2212INF..INF</small></li>
<li><code>search</code> ply 1, draft 2<br><small>after 1.e4</small></li>
<li class="here"><code>search</code> ply 2, draft 1<br><small>after 1.e4 e5</small></li>
</ol>
<p>Draft goes down as ply goes up; in this engine they always add up to the depth being searched. At draft 0
search() returns the evaluation, and the frames unwind one by one, each negating its child's score.</p>
<h2>How a stop gets in</h2>
<ol class="flow">
<li>The GUI sends <code>stop</code>.</li>
<li>The main thread (frame 1) sets the shared flag.</li>
<li>The worker's <code>io.shouldStop()</code> (frame 2), passed down by go() and think(), now says yes.</li>
<li>Every 1024 nodes, search() Step 1 asks it, through <code>limitReached()</code>, and sets
<code>stopped</code>.</li>
<li>Every open search() returns STOPPED (Steps 1 and 4).</li>
<li>think() throws the cut-short depth away and returns the last whole one.</li>
<li>go() prints <code>bestmove</code>.</li>
</ol>
<p>A time or node limit takes the same path from step 4 on.</p>
${otherWays}
</div>`;

const callersPage = `<section class="page">
<h1>Who calls them: from start-up down to search()</h1>
<p class="sub">The path of one \u201cgo\u201d command under Bun. Each box shows only the lines on the path,
with their engine.ts line numbers; \u22ee marks lines left out.</p>
<div class="two"><div class="main">${frames}</div>${stack}</div>
</section>`;

export const LISTING_CSS = `
table.listing { border-collapse: collapse; width: 100%; font: 7.5pt/1.17 Consolas, "Cascadia Mono", monospace; }
table.listing td { padding: 0 3pt; vertical-align: top; white-space: pre; }
table.listing td.ln { color: #888; text-align: right; width: 22pt; padding-right: 4pt; }
table.listing td.tags { width: 26pt; white-space: nowrap; padding: 0.4pt 2pt 0 0; line-height: 0; }
table.listing td.src { width: 335pt; }
tr.step td.ln, tr.step td.tags, tr.step td.src { background: #ffe680; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
tr.step td.src { color: #000; font-weight: normal; }
tr.step.first td { border-top: 1.2pt solid #b08800; }
td.note { white-space: normal !important; font: 7.6pt/1.25 Georgia, serif; color: #222; width: auto;
  border-left: 1.2pt solid #b08800; padding: 1pt 0 4pt 6pt !important; }
td.note:empty { border-left: none; }
.tag { display: inline-block; width: 9pt; height: 8pt; vertical-align: top; text-align: center; font: bold 6pt/7.2pt Consolas, monospace;
  border: 0.6pt solid #555; border-radius: 1.5pt; margin-right: 1pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tM { background: #cfe3ff; } .tA { background: #d6f5d6; } .tR { background: #eadcff; }
.tS { background: #ffd6d6; } .tL { background: #ffe9c7; } .tU { background: #e6e6e6; }
.legend { font-size: 7.5pt; margin: 0 0 4pt; display: grid; grid-template-columns: 1fr 1fr; gap: 1pt 10pt; }
`;

const css = `${BASE_CSS}${LISTING_CSS}
.two { display: flex; gap: 12pt; }
.main { flex: 1 1 auto; }
.side { flex: 0 0 150pt; font-size: 8.3pt; }
.side h2 { font-size: 10pt; margin-top: 0; }
.side h2 + p { margin-top: 0; }
.frame { border: 0.8pt solid #888; border-radius: 3pt; padding: 2pt 5pt; }
.frame table.listing { font-size: 7.2pt; }
.frame.other { margin-top: 8pt; border-style: dashed; }
.ftitle { font-weight: bold; font-size: 9pt; margin-bottom: 1pt; }
.num { display: inline-block; width: 12pt; height: 12pt; line-height: 12pt; text-align: center; border-radius: 6pt;
  background: #333; color: #fff; font-size: 7.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.fnote { font-size: 7.6pt; line-height: 1.25; margin: 1pt 0 0; color: #333; }
.arrow { text-align: left; padding-left: 30pt; font-size: 7.6pt; color: #555; line-height: 1.15; }
table.excerpt td.src { width: auto; }
tr.gap td { color: #999; line-height: 0.75; font-size: 6pt; }
ol.stack { list-style: none; padding: 0; margin: 0 0 6pt; }
ol.stack li { border: 0.6pt solid #888; border-bottom: none; padding: 1.5pt 4pt; font-size: 7.8pt; }
ol.stack li:last-child { border-bottom: 0.6pt solid #888; }
ol.stack li.here { background: #ffe680; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; }
ol.flow { padding-left: 13pt; margin: 0 0 5pt; }
ol.flow li { margin-bottom: 2pt; }
small { color: #555; }
`;

if (import.meta.main) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>search() and think()</title>
<style>${css}</style></head><body>${searchPage}${thinkPage}${callersPage}</body></html>`;
  const out = resolve(import.meta.dir, "search-think-letter.pdf");
  printPdf(html, out);
  console.log(`wrote ${out}`);
}
