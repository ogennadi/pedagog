// Note pages for the noprose book only: a glossary, and measurements in place of argument.
// build-pdf.js wires noproseSheets() into print-notes.js for its build; `lines` is engine-noprose.ts.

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
      ["call tree", lines.findIndex((line) => line.includes("Calls within this section:")) + 1, `Opens each section with functions: its
        functions, each under the one that calls it; a root is called by nothing in its section.`],
      ["0x88 board", at("type Square = number"), `A 16 &times; 8 array of which only the left half is the board: a square
        is off it when <code>sq &amp; 0x88</code> is nonzero (${code("onBoard()")}).`],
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
      ["alpha-beta", at("const child = this.search(next, -beta, -raisedAlpha"), `Negamax that passes the window down,
        negated and swapped, <code>(-beta, -alpha)</code>, and cuts off. Same score as negamax, fewer nodes (${ref("measure")}).`],
      ["principal variation", at("type Pv = readonly Move[]"), "PV: the line of best play for both sides found by the search."],
      ["iterative deepening", step("function think(", 4), `Searching to depth 1, then 2, and so on, keeping the last finished depth (${ref("deepening")}).`],
      ["move ordering", at("function orderMoves("), "The order moves are tried in; alpha-beta cuts off sooner when the best comes first."],
      ["mate score", at("const MATE = 32000"), "MATE minus the plies to mate: a nearer mate scores higher."],
      ["pseudo-legal", at("function generateMoves("), "A move that obeys how pieces move but may leave its own king in check."],
      ["position key", at("function positionKey("), `A 32-bit hash of a position for the skill levels: side, castling,
        en passant and each rank folded in by ${code("mix32()")}.`],
      ["FEN", at("function parseFen("), "Forsyth&ndash;Edwards Notation: a position as one line of text."],
      ["UCI", at("function uciCommand("), "Universal Chess Interface: the text protocol between a GUI and an engine."],
      ["piece-square table", at("function psqBonus("), "A bonus for each piece on each square."],
      ["phase, tapered", at("const PHASE_WEIGHT"), `How much material is left, 24 to 0; the evaluation blends the middlegame and
        endgame scores by it.`],
      ["vision, look", at("function seesMove("), "Vision: a level&rsquo;s chance, out of 1024, of noticing a move. A look: one 10-bit draw from a hash, compared with it."],
      ["seed", at("function skillFor("), "Picks which of a level&rsquo;s deterministic opponents plays (Skill_Seed)."],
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
      ["no iterative deepening", ["for (let depth = 1;", "for (let depth = maxDepth;"],
        js.replace(/for \(let depth = 1; depth <= maxDepth/, "for (let depth = maxDepth; depth <= maxDepth")],
      ["negamax, no alpha-beta", ["search(next, -beta, -raisedAlpha, ...)", "search(next, -INF, INF, ...)"],
        js.replace(/this\.search\(next, -beta, -raisedAlpha,/, "this.search(next, -INF, INF,")
          .replace(/if \(raisedAlpha >= beta\)\s*break;/, "")],
    ];
    variants.slice(1).forEach(([name, , src]) => { if (src === js) throw new Error(`measurements: ${name} edit did not apply`); });
    const DEPTHS = [3, 4];
    const run = (src, depth) => {
      const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
      runInContext(src, context);
      const c = runInContext("({ parseFen, think, skillFor, limitsFor, BENCH_FENS, SKILL_MAX })", context);
      return c.BENCH_FENS.reduce(({ nodes, scores }, fen) => {
        const pos = c.parseFen(fen);
        const r = c.think(pos, c.limitsFor({ depth }, pos.sideToMove, c.SKILL_MAX), c.skillFor(c.SKILL_MAX, 0),
          { now: () => 0, shouldStop: () => false, onInfo() {} });
        return { nodes: nodes + r.nodes, scores: [...scores, r.score] };
      }, { nodes: 0, scores: [] });
    };
    const results = variants.map(([name, edit, src]) => [name, edit, DEPTHS.map((d) => run(src, d))]);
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
      const r = c.think(pos, c.limitsFor(go, pos.sideToMove, c.SKILL_MAX), c.skillFor(c.SKILL_MAX, 0),
        { now: () => 0, shouldStop: () => false, onInfo: (x) => infos.push(x) });
      return { infos, total: r.nodes, move: c.moveToUci(r.bestMove, false) };
    };
    const run = thinkTo({ nodes: LIMIT });
    const done = run.infos.map((x) => ({ depth: x.depth, nodes: x.nodes, score: x.score, move: c.moveToUci(x.bestMove, false) }));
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
    const axisY = y(cut.depth) + 22;
    const ticks = [0, 50000, 100000, 150000, 200000, 250000].map((n) =>
      `<line x1="${x(n)}" y1="${axisY}" x2="${x(n)}" y2="${axisY + 4}"/><text x="${x(n)}" y="${axisY + 14}" text-anchor="middle" class="small-label">${thousands(n)}</text>`);
    const svg = `<svg class="tree" viewBox="0 0 ${W} ${axisY + 40}" width="${W}pt" height="${axisY + 40}pt">
<style>.tree rect.id-done { fill: #b9c9e4; stroke: #555; stroke-width: 0.6; }
.tree rect.id-cut { fill: #f2f2f2; stroke: #888; stroke-width: 0.8; stroke-dasharray: 3 2; }</style>
${rows.join("\n")}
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
iteration, searched from scratch; its length is the nodes it took. Depth ${cut.depth} reaches the limit after
${thousands(cut.nodes - last.nodes)} of the ${thousands(full.nodes - last.nodes)} nodes it needs, so the engine plays
depth ${last.depth}&rsquo;s move, ${last.move}. (Finished, depth ${cut.depth} would have chosen
${c.moveToUci(full.bestMove, false)}.)`)}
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

  // ---- positionKey(), traced: the key after 1. e4 built one mix32() at a time, checked against the engine's own.
  function positionKeyTrace() {
    const FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";
    const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
    runInContext(engineJs(enginePath), context);
    const c = runInContext("({ parseFen, positionKey, mix32, makeSquare })", context);
    const pos = c.parseFen(FEN);
    const hex = (v) => (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
    const start = pos.sideToMove | pos.castlingRights << 1 | (pos.epSquare + 1) << 5;
    if (start !== (1 | 15 << 1 | (0x24 + 1) << 5)) throw new Error("positionKey trace: the first row's sum changed");
    const ranks = Array.from({ length: 8 }, (_, rank) => Array.from({ length: 8 }, (_, file) =>
      pos.board[c.makeSquare(file, rank)] << (4 * file)).reduce((a, b) => a | b, 0));
    const keys = ranks.reduce((acc, row) => [...acc, c.mix32(acc.at(-1) ^ row)], [c.mix32(start)]);
    if (keys.at(-1) !== c.positionKey(pos)) throw new Error("positionKey trace: differs from positionKey()");
    const fenRanks = FEN.split(" ")[0].split("/").reverse();
    const rows = [
      `<tr><td>side, castling, en passant</td><td>1 | 15 &lt;&lt; 1 | (0x24 + 1) &lt;&lt; 5</td><td>${hex(start)}</td><td>${hex(keys[0])}</td></tr>`,
      ...ranks.map((row, r) => `<tr><td>rank ${r + 1}</td><td>${escape(fenRanks[r])}</td><td>${hex(row)}</td><td>${hex(keys[r + 1])}</td></tr>`),
    ];
    return {
      anchor: "function positionKey(",
      html: `<style>
table.keytrace { border-collapse: collapse; margin: 0.5em 0; }
table.keytrace th { font-weight: normal; color: #555; border-bottom: 0.6pt solid #999; text-align: left; padding: 0 1.2em 0.1em 0; }
table.keytrace td { padding: 0.1em 1.2em 0.1em 0; white-space: nowrap; }
table.keytrace td:nth-child(n+2) { font: 8.5pt Consolas, monospace; }
</style>
<h2>One key, rank by rank</h2>
<p>${code("positionKey()")} starts from the side to move (bit 0, 1 for Black), the castling rights (bits 1&ndash;4) and
the en passant square plus one (bits 5 and up, 0 for none). Then it folds in each rank, from rank 1, as one
32-bit number: the eight squares&rsquo; pieces, 4 bits each, file a in the lowest. In hex each digit is a square,
read right to left from a to h, and the digit is the piece (1&ndash;6 white P N B R Q K, 9&ndash;14 black, 0 empty).</p>
<p>Below, the position after 1. e4:</p>
<pre class="fen">${escape(FEN)}</pre>
<table class="keytrace"><tr><th>folded in</th><th>from</th><th>number</th><th>key so far</th></tr>
${rows.join("\n")}</table>
<p>Each row is <code>key = mix32(key ^ number)</code>; the last is the key, which <code>d</code> prints. A piece moved
changes its rank&rsquo;s number, and <code>mix32()</code> spreads that over all 32 bits of every key after it.</p>`,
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
capture can come back. ${hit.back} plies back, <code>samePosition()</code> finds the board, castling rights and en
passant square all equal.`)}
<p>One earlier occurrence is enough, not the rule&rsquo;s three. Inside the search a position that has been reached
before can be reached again: whatever the side that repeats it gains, it can repeat it again, so the line is worth
a draw. Positions given by the GUI in <code>position &hellip; moves</code> count too; they are in the
<code>previous</code> chain.</p>`,
    };
  }

  return [glossary(), parseFenTrace(), positionKeyTrace(), iterativeDeepening(), repetitionWalk(), cutechessSession(), measurements()];
}
