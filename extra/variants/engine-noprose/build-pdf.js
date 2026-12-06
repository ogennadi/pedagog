// The 6x9 book of engine-noprose.ts:  bun extra/variants/engine-noprose/build-pdf.js
// Writes engine-noprose-6x9.pdf beside this file, on portrait 6x9 pages (print-engine.js --6x9).
// print-engine.js typesets the engine.ts beside its tools, so this copies the tools into a scratch tree,
// puts engine-noprose.ts there as engine.ts and patches the tools there (the notes re-anchored on code, as
// their prose anchors are gone). Nothing in the repo is modified but the PDF written here.
// Its own note pages (glossary, measurements) are in notes-noprose.js. Other books build on this one through
// buildBook() (engine-manual/build-pdf.js), with patches of their own applied after these.
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { checkTrees } from "./call-trees.js";

const here = import.meta.dir;
const root = resolve(here, "..", "..", "..");
const enginePath = resolve(root, "engine.ts");
const toolsDir = resolve(root, "extra", "tools");
const notesPath = resolve(toolsDir, "print-notes.js");
const printerPath = resolve(toolsDir, "print-engine.js");
const notePagesPath = resolve(toolsDir, "note-pages.py");
const bookPath = resolve(root, "print", "engine-6x9.pdf");

const ANCHORS = {
  // The comment is set as the subhead "The board layout", so its dashes are not in the page's text.
  "Squares use the 0x88 layout": "The board layout",
  "Everything that depends on the layout": "const BOARD_SIZE",
  "Colours are 0 and 1": "function opponent(",
  "draft and ply move in opposite": "class Search {",
  "The Universal Chess Interface": "interface Session",
  // now() moved to S5 in this book; the note on packed values follows the move helpers in S4.
  "function now(": "function parseSquare(",
};
// Layout fixes for this book only, as [from, to] in print-notes.js; each must match once.
const PATCHES = [
  // This book's own notes: glossary and measurements (notes-noprose.js).
  [`import { engineJs } from "./engine-js.js";`,
    `import { engineJs } from "./engine-js.js";\nimport { noproseSheets, edgeSamples } from "../variants/engine-noprose/notes-noprose.js";`],
  ["const sheets = [boardLayout(),", "const sheets = [...noproseSheets({ lines, figcap, ref, escape, thousands, enginePath, "
    + "engineJs, createContext, runInContext }), boardLayout(),"],
  // Steps from the edge of the board, under the 0x88 board figure.
  ["<p>Tables that should not depend on the layout", "${edgeSamples({ pieceImg, figcap, enginePath, engineJs, createContext, "
    + "runInContext })}\n<p>Tables that should not depend on the layout"],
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
  ['<p class="name">${fig()} <b>${i + 1}. ${name}</b></p>', '<p class="name">${fig()} <b>${name}</b></p>'],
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
      // No Zobrist hashing: positionKey() (S2) folds the board into a key with mix32(), so the xorshift and
  // Zobrist notes go, and the notes that mentioned them are reworded.
  ["bitsMixing(), bitsXorshift(), depthPly(), constants(), determinism(), levelRating(),",
    "bitsMixing(), depthPly(), constants(), determinism(), levelRating(),"],
  // levelRating() reads this book's own cache: engine-noprose.ts's level 3, written by rating-cache.js here.
  ['readFileSync(resolve(root, "extra", "tools", "rating-cache.json"), "utf8")',
    'readFileSync(resolve(root, "extra", "variants", "engine-noprose", "rating-cache.json"), "utf8")'],
  ['"bun extra/tools/rating-cache.js (see its header)"', '"bun extra/variants/engine-noprose/rating-cache.js (see its header)"'],
  ["the results are cached (<code>rating-cache.json</code>, beside\n<code>match.js</code>)",
    "the results are cached (<code>rating-cache.json</code>, beside\nthis book&rsquo;s <code>build-pdf.js</code>)"],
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
];
// The same for print-engine.js: the call-tree panel, and a name() in a monospace comment block (the call trees)
// links to its declaration.
const PRINTER_PATCHES = [
  // Each section's call tree typeset like a table of contents (call-tree-html.js).
  ['import { notes } from "./print-notes.js";', 'import { notes } from "./print-notes.js";\n'
    + 'import { callTreeCss, callTreeHtml } from "../variants/engine-noprose/call-tree-html.js";'],
  ['parts.push(`<div class="prose">${proseHtml(s.rest)}</div>`);',
    'parts.push(`<div class="prose">${callTreeHtml(s.rest, { proseHtml, escape, indentOf, declarationLine })}</div>`);'],
  // Scannable code pages (scan.py, unscan.js): every printed line is TypeScript. A comment set as prose opens with a
  // pale "/*" hanging in the line-number gutter and closes with "*/" after its last word; the running head is a
  // // comment (scan.py prints each code page's folio as one, with the page's checksum).
  // A section's comment closes after its call tree, or after its heading if it has none.
  ['      parts.push(`<h2 id="${s.id}"><span class="sid">${s.id}</span> ${escape(s.name)}<span class="at">line ${seg.start + 1}</span></h2>`);\n'
    + '      parts.push(`<div class="prose">${callTreeHtml(s.rest, { proseHtml, escape, indentOf, declarationLine })}</div>`);',
    '      const tree = callTreeHtml(s.rest, { proseHtml, escape, indentOf, declarationLine });\n'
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
// its lines (the title comment counts with S0), this section's dark. It is inside the heading's comment.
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
    || ts.isTypeAliasDeclaration(d) || ts.isMethodDeclaration(d)
    || ((ts.isVariableDeclaration(d) || ts.isBindingElement(d)) && topVar(d));
  const target = new Int32Array(source.length);
  const top = new Map();
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const d = checker.getSymbolAtLocation(node)?.declarations?.[0];
      if (d && linked(d) && d.name && d.getSourceFile() === file) {
        if (!ts.isMethodDeclaration(d)) top.set(node.text, lineAt(d.name));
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
  ['import { callTreeCss, callTreeHtml } from "../variants/engine-noprose/call-tree-html.js";',
    'import { callTreeCss, callTreeHtml } from "../variants/engine-noprose/call-tree-html.js";\n'
    + 'import { engineAppendix } from "../variants/engine-noprose/appendix/engines-appendix.js";\n'
    + "const appendix = engineAppendix();"],
  ["<style>${CSS}</style></head><body>", "<style>${CSS}${appendix.css}</style></head><body>"],
  ["${withNotes ? listingsIndex(pages)", "${appendix.html}\n${withNotes ? listingsIndex(pages)"],
  ['<tr><td></td><td><a href="#listings">Listings</a>', '<tr><td></td><td><a href="#appendix">Appendix</a></td>'
    + '<td class="about"><a href="#appendix">Chal, Gaia, Lc0/Maia and Stockfish</a></td><td></td></tr>\n'
    + '<tr><td></td><td><a href="#listings">Listings</a>'],
  // The edition on the title page: engine.ts's last commit, asked of the repo rather than the scratch tree.
  ['"--", "engine.ts"], { cwd: root,', `"--", "engine.ts"], { cwd: ${JSON.stringify(root)},`],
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
  outPath = resolve(here, "engine-noprose-6x9.pdf"), stageName = "engine-noprose-build", dirs = [],
  notesPatches = [], printerPatches = [], notePagesPatches = [],
} = {}) {
  if (!checkTrees(resolve(here, "engine-noprose.ts")).ok)
    throw new Error("the call trees differ from the code: bun extra/variants/engine-noprose/call-trees.js --write");
  // The book is built in a scratch copy of the repo's layout, so no file in the repo is changed. It sits
  // under node_modules, so the tools still find typescript there.
  const stage = resolve(root, "node_modules", ".cache", stageName);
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
    [here, ...dirs].forEach((dir) => copyIn(dir, (path) => !path.endsWith(".pdf")));
    copyFileSync(resolve(here, "engine-noprose.ts"), staged(enginePath));
    const notes = readFileSync(notesPath, "utf8");
    const anchored = Object.entries(ANCHORS).reduce((text, [from, to]) => text.split(from).join(to), notes);
    writeFileSync(staged(notesPath), patched(anchored, [...PATCHES, ...notesPatches]));
    writeFileSync(staged(printerPath), patched(readFileSync(printerPath, "utf8"), [...PRINTER_PATCHES, ...printerPatches]));
    writeFileSync(staged(notePagesPath), patched(readFileSync(notePagesPath, "utf8"), [...NOTE_PAGES_PATCHES, ...notePagesPatches]));
    const run = spawnSync(process.execPath, [staged(printerPath), "--6x9"], { cwd: stage, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`print-engine.js failed:\n${run.stderr.slice(-2000)}`);
    copyFileSync(staged(bookPath), outPath);
    const stamp = spawnSync("python", [resolve(here, "scan.py"), "stamp", outPath], { encoding: "utf8" });
    if (stamp.status !== 0) throw new Error(`scan.py stamp failed:\n${stamp.stderr.slice(-2000)}`);
    console.log((run.stdout.match(/\(\d+ pages\)/) ?? [""])[0], `wrote ${outPath}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) buildBook();
