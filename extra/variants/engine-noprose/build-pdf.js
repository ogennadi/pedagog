// The 6x9 book of engine-noprose.ts:  bun extra/variants/engine-noprose/build-pdf.js
// Writes engine-noprose-6x9.pdf beside this file, on portrait 6x9 pages (print-engine.js --6x9).
// print-engine.js typesets the engine.ts beside its tools, so this copies the tools into a scratch tree,
// puts engine-noprose.ts there as engine.ts and patches the tools there (the notes re-anchored on code, as
// their prose anchors are gone). Nothing in the repo is modified but the PDF written here.
// Its own note pages (glossary, measurements) are in notes-noprose.js.
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { checkTrees } from "./call-trees.js";

const here = dirname(Bun.main);
const root = resolve(here, "..", "..", "..");
const enginePath = resolve(root, "engine.ts");
const toolsDir = resolve(root, "extra", "tools");
const notesPath = resolve(toolsDir, "print-notes.js");
const printerPath = resolve(toolsDir, "print-engine.js");
const notePagesPath = resolve(toolsDir, "note-pages.py");
const bookPath = resolve(root, "print", "engine-6x9.pdf");
const outPath = resolve(here, "engine-noprose-6x9.pdf");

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
  ["after ${numbered(before.slice(-3), BLIND_PLY - 3)}.\nWhite&rsquo;s knight on d6 is free: <code>${BLUNDER}</code> takes it.",
    "after ${numbered(before.slice(-4), BLIND_PLY - 4)}.\nBlack&rsquo;s queen on b2 is free: <code>${BLUNDER}</code> takes it."],
  ["${skill.vision}, so Black never tries it, at any depth,", "${skill.vision}, so White never tries it, at any depth,"],
  ["misses the knight again.</p>", "misses the queen again.</p>"],
  ['.join(" and ")}. Replay the game', '.join(", ")}. Replay the game'],
  ["for the capture Black overlooks and the move it plays.", "for the capture White overlooks and the move it plays."],
  ["the same position, Black&rsquo;s search drops ${unseen.map((m) => `<code>${m}</code>`).join(\" and \")} at the root, and\nbelow <code>f6e4</code> imagines a White who never plays",
    "the same position, White&rsquo;s search drops ${unseen.length} moves at the root, and\nbelow <code>g4f5</code> imagines a Black who never plays"],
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
  // Listings: keywords in plain weight; the name being defined (type, interface, class, function, method) in bold.
  [".kw { font-weight: bold; }", `.kw { font-weight: normal; }
.dn { font-weight: bold; background: #e4e4e4; padding: 0 0.15em;
  margin: 0 -0.15em; border-radius: 1.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
\${callTreeCss}`],
  ['const CLASS_NAMES = ["", "kw", "cm", "st", "nu"];', 'const CLASS_NAMES = ["", "kw", "cm", "st", "nu", "dn"];\nconst DN = 5;'],
  ["const classes = charClasses(source);", `const classes = markDefinitions(charClasses(source));
function markDefinitions(scanned) {
  const marked = scanned.slice();
  const file = ts.createSourceFile("engine.ts", source, ts.ScriptTarget.Latest, true);
  const defines = (node) => ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isClassDeclaration(node)
    || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node);
  const visit = (node) => {
    if (defines(node) && node.name) marked.fill(DN, node.name.getStart(file), node.name.getEnd());
    ts.forEachChild(node, visit);
  };
  visit(file);
  return marked;
}`],
  // The call tree under each section heading sits in a pale panel, so it does not read as the first code.
  [".prose { break-after: avoid; }", `.prose { break-after: avoid; }
h2 + .prose { background: #f2f2f2; border: 0.5pt solid #bbb; border-radius: 2pt; padding: 0.1em 0.9em 0.55em;
  box-decoration-break: clone; -webkit-box-decoration-break: clone; }
h2 + .prose + pre.code { margin-top: 1.6em; }`],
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
];
// Multi-line patches are written with \n; they match a CRLF file with its own line endings.
const patched = (text, patches) => patches.reduce((t, [rawFrom, to]) => {
  const from = t.includes("\r\n") ? rawFrom.replace(/\r?\n/g, "\r\n") : rawFrom;
  if (t.split(from).length !== 2) throw new Error(`patch does not match once: ${from}`);
  return t.replace(from, () => to);
}, text);

if (!checkTrees(resolve(here, "engine-noprose.ts")).ok)
  throw new Error("the call trees differ from the code: bun extra/variants/engine-noprose/call-trees.js --write");
// The book is built in a scratch copy of the repo's layout, so no file in the repo is changed. It sits
// under node_modules, so the tools still find typescript there.
const stage = resolve(root, "node_modules", ".cache", "engine-noprose-build");
const staged = (path) => resolve(stage, relative(root, path));
const copyIn = (path, filter) => cpSync(path, staged(path), { recursive: true, filter });
rmSync(stage, { recursive: true, force: true });
try {
  mkdirSync(staged(toolsDir), { recursive: true });
  readdirSync(toolsDir, { withFileTypes: true }).filter((e) => e.isFile())
    .forEach((e) => copyFileSync(resolve(toolsDir, e.name), staged(resolve(toolsDir, e.name))));
  copyIn(resolve(root, "extra", "web", "vendor", "pieces"));
  copyIn(resolve(root, "extra", "variants", "engine-classic", "engine-classic.ts"));
  copyIn(here, (path) => !path.endsWith(".pdf"));
  copyFileSync(resolve(here, "engine-noprose.ts"), staged(enginePath));
  const notes = readFileSync(notesPath, "utf8");
  const anchored = Object.entries(ANCHORS).reduce((text, [from, to]) => text.split(from).join(to), notes);
  writeFileSync(staged(notesPath), patched(anchored, PATCHES));
  writeFileSync(staged(printerPath), patched(readFileSync(printerPath, "utf8"), PRINTER_PATCHES));
  writeFileSync(staged(notePagesPath), patched(readFileSync(notePagesPath, "utf8"), NOTE_PAGES_PATCHES));
  const run = spawnSync(process.execPath, [staged(printerPath), "--6x9"], { cwd: stage, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`print-engine.js failed:\n${run.stderr.slice(-2000)}`);
  copyFileSync(staged(bookPath), outPath);
  console.log((run.stdout.match(/\(\d+ pages\)/) ?? [""])[0], `wrote ${outPath}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
