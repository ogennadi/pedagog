// The Pedagog manual, 6x9:  bun extra/variants/engine-manual/build-pdf.js
// The noprose book (engine-noprose/build-pdf.js) rearranged: its notes, with the manual's own pages
// (manual-sheets.js), come first in five parts, and the code follows whole, undivided by notes.
// Writes engine-manual-6x9.pdf beside this file.
import { resolve } from "node:path";
import { buildBook } from "../engine-noprose/build-pdf.js";

const here = import.meta.dir;

// print-notes.js: the notes in the manual's order, and where each part opens.
const notesPatches = [
  ['import { noproseSheets, edgeSamples } from "../variants/engine-noprose/notes-noprose.js";',
    'import { noproseSheets, edgeSamples } from "../variants/engine-noprose/notes-noprose.js";\n'
    + 'import { manualBook } from "../variants/engine-manual/manual-sheets.js";'],
  ["const sheets = [...noproseSheets(", "const codeOrder = [...noproseSheets("],
  [".sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));",
    ".sort((a, b) => lineOf(a.anchor) - lineOf(b.anchor));\n  const sheets = manualBook(codeOrder, { engine, escape });"],
  ["html, anchors: sheets.map((s) => s.anchor), css: CSS,",
    "html, anchors: sheets.map((s) => s.anchor), css: CSS,\n"
    + "    parts: sheets.flatMap((s, k) => s.part0 ? [{ k, ...s.part0 }] : []),\n"
    + "    code: sheets.flatMap((s, k) => codeOrder.includes(s) ? [k] : []),"],
];

// print-engine.js: the parts on the title page, by page; the notes' running head; part openers for note-pages.py.
const printerPatches = [
  ["function titlePage() {", "const partRows = (pages) => notesData.parts.map((p) => `<tr><td class=\"sid\">${p.number}</td>`\n"
    + "  + `<td>${p.title}</td><td class=\"about\">${p.about}</td><td class=\"at\">${pages[p.k] ? `p.&nbsp;${pages[p.k]}` : \"\"}</td></tr>`)\n"
    + "  .join(\"\\n\") + \"\\n\";\nfunction titlePage(pages = []) {"],
  ["${titlePage()}", "${titlePage(pages)}"],
  ["<th>line</th></tr>\n${rows}", "<th></th></tr>\n${partRows(pages)}${rows}"],
  ['<a href="#${t.id}">${startLine(t.id)}</a>', '<a href="#${t.id}">line&nbsp;${startLine(t.id)}</a>'],
  // The code's sections sit inside Part V.
  ['const rows = toc.map((t) => `<tr><td class="sid">', 'const rows = toc.map((t) => `<tr class="sub"><td class="sid">'],
  ['<table class="toc">', '<style>.toc tr.sub td.sid, .toc tr.sub td:nth-child(2) { padding-left: 1.2em; } .toc tr.sub td:nth-child(2) { white-space: nowrap; }</style><table class="toc">'],
  ['@top-right { content: "Notes";', '@top-right { content: "Manual";'],
  // Running heads by part (parts.js), and cross-references: a sheet's "line N" links to the code, and each code
  // section's heading gives the page of its first note.
  ['import { notes } from "./print-notes.js";',
    'import { notes } from "./print-notes.js";\nimport { partPages, linkLines, lineTargets, codeIds, sectionNotes } from "../variants/engine-manual/parts.js";'],
  ["function render() {", "function render(pages = []) {\n"
    + "  const noted = sectionNotes({ toc, lines, section: SECTION, anchors: notesData.anchors, code: notesData.code, pages });"],
  ['<span class="at">line ${seg.start + 1}${bare ? CLOSE : ""}</span>',
    '<span class="at">line ${seg.start + 1}${noted[s.id] ? ` &middot; notes p.&nbsp;${noted[s.id]}` : ""}${bare ? CLOSE : ""}</span>'],
  ["${linkDefs(render())}", "${linkDefs(render(pages))}"],
  ['Types, classes and functions</a></td><td></td></tr></table>',
    'Types, classes and functions</a></td><td></td></tr></table>${lineTargets(notesData.html, codeIds(render()))}'],
  ["${curlyProse(linkDefs(notesBody, NOTE_LINK)).replace(/<section class=\"note\">/g,\n"
    + "  '$&<div class=\"note-mark\">NOTESTARTMARK</div>')}",
  "${curlyProse(linkDefs(linkLines(notesBody, NOTE_LINK, codeIds(render())), NOTE_LINK)).replace(/<section class=\"note\">/g,\n"
    + "  partPages(notesData.parts).sections('<div class=\"note-mark\">NOTESTARTMARK</div>'))}"],
  ["section.note { page: note; zoom:", "${partPages(notesData.parts).css}\nsection.note { page: note; zoom:"],
  ["sideways: Boolean(PAGE.sideways), book: PAGE.size !== \"letter\" }));",
    "sideways: Boolean(PAGE.sideways), book: PAGE.size !== \"letter\", opens: notesData.parts.map((p) => p.k) }));"],
];

// note-pages.py: every note after the title page, in order, a part opening on a right-hand page; a note may
// run over several pages.
const notePagesPatches = [
  ['spans = note_spans(notes, len(anchors), anchors_file.get("sideways", False))',
    "spans = note_spans(notes, len(anchors), True)"],
  ['after =  place_notes(source, anchors, anchors_file["lines"], anchors_file["clean"])',
    "after = {0: list(range(len(anchors)))}"],
  ['        order.extend(("note", k, n) for k in after.get(i, []) for n in range(spans[k][0], spans[k][1] + 1))',
    "        for k in after.get(i, []):\n"
    + '            if k in anchors_file.get("opens", []) and len(order) % 2 == 1:\n'
    + '                order.append(("blank", i, i))\n'
    + '            order.extend(("note", k, n) for n in range(spans[k][0], spans[k][1] + 1))'],
  // The bookmarks: the parts at the top, the code's sections (and the appendix and indexes) inside Part V.
  ['            add(1 if kind == "code" else 2, title, p + 1)', '            add(1 if kind == "note" else 2, title, p + 1)'],
  ["                    add(2, title, p + 1)", "                    add(3, title, p + 1)"],
];

buildBook({
  outPath: resolve(here, "engine-manual-6x9.pdf"), stageName: "engine-manual-build", dirs: [here],
  notesPatches, printerPatches, notePagesPatches,
});
