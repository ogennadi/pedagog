// The book of engine.ts:  bun extra/variants/engine-book/build-pdf.js [--letter] [--preview]
// Writes engine-book-6x9.pdf beside this file, on portrait 6x9 pages (print-engine.js --6x9); --letter writes
// engine-book-letter.pdf instead, on Letter pages for a home printer (print-engine.js's default page).
// print-engine.js typesets the engine.ts beside its tools, so this copies the tools and engine.ts into a
// scratch tree and patches the tools there (the notes re-anchored on code, as
// their prose anchors are gone). Nothing in the repo is modified but the PDF written here.
// Its own note pages (glossary, measurements) are in notes-book.js. Other books build on this one through
// buildBook() (engine-book/build-pdf.js), with patches of their own applied after these.
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const here = import.meta.dir;
const root = resolve(here, "..", "..", "..");
const enginePath = resolve(root, "extra", "variants", "engine-two-knob", "engine-two-knob.ts");
const toolsDir = resolve(root, "extra", "tools");
const notesPath = resolve(toolsDir, "print-notes.js");
const printerPath = resolve(toolsDir, "print-engine.js");
const notePagesPath = resolve(toolsDir, "note-pages.py");
const LETTER = process.argv.includes("--letter");
// print-engine.js's page flag and the suffix of the files it writes for it.
const PAGE_FLAGS = LETTER ? [] : ["--6x9"];
const PAGE_SUFFIX = LETTER ? "" : "-6x9";
const bookPath = resolve(root, "print", `engine${PAGE_SUFFIX}.pdf`);

const ANCHORS = {
  // The comment is set as the subhead "The board layout", so its dashes are not in the page's text.
  "Squares use the 0x88 layout": "The board layout",
  "Everything that depends on the layout": "const BOARD_SIZE",
  "Colours are 0 and 1": "function opponent(",
  "draft and ply move in opposite": "class Search {",
  "The Universal Chess Interface": "interface Session",
  // now() is in S3 in this book; the note on packed values follows the move helpers in S2.
  "function now(": "function parseSquare(",
};
// Layout fixes for this book only, as [from, to] in print-notes.js; each must match once.
const PATCHES = [
  // This book's own notes: glossary and measurements (notes-book.js).
  [`import { engineJs } from "./engine-js.js";`,
    `import { engineJs } from "./engine-js.js";\nimport { noproseSheets, edgeSamples } from "../variants/engine-book/notes-book.js";`],
  ["const sheets = [boardLayout(),", "const sheets = [...noproseSheets({ lines, figcap, ref, escape, thousands, enginePath, "
    + "engineJs, createContext, runInContext }), boardLayout(),"],
  // The glance figure's two tables (notes-book.js) are captioned as tables.
  ['"psqterms", "fork", "zobsum"]', '"psqterms", "fork", "zobsum", "capturevision", "seedlooks"]'],
  // Steps from the edge of the board, under the 0x88 board figure.
  ["<p>Tables that should not depend on the layout", "${edgeSamples({ pieceImg, figcap, enginePath, engineJs, createContext, "
    + "runInContext })}\n<p>Tables that should not depend on the layout"],
  // How the layout could be arrived at is this book's own note (notes-book.js).
  ['The bits of a square are drawn in ${ref("square")}.</p>',
    'The bits of a square are drawn in ${ref("square")}; how one might arrive at the layout, in ${ref("mk8")}&ndash;${ref("mkbits")}.</p>'],
  // A whole 32-bit value (no fields to tint) is printed as its bits in bytes: no cells, tints or rules.
  ["  const bitTable = (width, fields, rows) => {", `  const bitTable = (width, fields, rows) => {
    if (fields.length === 1 && fields[0][2] === "" && fields[0][0] === width - 1 && fields[0][1] === 0) {
      const bits = (v) => Array.from({ length: width }, (_, i) => (v >>> (width - 1 - i)) & 1).join("")
        .replace(/(.{8})(?=.)/g, "$1 ");
      return \`<table class="bitrow">\${rows.map(([label, value, note = ""]) =>
        \`<tr><th>\${label}</th><td class="v">\${bits(value)}</td><td class="note">\${note}</td></tr>\`).join("")}</table>\`;
    }`],
  ["table.bits { border-collapse: collapse;", `table.bitrow { border-collapse: collapse; margin: 0.4em 0 0.2em; font: 8.5pt Consolas, monospace; }
table.bitrow th { font-weight: normal; text-align: right; padding: 0 1em 0 0; white-space: nowrap; }
table.bitrow td { padding: 0.12em 1em 0.12em 0; white-space: nowrap; }
table.bitrow td.v { letter-spacing: 0.04em; }
table.bitrow td.note { color: #444; }
table.bits { border-collapse: collapse;`],
  // The bench positions are captioned by figure number and name only, without their index in the bench.
  ['<p class="name">${fig(`bench/${"abcdefghijklmnopqrstuvwxyz"[i]}`)} <b>${i + 1}. ${name}</b></p>', '<p class="name">${fig(`bench/${"abcdefghijklmnopqrstuvwxyz"[i]}`)} <b>${name}</b></p>'],
  // Field tints that survive black-and-white printing: a field is grey unless it touches a grey field
  // to its left, then white; unused bits unfilled.
  ['return (f < 0 ? "u" : `f${fields[f][3]}`) + edge;', `const shade = (i) => i > 0 && fields[i - 1][1] === fields[i][0] + 1 && shade(i - 1) === 0 ? 1 : 0;
      return (f < 0 ? "u" : \`a\${shade(f)}\`) + edge;`],
  ["table.bits td.u { background: #f4f4f4; color: #999; }", `table.bits td.u { color: #aaa; }
table.bits td.a0 { background: #d9d9d9; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table.bits td.a1 { background: #fff; }`],
  // No key is kept in a Position: positionKey() computes it.
  ["seesMove, mix32, GOLDEN, toFen", "seesMove, mix32, positionKey, GOLDEN, toFen"],
  ["if (ta.key !== tb.key ||", "if (c.positionKey(ta) !== c.positionKey(tb) ||"],
  ["c.mix32(c.makeLegalMove(p, m).key ^", "c.mix32(c.positionKey(c.makeLegalMove(p, m)) ^"],
  ["<code>mix32(after.key ^ imul", "<code>mix32(positionKey(after) ^ imul"],
  ["<code>${hex32(ta.key)}</code>", "<code>${hex32(c.positionKey(ta))}</code>"],
  // The position key changed, so level 3, seed 0 plays a new game: its blind spot is now White's, missing a free queen.
  ["// The blind spot: seed 0's game, Black to move after 9.Nd6, which a free capture answers.",
    "// The blind spot: seed 0's game, White to move after 8...f5, with Black's queen free on b2."],
  ['const BLIND_PLY = 17, BLUNDER = "e7d6";', 'const BLIND_PLY = 16, BLUNDER = "b1b2";'],
  ["const [b1, b2] = looks(blunderHash), [p1] = looks(playedHash);", "const [b1, b2] = looks(blunderHash), [p1, p2] = looks(playedHash);"],
  ["p1 >= skill.vision) throw", "Math.min(p1, p2) >= skill.vision) throw"],
  ["`${p1} &lt; ${skill.vision}, seen (quiet: one look)`", "`${p1} and ${p2}: ${p2} &lt; ${skill.vision}, seen`"],
  ['const TREE = [["e7d6"], ["b7b6"], ["b7b5"], ["f6e4", ["d6e4", "f3f7", "d6b5"]], ["b8a6", ["d6c8", "f3e3"]], ["d8a5", ["a1a5"]]];',
    'const TREE = [["b1b2"], ["d2h6"], ["e5f7"], ["g4f5", ["e4f5", "e4f3", "b2c1"]], ["c3d5", ["e4d5", "e4c2"]], ["d2e3", ["b2a1"]]];'],
  ['const nxe4 = tree.find((n) => n.u === "f6e4");', 'const nxe4 = tree.find((n) => n.u === "g4f5");'],
  ['class="row-label">Black to move</text>', 'class="row-label">White to move</text>'],
  ['class="row-label">Black&#8217;s moves</text>', 'class="row-label">White&#8217;s moves</text>'],
  ['class="row-label">White&#8217;s replies</text>', 'class="row-label">Black&#8217;s replies</text>'],
  ["`Level ${LEVEL}, seed 0, Black to move: the capture it overlooks, dashed`",
    "`Level ${LEVEL}, seed 0, White to move: the capture it overlooks, dashed`"],
  ["after ${numbered(sansOf(before).slice(-3), BLIND_PLY - 3)}.\nWhite&rsquo;s knight on d6 is free: ${S(BLUNDER)} takes it.",
    "after ${numbered(sansOf(before).slice(-4), BLIND_PLY - 4)}.\nBlack&rsquo;s queen on b2 is free: ${S(BLUNDER)} takes it."],
  ["${skill.vision}, so Black never tries it, at any depth,", "${skill.vision}, so White never tries it, at any depth,"],
  ["misses the knight again.</p>", "misses the queen again.</p>"],
  ['.join(" and ")}. Replay the game', '.join(", ")}. Replay the game'],
  ["for the capture Black overlooks and the move it plays.", "for the capture White overlooks and the move it plays."],
  ["the same position, Black&rsquo;s search drops ${unseen.map(S).join(\" and \")} at the root, and\nbelow ${S(nxe4.u)} imagines a White who never plays",
    "the same position, White&rsquo;s search drops ${unseen.length} moves at the root, and\nbelow ${S(nxe4.u)} imagines a Black who never plays"],
      // No Zobrist hashing: positionKey() (S1) folds the board into a key with mix32(), so the xorshift and
  // Zobrist notes go, and the notes that mentioned them are reworded.
  ["bitsMixing(), bitsXorshift(), depthPly(), constants(), determinism(), levelRating(),",
    "bitsMixing(), depthPly(), constants(), determinism(), levelRating(),"],
  ["searchCompare(), perftCompare(), zobristCompare(), mixCompare(),", "searchCompare(), perftCompare(), mixCompare(),"],
  ["offsets(), zobrist(), zobristTable(), zobristSum(), zobristUse(), uciSession(),", "offsets(), uciSession(),"],
  ['    const seed = Number(engineConst(lines, "ZOBRIST_SEED"));\n'
    + "    const x = seed | 0, xl = x << 13, a = x ^ xl, ar = a >>> 17, b = a ^ ar, bl = b << 5, next = (b ^ bl) | 0;\n", ""],
  ["return { seed, x, xl, a, ar, b, bl, next, m,", "return { m,"],
  ["so XORing the same number twice changes nothing: that is how a Zobrist key takes a piece in and out.",
    "so XORing the same number twice changes nothing. <code>positionKey()</code> XORs each rank into the key before mixing."],
  ["Tables that should not depend on the layout (Zobrist keys, piece-square tables)",
    "Tables that should not depend on the layout (the piece-square tables)"],
  ["the FEN written back by <code>toFen()</code>, the Zobrist key, and",
    "the FEN written back by <code>toFen()</code>, the key from <code>positionKey()</code>, and"],
  ['lineOf("const ZOBRIST_SEED")', 'lineOf("const BUILT_IN_SEED")'],
  ["Two of the four numbers do work and were chosen with care; the other two are seeds.",
    "Two of the three numbers do work and were chosen with care; the third is a seed."],
  ["\n<h3>ZOBRIST_SEED = 0x92D68CA2 = 2,463,534,242, and xorshift32&rsquo;s 13, 17, 5</h3>\n"
    + "<p>Both come from Marsaglia&rsquo;s paper: its 32-bit example generator starts at y = 2463534242 and shifts by 13, 17\n"
    + "and 5. The seed must be nonzero, since xorshift maps 0 to 0 forever. The shifts are one of the triples Marsaglia\n"
    + "lists that give a full period: every nonzero 32-bit state, 2<sup>32</sup> &#8722; 1 of them, before the sequence repeats.</p>\n"
    + '<p class="ref">${link("https://www.jstatsoft.org/article/view/v008i14", "Marsaglia, &ldquo;Xorshift RNGs&rdquo;, '
    + 'Journal of Statistical Software 8(14), 2003")}<br>\n'
    + '${link("https://en.wikipedia.org/wiki/Xorshift", "Wikipedia: Xorshift")}</p>', ""],
  // The search's comparison with Wikipedia's negamax, quoting this engine's lines: the rules come with the position.
  ['["+", [], ["if (this.countNodeAndCheckStop()) return STOPPED;"], "Node count, clock and stop request."],',
    '["+", [], ["const { rules } = pos;"], "The position&rsquo;s rules: chess, or a variant."],\n'
    + '        ["+", [], ["if (this.countNodeAndCheckStop()) return STOPPED;"], "Node count, clock and stop request."],'],
  ['["+", [], ["if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };"], "Repetition and the fifty-move rule."],',
    '["+", [], ["if (ply > 0) {", "  const end = rules.endScore(pos, ply);", "  if (end !== null) return { score: end, pv: NO_LINE };",'
    + ' "  if (rules.isDraw(pos)) return { score: DRAW, pv: NO_LINE };"],\n'
    + '          "A game already over: a variant&rsquo;s win or loss, or a draw (repetition, the fifty-move rule)."],'],
  ['"if (atLeaf) return { score: evaluate(pos), pv: NO_LINE };"]', '"if (atLeaf) return { score: rules.evaluate(pos), pv: NO_LINE };"]'],
  ['["for (const move of orderMoves(pos, generateMoves(pos))) {"]', '["for (const move of orderMoves(pos, rules.generateMoves(pos))) {"]'],
  ['["const next = makeMove(pos, move);",', '["const next = rules.makeMove(pos, move);",'],
  ["<code>makeMove()</code> returns null when the king would be left in check.",
    "<code>makeMove()</code> returns null for an illegal move (in chess, one that leaves the king in check)."],
  ['"  return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };"],\n'
    + '          "Checkmate or stalemate. <code>-MATE + ply</code> makes a nearer mate score higher for the winner."],',
    '"  return { score: rules.noLegalMoveScore(pos, ply), pv: NO_LINE };"],\n'
    + '          "The rules score it: in chess, checkmate (<code>-MATE + ply</code>, so a nearer mate scores higher for the winner) or stalemate."],'],
  ['"  return { score: evaluate(pos), pv: NO_LINE };"],\n          "The skill overlooked',
    '"  return { score: rules.evaluate(pos), pv: NO_LINE };"],\n          "The skill overlooked'],
  // ...and the perft comparison: a game a variant has ended has no moves.
  ['["~", [], ["  let count = 0;"]],',
    '["+", [], ["  const { rules } = pos;", "  if (rules.endScore(pos, 0) !== null) return 0;"],\n'
    + '          "A game a variant has already ended has no moves to count."],\n'
    + '        ["~", [], ["  let count = 0;"]],'],
  ['["  for (const move of generateMoves(pos)) {"]', '["  for (const move of rules.generateMoves(pos)) {"]'],
  ['["    const next = makeMove(pos, move);"]', '["    const next = rules.makeMove(pos, move);"]'],
];
// The same for print-engine.js: the call-tree panel, and a name() in a monospace comment block (the call trees)
// links to its declaration.
const PRINTER_PATCHES = [
  // The source's header names its contents "CONTENTS", without rules.
  ["/TABLE OF CONTENTS/.test(line)", "/^\\s*(TABLE OF )?CONTENTS\\s*$/.test(line)"],
  // Note pages less shrunk than the 6x9 default (0.7), for larger text in figures and prose.
  ['code: 7.6, notesZoom: 0.7,', 'code: 7.6, notesZoom: 0.9,'],
  // On Letter (--letter), note pages zoomed to 1.1, prose ~12pt: their CSS height is the 6x9 pages', so they
  // break where those do, with room to spare across.
  ['code: 9, notesZoom: 1,', 'code: 9, notesZoom: 1.1,'],
  // Each section's call tree typeset like a table of contents (call-tree-html.js). The trees are made from the code
  // (call-trees.js) and added to the banner's lines here, so engine.ts, and its line numbers, are as printed.
  ['import { notes } from "./print-notes.js";', 'import { notes } from "./print-notes.js";\n'
    + 'import { callTreeCss, callTreeHtml } from "../variants/engine-book/call-tree-html.js";\n'
    + 'import { treeBlocks } from "../variants/engine-book/call-trees.js";\n'
    + 'let trees;\nconst treeOf = (id) => (trees ??= treeBlocks(source))[id] ?? [];'],
  ['parts.push(`<div class="prose">${proseHtml(s.rest)}</div>`);',
    'parts.push(`<div class="prose">${callTreeHtml([...s.rest, ...treeOf(s.id)], { proseHtml, escape, indentOf, declarationLine })}</div>`);'],
  // Scannable code pages (scan.py, unscan.js): every printed line is TypeScript. A comment set as prose opens with a
  // pale "/*" hanging in the line-number gutter and closes with "*/" after its last word; the running head is a
  // // comment (scan.py prints each code page's folio as one, with the page's checksum).
  // A section's comment closes after its call tree, or after its heading if it has none.
  ['      parts.push(`<h2 id="${s.id}"><span class="sid">${s.id}</span> ${escape(s.name)}<span class="at">line ${seg.start + 1}</span></h2>`);\n'
    + '      parts.push(`<div class="prose">${callTreeHtml([...s.rest, ...treeOf(s.id)], { proseHtml, escape, indentOf, declarationLine })}</div>`);',
    '      const tree = callTreeHtml([...s.rest, ...treeOf(s.id)], { proseHtml, escape, indentOf, declarationLine });\n'
    + '      const bare = tree.replace(/<[^>]*>/g, "").trim() === "";\n'
    + '      parts.push(`<h2 id="${s.id}">${OPEN}<span class="sid">${s.id}</span><span>${escape(s.name)}</span>'
    + '<span class="at">line ${seg.start + 1}</span></h2>`);\n'
    + '      parts.push(sourceBar(s.id, bare));\n'
    + '      if (!bare) parts.push(`<div class="prose">${closeComment(tree)}</div>`);'],
  ["      parts.push(`<h3>${inline(sub.title)}</h3>`);\n      const html = proseHtml(sub.rest);\n"
    + '      if (html !== "") parts.push(`<div class="prose">${html}</div>`);',
  "      const html = proseHtml(sub.rest);\n"
    + '      parts.push(`<h3>${OPEN}${html === "" ? closeComment(inline(sub.title)) : inline(sub.title)}</h3>`);\n'
    + '      if (html !== "") parts.push(`<div class="prose">${closeComment(html)}</div>`);'],
  ["function inline(text) {", `const OPEN = '<span class="cmt open">/*</span>', CLOSE = ' <span class="cmt">*/</span>';
// The comment's HTML with "*/" after its last word, inside whatever elements close there.
function closeComment(html) {
  if (html.replace(/<[^>]*>/g, "").includes("*/")) throw new Error("a comment set as prose contains */");
  return html.replace(/((?:<\\/[a-z0-9]+>\\s*)*)$/i, CLOSE + "$1");
}

// You are here: the whole source as one strip under a section's heading, a linked segment per section sized by
// its lines (the title comment counts with the first section), this section's dark. It is inside the heading's comment.
function sourceBar(current, close) {
  const starts = toc.map((t) => lines.findIndex((line, i) => SECTION.test(line) && line.trim().startsWith(t.id) &&
    i > 0 && /^\\/\\* =+/.test(lines[i - 1])));
  const ends = [...starts.slice(1), lines.length];
  const cells = toc.map((t, k) => \`<a href="#\${t.id}"\${t.id === current ? ' class="here"' : ""} \` +
    \`style="flex: \${ends[k] - (k === 0 ? 0 : starts[k])}">\${t.id}</a>\`);
  return \`<div class="srcbar">\${cells.join("")}\${close ? CLOSE : '<span class="cmt ghost">*/</span>'}</div>\`;
}

function inline(text) {`],
  ['@page ${t.id} {\n  @top-left { content: "Pedagog";', '@page ${t.id} {\n  @top-left { content: "// Pedagog";'],
  // Listings: keywords in plain weight; the name being defined (type, interface, class, function, method) in bold.
  [".kw { font-weight: bold; }", `.kw { font-weight: normal; }
.dn { font-weight: bold; background: #e4e4e4; padding: 0 0.15em;
  margin: 0 -0.15em; border-radius: 1.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
\${callTreeCss}
.cmt { font: normal normal \${PAGE.code}pt Consolas, monospace; color: #9a9a9a; letter-spacing: 0; }
section.chapter h2 { display: flex; align-items: baseline; padding-left: var(--gutter); }
section.chapter h2 .at { float: none; margin: 0 0 0 auto; }
.cmt.open { display: inline-block; box-sizing: border-box; width: var(--gutter); margin-left: calc(-1 * var(--gutter));
  padding-right: calc(var(--gutter) / 3); text-align: right; }`],
  ['const CLASS_NAMES = ["", "kw", "cm", "st", "nu"];', 'const CLASS_NAMES = ["", "kw", "cm", "st", "nu", "dn"];\nconst DN = 5;'],
  ["const classes = charClasses(source);", `const classes = markDefinitions(charClasses(source));
function markDefinitions(scanned) {
  const marked = scanned.slice();
  const file = ts.createSourceFile("engine.ts", source, ts.ScriptTarget.Latest, true);
  const defines = (node) => ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isClassDeclaration(node)
    || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node);
  // Top-level constants too, including each name destructured from one.
  const constantNames = (name) => ts.isIdentifier(name) ? [name]
    : name.elements.flatMap((e) => ts.isOmittedExpression(e) ? [] : constantNames(e.name));
  const constants = file.statements.filter(ts.isVariableStatement)
    .flatMap((s) => s.declarationList.declarations.flatMap((d) => constantNames(d.name)));
  const visit = (node) => {
    if (defines(node) && node.name) marked.fill(DN, node.name.getStart(file), node.name.getEnd());
    ts.forEachChild(node, visit);
  };
  visit(file);
  constants.forEach((n) => marked.fill(DN, n.getStart(file), n.getEnd()));
  return marked;
}
const { uses, topLevel } = identifierUses();
// Each use of a top-level function, class, type or constant, or of a method, as the line it is declared on (per
// character of the source, 0 elsewhere), resolved by TypeScript so that a local of the same name is not linked;
// and the top-level names, for <code>NAME</code> in prose.
function identifierUses() {
  const name = "engine.ts";
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const host = ts.createCompilerHost({ noLib: true });
  host.getSourceFile = (f) => (f === name ? file : undefined);
  host.fileExists = (f) => f === name;
  host.readFile = (f) => (f === name ? source : undefined);
  const checker = ts.createProgram([name], { noLib: true, noResolve: true, types: [] }, host).getTypeChecker();
  const lineAt = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const topVar = (d) => {
    let n = d;
    while (n && !ts.isVariableStatement(n)) n = n.parent;
    return n !== undefined && n.parent === file;
  };
  const linked = (d) => ts.isFunctionDeclaration(d) || ts.isClassDeclaration(d) || ts.isInterfaceDeclaration(d)
    || ts.isTypeAliasDeclaration(d) || ts.isMethodDeclaration(d) || ts.isMethodSignature(d)
    || ((ts.isVariableDeclaration(d) || ts.isBindingElement(d)) && topVar(d));
  const target = new Int32Array(source.length);
  const top = new Map();
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const d = checker.getSymbolAtLocation(node)?.declarations?.[0];
      if (d && linked(d) && d.name && d.getSourceFile() === file) {
        if (!ts.isMethodDeclaration(d) && !ts.isMethodSignature(d)) top.set(node.text, lineAt(d.name));
        if (d.name !== node) target.fill(lineAt(d.name), node.getStart(file), node.getEnd());
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { uses: target, topLevel: top };
}`],
  // Every such use in the code links to its declaration, set like the code around it.
  ["    while (j < text.length && classes[start + j] === classes[start + i]) j++;\n"
    + "    const cls = CLASS_NAMES[classes[start + i]], part = escape(text.slice(i, j));\n"
    + '    html += cls === "" ? part : `<span class="${cls}">${part}</span>`;',
  "    while (j < text.length && classes[start + j] === classes[start + i] && uses[start + j] === uses[start + i]) j++;\n"
    + "    const cls = CLASS_NAMES[classes[start + i]], part = escape(text.slice(i, j));\n"
    + '    const styled = cls === "" ? part : `<span class="${cls}">${part}</span>`;\n'
    + '    html += uses[start + i] ? `<a class="use" href="#L${uses[start + i]}">${styled}</a>` : styled;'],
  // In prose and notes, <code>NAME</code> links too when NAME is a top-level declaration (not only name()).
  ["  return html.replace(/<code>([A-Za-z_][\\w.]*)(\\([^<]*\\))<\\/code>/g, (whole, name) => {\n"
    + "    const line = declarationLine(name);",
  "  return html.replace(/<code>([A-Za-z_][\\w.]*)(\\([^<]*\\))?<\\/code>/g, (whole, name, call) => {\n"
    + "    const line = call ? declarationLine(name) : topLevel.get(name) ?? null;"],
  ["a.def { color: inherit; text-decoration: none; }", "a.def, a.use { color: inherit; text-decoration: none; }"],
  // The call tree under each section heading sits in a pale panel, so it does not read as the first code.
  [".prose { break-after: avoid; }", `.prose { break-after: avoid; }
.srcbar + .prose { background: #f2f2f2; border: 0.5pt solid #bbb; border-radius: 2pt; padding: 0.1em 0.9em 0.55em;
  box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.srcbar + .prose + pre.code { margin-top: 1.6em; }
.srcbar { display: flex; gap: 1pt; margin: -0.1em 0 0.7em var(--gutter); height: 8pt; line-height: 8pt; font-size: 6.5pt;
  break-after: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.srcbar a { min-width: 0; overflow: hidden; padding-left: 2pt; background: #dcdcdc; color: #555; text-decoration: none; }
.srcbar a.here { background: #555; color: #fff; }
.srcbar .cmt { flex: none; margin-left: 2pt; line-height: 8pt; }
.srcbar .ghost { visibility: hidden; }`],
  ['`<pre class="figure">${escape(block.lines.map((l) => l.slice(base)).join("\\n"))}</pre>`',
    '`<pre class="figure">${linkFigure(escape(block.lines.map((l) => l.slice(base)).join("\\n")))}</pre>`'],
  ["function linkDefs(html, base = \"\") {", `function linkFigure(html) {
  return html.replace(/\\b([A-Za-z_][\\w.]*)\\(\\)/g, (whole, name) => {
    const line = declarationLine(name);
    return line === null ? whole : \`<a class="def" href="#L\${line}">\${whole}</a>\`;
  });
}
function linkDefs(html, base = "") {`],
  // The appendix (appendix/engines-appendix.js): a page or more per engine, before the indexes.
  ['import { callTreeCss, callTreeHtml } from "../variants/engine-book/call-tree-html.js";',
    'import { callTreeCss, callTreeHtml } from "../variants/engine-book/call-tree-html.js";\n'
    + 'import { engineAppendix } from "../variants/engine-book/appendix/engines-appendix.js";\n'
    + "const appendix = engineAppendix();\n"
    + 'import { studyAppendix } from "../variants/engine-book/appendix/study-appendix.js";\n'
    + "const study = studyAppendix();"],
  ["<style>${CSS}</style></head><body>", "<style>${CSS}${appendix.css}${study.css}</style></head><body>"],
  ["${withNotes ? listingsIndex(pages)", "${appendix.html}\n${study.html}\n${withNotes ? listingsIndex(pages)"],
  ['<tr><td></td><td><a href="#listings">Listings</a>', '<tr><td></td><td><a href="#appendix">Appendix</a></td>'
    + '<td class="about"><a href="#appendix">Chal, Gaia, Lc0/Maia, Patricia, Sapeli, Stockfish</a></td><td></td></tr>\n'
    + '<tr><td class="sid"><a href="#worked-examples">F</a></td><td><a href="#worked-examples">Worked Examples</a></td>'
    + '<td class="about"><a href="#worked-examples">search() and think() traced on real positions; evaluate() by hand</a></td><td></td></tr>\n'
    + '<tr><td></td><td><a href="#listings">Listings</a>'],
  // The sideways draft's illuminated title: a boxed blackletter P, then "edagog" in Centaur.
  ['"<h1>P&#8202;E&#8202;D&#8202;A&#8202;G&#8202;O&#8202;G</h1>"', '`<h1 class="illum"><b>P</b>edagog</h1>`'],
  ["margin: 1.6in 0 0.15in; }", "margin: 1.6in 0 0.15in; }\n"
    + 'section.title h1.illum { font: 96pt Centaur, "Goudy Old Style", serif; letter-spacing: 0.06em; color: #000;\n'
    + "  margin: 0.9in 0 0.3in; line-height: 1; }\n"
    + 'section.title h1.illum b { font: 148pt "Old English Text MT", serif; color: #000;\n'
    + "  border: 1.5pt solid #000; padding: 0 0.06em; margin-right: 0.04em; vertical-align: -0.1em; }"],
  // The edition on the title page: engine.ts's last commit, asked of the repo rather than the scratch tree.
  ['"--", "extra/variants/engine-two-knob/engine-two-knob.ts"], { cwd: root,', `"--", "extra/variants/engine-two-knob/engine-two-knob.ts"], { cwd: ${JSON.stringify(root)},`],
  // think() and search() each start a page, so each is read whole.
  ['const long = group.length > PAGE_LINES', 'const solo = group.some((i) => /^(function think\\(|  search\\()/.test(lines[i]))\n'
    + '          ? " solo" : "";\n        const long = solo ? "" : group.length > PAGE_LINES'],
  ['parts.push(`<pre class="code${long}">', 'parts.push(`<pre class="code${long}${solo}">'],
  // A Step comment ("// Step N." and the // lines under it) in black, "Step N." bold, a rule above it from its
  // indent to the right edge (on Letter, to just short of the right-hand line number): no fill, so the grey boxes
  // of defined names stay the only highlight.
  // On Letter, every line is numbered, in the gutter and again right-aligned at the right margin, so a line's
  // number is in reach from either end. The page holds 104 Consolas columns (7.2in at 9pt); the right number takes
  // columns 100-103. Reading a page back, unscan.js and note-pages.py drop it.
  ...(LETTER ? [['  const gutter = number % 5 === 0 ? String(number).padStart(4) : "    ";',
    "  const gutter = String(number).padStart(4);"]] : []),
  ['  return `<span class="ln" id="L${index + 1}">${gutter}</span>  ${html}`;',
    '  const used = STEP.test(text) ? RIGHT - 2 : 6 + text.length;\n'
    + '  const right = RIGHT ? `${" ".repeat(RIGHT - used)}<span class="ln">${String(number).padStart(4)}</span>` : "";\n'
    + '  return `<span class="ln" id="L${index + 1}">${gutter}</span>  ${stepComment(index, html)}${right}`;'],
  ["function codeLine(index) {", `const STEP = /^\\s*\\/\\/ Step \\d+\\./;
const RIGHT = ${LETTER ? 100 : 0};
function stepComment(index, html) {
  let k = index;
  while (k >= 0 && /^\\s*\\/\\//.test(lines[k]) && !STEP.test(lines[k])) k--;
  if (k < 0 || !STEP.test(lines[k]) || !/^\\s*\\/\\//.test(lines[index])) return html;
  const first = k === index, indent = lines[index].length - lines[index].trimStart().length;
  const rule = RIGHT ? (RIGHT - 2 - indent - 6) + "ch" : "calc(100% - " + (indent + 6) + "ch)";
  return html.replace(/<span class="cm">(\\/\\/ (Step \\d+\\.)?)/, (m, mark, step) =>
    \`<span class="cm step\${first ? " first" : ""}"\${first ? \` style="width: \${rule}"\` : ""}>\`
    + (step ? \`// <b>\${step}</b>\` : mark));
}
function codeLine(index) {`],
  ["pre.code.two { break-before: page; }", `pre.code.two { break-before: page; }
pre.code.solo { break-before: page; break-inside: avoid; }
.cm.step { color: #000; }
.cm.step b { font-weight: bold; font-style: normal; }
.cm.step.first { display: inline-block; border-top: 0.6pt solid #000; }`],
];
// And for note-pages.py: a link lands about an inch above its line, so the viewer's toolbar does not hide it.
const NOTE_PAGES_PATCHES = [
  ['to = pymupdf.Point(0, source[link["page"]].rect.height + TOP_MARGIN - to.y - 2)',
    'to = pymupdf.Point(0, max(0, source[link["page"]].rect.height + TOP_MARGIN - to.y - 2 - 72))'],
  // Appendix pages are framed like the indexes, and the tombstone stays on the last code page.
  ['return "Index" in head.split()', 'return bool({"Index", "Appendix"} & set(head.split()))'],
  // Code pages are numbered by scan.py, as "// 36 · 3f1a".
  ['        if order[p][0] != "blank":\n            number(target[p], p + 1, font)',
    '        if order[p][0] == "note" or order[p][0] == "code" and is_index(source[order[p][1]]):\n'
    + "            number(target[p], p + 1, font)"],
  // A line's number at the right margin (Letter) is not text after the code: a page's last line is still
  // found in the source, and the page still ends in code.
  ["                (rows if code else other).append((y, text))",
    '                if line["spans"][0]["font"].startswith("Consolas") and line["bbox"][0] >= 60 and text.strip().isdigit():\n'
    + "                    continue\n"
    + "                (rows if code else other).append((y, text))"],
  ["if 0 < m <= len(lines) and lines[m - 1].strip() in shown]",
    'if 0 < m <= len(lines)\n'
    + '                   and lines[m - 1].strip() in shown | {re.sub(rf"\\s+{m}$", "", s) for s in shown}]'],
  ['        code = lambda x, span: span["font"].startswith("Consolas") and x < left + 3',
    '        code = lambda x, span: span["font"].startswith("Consolas") and (x < left + 3 or span["text"].strip().isdigit())'],
];
// Multi-line patches are written with \n; they match a CRLF file with its own line endings.
const patched = (text, patches) => patches.reduce((t, [rawFrom, to]) => {
  const from = t.includes("\r\n") ? rawFrom.replace(/\r?\n/g, "\r\n") : rawFrom;
  if (t.split(from).length !== 2) throw new Error(`patch does not match once: ${from}`);
  return t.replace(from, () => to);
}, text);

// The book, written to outPath. The other books' patches (each [from, to], matching once) apply after these;
// dirs are copied into the scratch tree beside this one, under the same paths.
export function buildBook({
  outPath = resolve(here, `engine-book-${LETTER ? "letter" : "6x9"}.pdf`), stageName = "engine-book-build", dirs = [],
  notesPatches = [], printerPatches = [], notePagesPatches = [],
} = {}) {
  // The book is built in a scratch copy of the repo's layout, so no file in the repo is changed. It sits
  // under node_modules, so the tools still find typescript there.
  const stage = resolve(root, "node_modules", ".cache", stageName);
  process.env.PEDAGOG_FIGURE_CACHE = resolve(root, "node_modules", ".cache", "pedagog-figures");
  // The dev tools' sample runs (notes-book.js) run in the repo itself, not the scratch copy.
  process.env.PEDAGOG_REPO_ROOT = root;
  const staged = (path) => resolve(stage, relative(root, path));
  const copyIn = (path, filter) => cpSync(path, staged(path), { recursive: true, filter });
  rmSync(stage, { recursive: true, force: true });
  try {
    mkdirSync(staged(toolsDir), { recursive: true });
    readdirSync(toolsDir, { withFileTypes: true }).filter((e) => e.isFile())
      .forEach((e) => copyFileSync(resolve(toolsDir, e.name), staged(resolve(toolsDir, e.name))));
    copyIn(resolve(root, "extra", "web", "vendor", "pieces"));
    copyIn(resolve(root, "extra", "web", "vendor", "chess.mjs"));
    copyIn(resolve(root, "extra", "variants", "engine-classic", "engine-classic.ts"));
    [here, resolve(here, "..", "search-think"), ...dirs].forEach((dir) => copyIn(dir, (path) => !path.endsWith(".pdf")));
    copyFileSync(enginePath, staged(enginePath));
    const notes = readFileSync(notesPath, "utf8");
    const anchored = Object.entries(ANCHORS).reduce((text, [from, to]) => text.split(from).join(to), notes);
    writeFileSync(staged(notesPath), patched(anchored, [...PATCHES, ...notesPatches]));
    writeFileSync(staged(printerPath), patched(readFileSync(printerPath, "utf8"), [...PRINTER_PATCHES, ...printerPatches]));
    writeFileSync(staged(notePagesPath), patched(readFileSync(notePagesPath, "utf8"), [...NOTE_PAGES_PATCHES, ...notePagesPatches]));
    const preview = process.argv.includes("--preview");
    const run = spawnSync(process.execPath, [staged(printerPath), ...PAGE_FLAGS, ...(preview ? ["--html-only"] : [])],
      { cwd: stage, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`print-engine.js failed:\n${run.stderr.slice(-2000)}`);
    if (preview) {
      // The code and note pages as HTML, unprinted: seconds instead of a minute, to check a figure or the layout.
      const dir = resolve(root, "print", `${stageName.replace(/-build$/, "")}-preview`);
      mkdirSync(dir, { recursive: true });
      const [engineHtml, notesHtml] = [`engine${PAGE_SUFFIX}.html`, `notes${PAGE_SUFFIX}.html`];
      [engineHtml, notesHtml].forEach((f) => copyFileSync(resolve(staged(bookPath), "..", f), resolve(dir, f)));
      console.log(`wrote ${resolve(dir, notesHtml)} and ${engineHtml} beside it`);
      return;
    }
    copyFileSync(staged(bookPath), outPath);
    const stamp = spawnSync("python", [resolve(here, "scan.py"), "stamp", outPath], { encoding: "utf8" });
    if (stamp.status !== 0) throw new Error(`scan.py stamp failed:\n${stamp.stderr.slice(-2000)}`);
    console.log((run.stdout.match(/\(\d+ pages\)/) ?? [""])[0], `wrote ${outPath}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

// print-notes.js: the notes in the manual's order, and where each part opens.
const notesPatches = [
  ['import { noproseSheets, edgeSamples } from "../variants/engine-book/notes-book.js";',
    'import { noproseSheets, edgeSamples } from "../variants/engine-book/notes-book.js";\n'
    + 'import { manualBook } from "../variants/engine-book/manual-sheets.js";\n'
    + 'import { dataSheets, centreRings, psqEquations } from "../variants/engine-book/data-sheets.js";'],
  // The centre rings (data-sheets.js) first, then each piece's heatmaps with its equations.
  ['${heat(type, 1, scale)}</div></div>`;',
    '${heat(type, 1, scale)}</div>${psqEquations(lines)[type]}</div>`;'],
  ['<div class="psq">${groups.join("")}</div>\n<p class="small">',
    '<style>.psq .eq { font: 8pt Georgia, serif; line-height: 1.35; margin: 0.15em 0 0.2em; }\n'
    + '.psq .eq .srcln { color: #777; font-size: 0.85em; margin-left: 0.4em; } .rings-cap .figcap { margin-top: 0; }\n'
    + '.disp { display: block; text-align: center; font: 9pt Georgia, serif; margin: 0.35em 0; }\n'
    + '.disp .frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; margin: 0 0.1em; }\n'
    + '.disp .frac > span:first-child { border-bottom: 0.5pt solid #000; padding: 0 0.2em 0.05em; } .disp .frac > span + span { padding-top: 0.05em; }\n'
    + '.disp .fl { font-size: 2.1em; vertical-align: middle; line-height: 1; font-weight: 200; }</style>\n'
    + '<div class="rings-cap" style="display: flex; gap: 12pt; align-items: center; margin: 0.4em 0 0.6em">'
    + '${centreRings()}<div>${figcap("rings", `<code>centre</code> in <code>psqBonus()</code> (<span class="srcln">lines ${lineOf("const fromCentre =")}</span>&ndash;${lineOf("const centre = 3 -")}), '
    + '3 on the four centre squares, 0 on the rim:'
    + '<span class="disp"><i>centre</i> = 3 &#8722; <span class="fl">&lfloor;</span><span class="frac"><span>max(|2<i>f</i> &#8722; 7|, |2<i>r</i> &#8722; 7|) &#8722; 1</span><span>2</span></span><span class="fl">&rfloor;</span></span>'
    + 'Files and ranks count from 0: <i>f</i> = 0&hellip;7 for a&hellip;h, '
    + '<i>r</i> = 0&hellip;7 for ranks 1&hellip;8, so <i>r</i> is one less than the rank. <i>undeveloped</i> = &#8722;10 if <i>r</i> = 0, else 0. '
    + 'Knights, bishops, queens and the endgame king are scored by ring alone, so their tables below are these rings scaled.`)}</div></div>\n'
    + '<div class="psq">${groups.join("")}</div>\n<p class="small">'],
  ["const sheets = [...noproseSheets(", "const codeOrder = [...dataSheets({ root, lines, figcap, ref, escape, thousands, board }), ...noproseSheets("],
  [".sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));",
    ".sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));\n  const sheets = manualBook(codeOrder, { engine, escape, lines, figcap });"],
  ["html, anchors: sheets.map((s) => s.anchor), css: CSS,",
    "html, anchors: sheets.map((s) => s.anchor), css: CSS,\n"
    + "    heads: sheets.map((s) => s.head ?? \"\"), openers: sheets.flatMap((s, k) => s.opener ? [k] : []),\n"
    + "    place: sheets.map((s) => s.place ?? null), entries: sheets.flatMap((s, k) => s.entry ? [{ k, place: s.place, ...s.entry }] : []),\n"
    + "    code: sheets.flatMap((s, k) => s.place === undefined ? [k] : []),"],
];

// print-engine.js: the contents (the quick start, the code's sections, the appendices, by page); the notes' running
// heads; where note-pages.py puts each note.
// The contents: one line per entry; the code's sections larger and bold, set apart from the front and back matter.
const TOC_CSS = `.toc td { white-space: nowrap; }
.toc td.about { white-space: normal; width: 100%; }
.toc tr.code td { font-size: 11pt; }
.toc tr.code td:nth-child(2) { font-weight: bold; }
.toc tr.front td { padding-bottom: 0.9em; }
.toc tr.code + tr:not(.code) td { padding-top: 0.9em; }
.toc tr:not(.code) td.at { color: #888; }`;
// The notes' prose a size up (11pt, 9.9pt after the zoom), its captions and tables as they were; the bench
// positions six to a page, two across, so their boards are larger. A note runs on after the one before it
// under the same running head (parts.js);
// a heading, and a paragraph leading into a figure, stays on the page with what follows.
const NOTES_CSS = `section.note > :is(p:not([class]), p.lead, ul:not([class]), ol:not([class])) { font-size: 11pt; }
section.note .positions { display: block; }
section.note .positions .six { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, auto); grid-auto-flow: column; gap: 0.9em 1.6em; break-inside: avoid; contain: paint; }
section.note .positions .six:not(:last-child) { break-after: page; }
section.note .positions .pos { font-size: 9pt; }
section.note .positions .pos .name { font-size: 10pt; }
section.note .positions .diagram { grid-template-columns: 8pt 1.75in; grid-template-rows: 1.75in 9pt; font-size: 7.5pt; }
section.note .positions .board { width: 1.75in; height: 1.75in; }
section.note.run { break-before: auto; margin-top: 2.2em; }
section.note > :is(h2, h3), section.note > p:has(+ :not(p, ul, ol, h2, h3)) { break-after: avoid; }`;
const printerPatches = [
  // note-pages.py's pages file: each note's page, and each figure's, table's and listing's (pages.labels).
  ['pages: JSON.parse(readFileSync(pagesPath, "utf8")) };',
    'pages: ((d) => Object.assign(d.notes, { labels: d.labels }))(JSON.parse(readFileSync(pagesPath, "utf8"))) };'],
  ['<td class="at">${pages[l.k] ?? "00"}</td>', '<td class="at">${pages.labels?.[`Listing ${l.n}`] ?? pages[l.k] ?? "00"}</td>'],
  ["function titlePage() {", "const entryRows = (pages, place) => notesData.entries.filter((e) => e.place === place)\n"
    + "  .map((e) => `<tr class=\"${place}\"><td class=\"sid\">${noteLink(e.k, e.number)}</td><td>${noteLink(e.k, e.title)}</td><td class=\"about\">${noteLink(e.k, e.about)}</td>`\n"
    + "    + `<td class=\"at\">${pages[e.k] ? noteLink(e.k, `p.&nbsp;${pages[e.k]}`) : \"\"}</td></tr>\\n`).join(\"\");\nfunction titlePage(pages = []) {"],
  ["${titlePage()}", "${titlePage(pages)}"],
  ["<th>line</th></tr>\n${rows}", "<th></th></tr>\n${entryRows(pages, \"front\")}${rows}${entryRows(pages, \"back\")}"],
  // The code's rows stand out: the front entry, the code, then the back matter, apart and smaller.
  ['const rows = toc.map((t) => `<tr><td class="sid">${t.id}</td>', 'const rows = toc.map((t) => `<tr class="code"><td class="sid"><a href="#${t.id}">${t.id}</a></td>'],
  ['<a href="#${t.id}">${startLine(t.id)}</a>', '<a href="#${t.id}">line&nbsp;${startLine(t.id)}</a>'],
  // The engines' appendix follows Appendices A-D.
  ['<tr><td></td><td><a href="#appendix">Appendix</a></td>', '<tr><td class="sid"><a href="#appendix">E</a></td><td><a href="#appendix">Other Engines</a></td>'],
  ['@top-right { content: "Notes";', '@top-right { content: "Manual";'],
  // Running heads by part (parts.js), and cross-references: a sheet's "line N" links to the code, and each code
  // section's heading gives the page of its first note.
  ['import { notes } from "./print-notes.js";',
    'import { notes } from "./print-notes.js";\nimport { partPages, linkLines, lineTargets, codeIds, sectionNotes, noteLink, sectionNoteList, SECTION_NOTES_CSS }'
    + ' from "../variants/engine-book/parts.js";'],
  ["function render() {", "function render(pages = []) {\n"
    + "  const noted = sectionNotes({ toc, lines, section: SECTION, anchors: notesData.anchors, code: notesData.code, pages });\n"
    + "  const notesOf = sectionNoteList({ toc, lines, section: SECTION, notesData, pages });"],
  // Under each section's call tree, its notes.
  ['parts.push(`<div class="prose">${closeComment(tree)}</div>`);', 'parts.push(`<div class="prose">${closeComment(tree + notesOf(s.id))}</div>`);'],
  ["a.def, a.use { color: inherit; text-decoration: none; }", "a.def, a.use { color: inherit; text-decoration: none; }\n${SECTION_NOTES_CSS}\n" + NOTES_CSS + "\n" + TOC_CSS],
  ['<span class="at">line ${seg.start + 1}</span></h2>',
    '<span class="at">line ${seg.start + 1}${noted[s.id] ? ` &middot; ${noteLink(noted[s.id].k, `notes p.&nbsp;${noted[s.id].page}`)}` : ""}</span></h2>'],
  ["${linkDefs(render())}", "${linkDefs(render(pages))}"],
  ['Types, classes and functions</a></td><td></td></tr></table>',
    'Types, classes and functions</a></td><td></td></tr></table>${lineTargets(notesData.html, codeIds(render()))}'],
  ["${curlyProse(linkDefs(notesBody, NOTE_LINK)).replace(/<section class=\"note\">/g,\n"
    + "  '$&<div class=\"note-mark\">NOTESTARTMARK</div>')}",
  "${curlyProse(linkDefs(linkLines(notesBody, NOTE_LINK, codeIds(render())), NOTE_LINK)).replace(/<section class=\"note\">/g,\n"
    + "  partPages(notesData).sections('<div class=\"note-mark\">NOTESTARTMARK</div>'))}"],
  ["section.note { page: note; zoom:", "${partPages(notesData).css}\nsection.note { page: note; zoom:"],
  ["sideways: Boolean(PAGE.sideways), book: PAGE.size !== \"letter\" }));",
    "sideways: Boolean(PAGE.sideways), book: PAGE.size !== \"letter\", opens: notesData.openers,\n"
    + "        place: notesData.place, heads: notesData.heads, entries: notesData.entries }));"],
  // One index of figures, boards among them, in figure order.
  ["listingsIndex(pages) + figuresIndex(pages) + positionsIndex(pages)", "listingsIndex(pages) + figuresIndex(pages)"],
  ["  const rows = notesData.figures.map((f) =>\n"
    + '    `<tr><td class="lbl">${f.word}&nbsp;${f.n}</td><td>${f.caption}</td><td class="at">${pages[f.k] ?? "00"}</td></tr>`);',
  "  const all = [...notesData.figures, ...notesData.positions].sort((a, b) => a.order - b.order);\n"
    + "  const rows = all.map((f) => `<tr><td class=\"lbl\">${f.word}&nbsp;${f.n}</td><td>${f.caption}</td>`\n"
    + "    + `<td class=\"at\">${pages.labels?.[`${f.word} ${f.n}`] ?? pages[f.k] ?? \"00\"}</td></tr>`);"],
  ["<p class=\"intro\">Every figure other than a board position; numbers are pages.</p>",
    "<p class=\"intro\">Every figure and table; numbers are pages.</p>"],
  ['<h2 id="figures">Figures</h2>', '<h2 id="figures">Figures and Tables</h2>'],
  ['<td class="about"><a href="#figures">Every other figure</a></td><td></td></tr>\n'
    + '<tr><td></td><td><a href="#positions">Positions</a></td><td class="about"><a href="#positions">Every board diagram, with its FEN</a></td><td></td></tr>',
  '<td class="about"><a href="#figures">Every figure and table</a></td><td></td></tr>'],
  ['<td><a href="#figures">Figures</a></td>', '<td><a href="#figures">Figures and Tables</a></td>'],
];

// note-pages.py: the notes placed by section (place, from print-notes.js), an appendix opening on a right-hand page;
// a note may run over several pages.
const notePagesPatches = [
  // The code pages' links to notes (parts.js noteLink): Chrome writes them as URIs, which the code pages lose
  // when they are copied in; put each back as a link to the page its note landed on.
  ["    if pages_path:", `    for i in range(source.page_count):
        for link in source[i].get_links():
            uri = link.get("uri") or ""
            if uri.startswith("https://pedagog.invalid/note/") and int(uri.rsplit("/", 1)[1]) in note_at:
                k = int(uri.rsplit("/", 1)[1])
                target[moved(i)].insert_link({"kind": pymupdf.LINK_GOTO, "from": link["from"],
                                              "page": note_at[k], "to": pymupdf.Point(0, max(0, note_starts[k][1] - 8))})
    if pages_path:`],
  // Notes run on (parts.js): each note's pages, and where on a page it starts.
  ['spans = note_spans(notes, len(anchors), anchors_file.get("sideways", False))',
    "spans, note_starts = run_on_spans(notes, len(anchors))"],
  ['    note_at = {k: at[("note", k)] for ks in after.values() for k in ks}',
    '    note_page = {n: p for p, (kind, _, n) in enumerate(order) if kind == "note"}\n'
    + '    note_at = {k: note_page[note_starts[k][0]] for ks in after.values() for k in ks}\n'
    + '    label_at = labels_at(target, order, note_at, note_starts, anchors_file.get("links", []))'],
  // A row that cites a figure, table or listing links to it, and the indexes give its page (labels_at below).
  ['"page": note_at[k], "to": pymupdf.Point(0, 0)})', '"page": label_at[label][0], "to": pymupdf.Point(0, label_at[label][1])})'],
  ['json.dump([note_at[k] + 1 if k in note_at else None for k in range(len(anchors))], out)',
    'json.dump({"notes": [note_at[k] + 1 if k in note_at else None for k in range(len(anchors))],\n'
    + '                       "labels": {label: p + 1 for label, (p, _) in label_at.items()}}, out)'],
  // The quick start after the title page; each section's notes after its last code page; the appendices after
  // the last page of code.
  ['after =  place_notes(source, anchors, anchors_file["lines"], anchors_file["clean"])', `texts = [squash(source[i].get_text()) for i in range(source.page_count)]
    section_pages = sorted(section_starts(source))
    last_code = max(i for i in range(1, source.page_count) if not is_index(source[i]))
    after = {}
    for k, anchor in enumerate(anchors):
        place = anchors_file["place"][k]
        if place == "front":
            i = 0
        elif place == "back":
            i = last_code
        else:
            found = next((i for i in range(1, last_code + 1) if squash(anchor) in texts[i]), None)
            if found is None:
                sys.exit(f"no page of code contains {anchor!r}")
            i = next((s - 1 for s in section_pages if s > found), last_code)
        after[i] = after.get(i, []) + [k]`],
  ['        order.extend(("note", k, n) for k in after.get(i, []) for n in range(spans[k][0], spans[k][1] + 1))',
    "        for k in after.get(i, []):\n"
    + '            if k in anchors_file.get("opens", []) and len(order) % 2 == 1:\n'
    + '                order.append(("blank", i, i))\n'
    + '            order.extend(("note", k, n) for n in range(spans[k][0], spans[k][1] + 1))'],
  // The bookmarks (book_outline below).
  ["    outline(target, order)", "    book_outline(target, order, anchors_file, at)"],
  ["def main(", `def labels_at(target, order, note_at, note_starts, links):
    """Where each figure, table and listing landed, (page, y): the first line, from its note's first page to the
    next page of code, that starts with its label; its note's start if none does."""
    found = {}
    for entry in links:
        label, k = entry["label"], entry["k"]
        if k not in note_at:
            continue
        found[label] = (note_at[k], max(0, note_starts[k][1] - 8))
        pattern = re.escape(label).replace(re.escape(" "), " ") + "(?![0-9a-z])"
        p = note_at[k]
        while p < target.page_count and order[p][0] != "code":
            hit = next((line["bbox"][1] for block in target[p].get_text("dict")["blocks"] for line in block.get("lines", [])
                        if re.match(pattern, " ".join("".join(s["text"] for s in line["spans"]).replace(chr(160), " ").split()))), None)
            if hit is not None:
                found[label] = (p, max(0, hit - 8))
                break
            p += 1
    return found


def run_on_spans(notes, count):
    """Each note's (first, last) page in notes.pdf, and where it starts, (page, y). A page goes with the note at its
    top, so a note that starts partway down a page and ends on it has an empty span. Each note opens with its mark,
    NOTESTARTMARK<k>X, removed here; Chrome leaves a copy at the foot of the page before a note's first page, so a
    note starts on the last page its mark is on."""
    found = {}
    for p, page in enumerate(notes):
        marks = [w for w in page.get_text("words") if w[4].startswith(MARK)]
        for w in marks:
            if m := re.fullmatch(MARK + "([0-9]+)X", w[4]):
                found[int(m.group(1))] = (p, w[1])
            page.add_redact_annot(pymupdf.Rect(w[:4]))
        if marks:
            page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    if sorted(found) != list(range(count)):
        sys.exit(f"notes.pdf has start marks for {len(found)} of {count} notes")
    starts = [found[k] for k in range(count)]
    tops = [y < TOP_MARGIN + 12 for _, y in starts]
    owner = [max(k for k, (q, _) in enumerate(starts) if q < p or q == p and tops[k]) for p in range(notes.page_count)]
    spans = []
    for k in range(count):
        own = [p for p, o in enumerate(owner) if o == k]
        spans.append((own[0], own[-1]) if own else (starts[k][0] + 1, starts[k][0]))
    return spans, starts


def book_outline(target, order, info, at):
    """The bookmarks: the contents and the quick start; each section of the code, its subsections, then its notes
    with their figures by number (each named as in the Figures index, the boards' FENs left out, and opening at its
    caption); Appendices A-D; the engines' appendix (E), one engine under it each; the worked examples (F), each
    page's title under them; and the indexes."""
    LABEL = r"(?:Fig\\.|Table) [0-9A-Z]+(?:\\.\\d+)?[a-z]?"
    clean = lambda title: re.sub(r"^/\\*\\s*|\\s*\\*/$", "", title)
    names, n, parts = {}, None, []
    for page in target:
        if "Index" not in page.get_text().split("\\n")[:3]:
            continue
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                spans = [s for s in line["spans"] if s["text"].strip()]
                if spans and line["bbox"][0] > 120 and all(s["font"] == "Consolas" for s in spans):
                    continue
                text = "".join(s["text"] for s in line["spans"]).replace("\\u00a0", " ").strip()
                if re.fullmatch(LABEL, text):
                    n, parts = text, []
                elif n is not None and re.fullmatch(r"\\d+", text):
                    names[n], n = " ".join(parts), None
                elif n is not None and text:
                    parts.append(text)

    def short(name):
        end = next((m.start() for m in re.finditer(r"(?<!Fig)(?<=[A-Za-z)])\\.(?= |$)|(?<=[A-Za-z0-9)]):(?= |$)", name) if m.start() >= 12), len(name))
        name = name[:end].rstrip(".")
        return name if len(name) <= 60 else name[:name.rfind(" ", 0, 58)].rstrip(",;") + "\\u2026"

    firsts = {p: key for (kind, key), p in at.items() if kind == "note"}
    entries = {e["k"]: e for e in info.get("entries", [])}
    toc, heads, figs, engines = [[1, "Contents", 1]], set(), set(), False
    studied = set()
    add = lambda level, title, p: toc.append([level, clean(title), p + 1]) if clean(title) != toc[-1][1] else None
    for p, (kind, key, _) in enumerate(order):
        if p == 0 or kind == "blank":
            continue
        if kind == "note":
            if p in firsts and key in entries:
                e = entries[key]
                add(1, f"Appendix {e['number']}  {e['title']}" if e["number"] else e["title"], p)
            elif p in firsts and info["place"][key] is None and info["heads"][key] not in heads:
                heads.add(info["heads"][key])
                add(2, "Notes", p)
            if info["place"][key] is None:
                for block in target[p].get_text("dict")["blocks"]:
                    for line in block.get("lines", []):
                        text = re.sub(r"\\s+", " ", "".join(s["text"] for s in line["spans"]))
                        if (m := re.match(LABEL + r"(?![0-9a-z])", text)) and m.group(0) in names and m.group(0) not in figs:
                            figs.add(m.group(0))
                            toc.append([3, f"{m.group(0)} {short(names[m.group(0)])}", p + 1,
                                        {"kind": pymupdf.LINK_GOTO, "page": p, "to": pymupdf.Point(0, max(0, line["bbox"][1] - 6)), "zoom": 0}])
            continue
        page = target[p]
        head = " ".join(page.get_text("text", clip=pymupdf.Rect(0, 0, page.rect.width, TOP_MARGIN - 4)).split())
        # Appendix F (appendix/study-appendix.js): each page's title (its doc's h1, zoomed to about 14pt).
        study = next((t for t in ("Appendix F  Worked Examples",)
                      if t.replace("  ", " ") in head), None)
        if study:
            if study not in studied:
                studied.add(study)
                add(1, study, p)
            for title in headings(page, 13.5, 14.9):
                add(2, title, p)
            continue
        engine = "Appendix" in head.split()
        for title in headings(page, 15, 30):
            if engine and not engines:
                engines = True
                add(1, "Appendix E  Other Engines", p)
            add(2 if engine else 1, title, p)
        # Code subheads: 10.2pt in the 6x9 book (shrunk to fit), 11.5pt on Letter, above its 10pt panel captions.
        subhead = (10.5, 12.5) if page.rect.width > 7 * 72 else (10, 11)
        for title in headings(page, 12.5, 14) if engine else headings(page, *subhead):
            if not re.match(r"Fig\\.|Table ", title):
                add(3 if engine else 2, title, p)
    target.set_toc(toc)
    target.xref_set_key(target.pdf_catalog(), "PageMode", "/UseOutlines")


def main(`],
];

// The data pages (data-sheets.js) read the tests; the variants' perft summary comes in with the noprose folder.
const dataFiles = [["..", "engine-two-knob", "rules.test.js"]].map((p) => resolve(here, ...p));

buildBook({ notesPatches, printerPatches, notePagesPatches, dirs: dataFiles });

