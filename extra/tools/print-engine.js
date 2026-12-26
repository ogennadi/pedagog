// Typeset engine.ts for printing:  bun extra/tools/print-engine.js [--html-only] [--no-notes] [--7x10 | --6x9]
// Writes print/engine.html and print/engine.pdf (gitignored). The PDF is printed by headless Edge or Chrome,
// then note-pages.py (Python + PyMuPDF) puts each note page from print-notes.js right after the code page it
// annotates; --no-notes leaves them out. Note and index pages get a hairline frame, open at the spine, and a grey
// tab on the outer edge; code pages neither. In a book size each section starts on an odd page.
// Section and subsection comments (S0..S6 banners, "---- X ----") become serif prose; every other comment
// stays in the code. Sections start a new page with a running header; code keeps the file's line numbers (every fifth one shown) and keywords are bold.
// A contents page and an index of declarations give line numbers, which match the file. A function or method named in
// prose or notes, as `name()`, links to its declaration. --7x10 and --6x9 typeset for a book page instead of
// Letter (print/engine-7x10.pdf, print/engine-6x9.pdf): code smaller, the notes scaled to fit.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { notes } from "./print-notes.js";

const root = resolve(import.meta.dir, "..", "..");
const outDir = resolve(root, "print");
const source = readFileSync(resolve(root, "engine.ts"), "utf8").replace(/\r\n/g, "\n");
const lines = source.replace(/\n$/, "").split("\n");

// The page: Letter, or a book page with smaller code (80 columns must fit) and the note pages scaled down to keep
// their layout. --6x9-side sets the book sideways: landscape 9x6 pages with large-print (12pt) code, turned in
// the finished book, the title page too.
const PAGES = {
  "--7x10": { size: "7in 10in", margin: [0.65, 0.65, 0.6, 0.65], code: 8.5, notesZoom: 0.85, suffix: "-7x10" },
  "--6x9": { size: "6in 9in", margin: [0.55, 0.5, 0.55, 0.5], code: 7.6, notesZoom: 0.7, suffix: "-6x9" },
  "--6x9-side": { size: "9in 6in", margin: [0.55, 0.5, 0.55, 0.55], code: 12, notesZoom: 1, suffix: "-6x9-side",
    sideways: true },
};
const PAGE = PAGES[process.argv.find((arg) => arg in PAGES)] ??
  { size: "letter", margin: [0.7, 0.6, 0.65, 0.7], code: 9, notesZoom: 1, suffix: "" };
// The sideways book sets one type scale around its large-print code, on code and note pages alike (the notes
// unzoomed): prose 11pt, code in the notes 9.5pt, captions and small print 8.5pt, headings 18pt and 13pt.
const SIDEWAYS_CSS = `
html { font-size: 11pt; }
h2 { font-size: 18pt; }
h3 { font-size: 13pt; }
section.index p.intro { font-size: 11pt; }
body section.title { display: grid; grid-template-columns: 3.3in 1fr; grid-template-rows: auto 1fr; column-gap: 0.45in; }
body section.title h1 { grid-area: 1 / 1; margin: 0.6in 0 0.08in; font-size: 30pt; }
body section.title h1.illum { font: 34pt Centaur, "Goudy Old Style", serif; letter-spacing: 0.06em; color: #000; }
body section.title h1.illum b { font: 52pt "Old English Text MT", serif; color: #000;
  border: 0.75pt solid #000; padding: 0 0.06em; margin-right: 0.04em; vertical-align: -0.1em; }
body section.title .edition { grid-area: 2 / 1; margin: 0; }
body section.title .prose { grid-area: 2 / 1; margin: 0.45in 0 0; max-width: none; font-size: 10pt; }
body section.title h2.contents { grid-area: 1 / 2; align-self: end; margin: 0 0 0.25em; max-width: none; }
body section.title .toc { grid-area: 2 / 2; align-self: start; margin: 0; width: 100%; font-size: 9.5pt; }
`;
// ... and at most six board positions to a page.
const SIDEWAYS_NOTES_CSS = `
section.note > :is(p, ul, ol) { max-width: 36em; }
section.note h3 { font-size: 13pt; }
p.figcap, table.cmp caption, table.cmp th, table.zkey caption, .diagrams figcaption, .psq figcaption, ol.cmp-notes,
  p.cmp-key, p.credit, .ref, .small, .url, pre.out.small, table.session td.n { font-size: 8.5pt; }
table.cmp td pre, table.session pre, pre.in, pre.out, pre.ops, .dpair pre.in { font-size: 9.5pt; }
.dpair { --line: 11.4pt; --in-line: 11.4pt; }
table.cmp { width: auto; }
table.cmp.short { break-inside: avoid; }
table.cmp tr.brk { break-before: page; }
section.note > ol.cmp-notes { columns: 2; column-gap: 2em; max-width: none; margin-bottom: 0.2em; }
ol.cmp-notes li { break-inside: avoid; }
.dpair { display: grid; grid-template-columns: max-content max-content; column-gap: 2.2em; break-inside: avoid; }
.zobknight { break-before: page; width: 5.4in; }
table.cmp td.theirs { width: auto; }
table.cmp td.theirs pre { white-space: pre-wrap; } /* the textbook side wraps so ours keeps its lines whole */
svg.tree { width: 470pt; height: auto; margin-top: 0.3em; }
table.cmp td { padding: 0.1em 1em 0.1em 0; }
table.session td.t { width: auto; padding-right: 1.4em; }
.positions { display: block; }
.positions .six { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, auto); grid-auto-flow: column; gap: 0.7em 1.5em; break-inside: avoid; contain: paint; }
.positions .six:not(:last-child) { break-after: page; }
.positions .diagram { grid-template-columns: 8pt 1in; grid-template-rows: 1in 9pt; font-size: 7pt; }
.positions .board { width: 1in; height: 1in; }
.pos { font-size: 8.5pt; display: grid; grid-template-columns: max-content 1fr; grid-template-rows: auto auto 1fr; column-gap: calc(13pt + 0.8em); align-content: start; }
.pos > .diagram { grid-row: 1 / span 3; } .pos > p { grid-column: 2; }
.pos .name { font-size: 9.5pt; margin-top: 0 !important; }
`;

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Typographic quotes in prose: a quote opens after a space, bracket or dash and closes otherwise, so an
// apostrophe is a closing single quote. Each quote, and each hex number such as 0x88, gets a face that sits
// better in Cambria text (.q and .hexnum). Tags, code and preformatted text are left alone.
const QUOTE_ENTITIES = { "&ldquo;": "\u201C", "&rdquo;": "\u201D", "&lsquo;": "\u2018", "&rsquo;": "\u2019" };
const curly = (html) => html.split(/(<code>[\s\S]*?<\/code>|<pre[\s\S]*?<\/pre>|<svg[\s\S]*?<\/svg>|<[^>]*>)/).map((part, i) =>
  i % 2 === 1 ? part : part
    .replace(/&[lr][sd]quo;/g, (e) => QUOTE_ENTITIES[e])
    .replace(/(^|[\s([{\u2014\u2013-])"/g, "$1\u201C").replace(/"/g, "\u201D")
    .replace(/(^|[\s([{\u2014\u2013-])'/g, "$1\u2018").replace(/'/g, "\u2019")
    .replace(/\b0x[0-9A-Fa-f]+\b/g, '<span class="hexnum">$&</span>')
    .replace(/[\u201C\u201D\u2018\u2019]/g, '<span class="q">$&</span>')).join("");
// The notes are hand-written HTML: only their running text, not their tables or diagrams.
const curlyProse = (html) => html.replace(/<(p|h2|h3|li|figcaption)\b[^>]*>[\s\S]*?<\/\1>/g, curly);

/* ---- Highlighting: a class per character, from TypeScript's scanner. */

const CLASS_NAMES = ["", "kw", "cm", "st", "nu"];
const KW = 1, CM = 2, ST = 3, NU = 4;

function charClasses(text) {
  const classes = new Uint8Array(text.length);
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text);
  const templateBraces = [];
  let previous = ts.SyntaxKind.Unknown;
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (kind === ts.SyntaxKind.OpenBraceToken && templateBraces.length > 0) templateBraces[templateBraces.length - 1]++;
    if (kind === ts.SyntaxKind.CloseBraceToken && templateBraces.length > 0) {
      if (templateBraces[templateBraces.length - 1] === 0) {
        kind = scanner.reScanTemplateToken(false);
        if (kind === ts.SyntaxKind.TemplateTail) templateBraces.pop();
      } else templateBraces[templateBraces.length - 1]--;
    }
    if ((kind === ts.SyntaxKind.SlashToken || kind === ts.SyntaxKind.SlashEqualsToken) && !endsOperand(previous)) {
      kind = scanner.reScanSlashToken();
    }
    if (kind === ts.SyntaxKind.TemplateHead) templateBraces.push(0);
    const cls = classOf(kind);
    if (cls !== 0) classes.fill(cls, scanner.getTokenStart(), scanner.getTokenEnd());
    if (!isTrivia(kind)) previous = kind;
  }
  return classes;
}

function isTrivia(kind) {
  return kind >= ts.SyntaxKind.FirstTriviaToken && kind <= ts.SyntaxKind.LastTriviaToken;
}

function endsOperand(kind) {
  return kind === ts.SyntaxKind.Identifier || kind === ts.SyntaxKind.NumericLiteral ||
    kind === ts.SyntaxKind.StringLiteral || kind === ts.SyntaxKind.CloseParenToken ||
    kind === ts.SyntaxKind.CloseBracketToken || kind === ts.SyntaxKind.ThisKeyword;
}

function classOf(kind) {
  if (kind === ts.SyntaxKind.SingleLineCommentTrivia || kind === ts.SyntaxKind.MultiLineCommentTrivia) return CM;
  if (kind >= ts.SyntaxKind.FirstKeyword && kind <= ts.SyntaxKind.LastKeyword) return KW;
  if (kind === ts.SyntaxKind.StringLiteral || kind === ts.SyntaxKind.RegularExpressionLiteral ||
    (kind >= ts.SyntaxKind.FirstTemplateToken && kind <= ts.SyntaxKind.LastTemplateToken)) return ST;
  if (kind === ts.SyntaxKind.NumericLiteral) return NU;
  return 0;
}

const classes = charClasses(source);
const lineStarts = lines.reduce((starts, line) => [...starts, starts[starts.length - 1] + line.length + 1], [0]);

function codeLine(index) {
  const start = lineStarts[index], text = lines[index];
  let html = "";
  for (let i = 0; i < text.length;) {
    let j = i + 1;
    while (j < text.length && classes[start + j] === classes[start + i]) j++;
    const cls = CLASS_NAMES[classes[start + i]], part = escape(text.slice(i, j));
    html += cls === "" ? part : `<span class="${cls}">${part}</span>`;
    i = j;
  }
  const number = index + 1;
  const gutter = number % 5 === 0 ? String(number).padStart(4) : "    ";
  return `<span class="ln" id="L${index + 1}">${gutter}</span>  ${html}`;
}

/* ---- Splitting the file into headings and code. */

// Lines a note page may follow without cutting into a declaration: the last line of each top-level statement
// or class method, and any blank lines after it.
function cleanBreaks() {
  const file = ts.createSourceFile("engine.ts", source, ts.ScriptTarget.Latest);
  const endLine = (node) => file.getLineAndCharacterOfPosition(node.end).line + 1;
  const ends = file.statements.flatMap((s) => ts.isClassDeclaration(s)
    ? [...s.members.filter((m) => !ts.isPropertyDeclaration(m)).map(endLine), endLine(s)] : [endLine(s)]);
  const clean = new Set(ends);
  lines.forEach((line, i) => { if (line.trim() === "" && clean.has(i)) clean.add(i + 1); });
  return [...clean].sort((a, b) => a - b);
}

// A top-level block comment that stands alone: from a line starting "/*" to the line ending "*/".
function blockCommentAt(index) {
  if (!lines[index].startsWith("/*")) return null;
  if (/^\/\*\*.*\*\/\s*$/.test(lines[index])) return null;
  let end = index;
  while (end < lines.length && !lines[end].includes("*/")) end++;
  return /\*\/\s*$/.test(lines[end]) ? end : null;
}

function segments() {
  const result = [];
  let code = [];
  const flush = () => {
    const trimmed = trimBlank(code);
    if (trimmed.length > 0) result.push({ kind: "code", lines: trimmed });
    code = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const end = blockCommentAt(i);
    const heading = end !== null && (i === 0 || sectionOf(i, end) !== null || subsectionOf(i, end) !== null);
    if (heading) {
      flush();
      result.push({ kind: "comment", start: i, end });
      i = end;
    } else if (/^\/\/ ---- /.test(lines[i])) {
      flush();
      result.push({ kind: "comment", start: i, end: i });
    } else code.push(i);
  }
  flush();
  return result;
}

function trimBlank(indices) {
  const blank = (i) => lines[i].trim() === "";
  let from = 0, to = indices.length;
  while (from < to && blank(indices[from])) from++;
  while (to > from && blank(indices[to - 1])) to--;
  return indices.slice(from, to);
}

/* ---- Comments into prose. */

// The comment's text lines, with the "/*" and "*/" marks blanked so the indentation is kept.
function commentText(start, end) {
  return lines.slice(start, end + 1).map((line, k) => {
    const opened = k === 0 ? line.replace(/^(\/\*\*?|\/\/)/, (mark) => " ".repeat(mark.length)) : line;
    return k === end - start ? opened.replace(/\s*\*\/\s*$/, "") : opened;
  });
}

const indentOf = (line) => line.length - line.trimStart().length;
const isRule = (line) => /^\s*[=-]{8,}\s*$/.test(line);

function inline(text) {
  return curly(escape(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/(\S) {2}(\S.*?\S)([.,]?) {2}(?=\S)/g, "$1 <code>$2</code>$3 ")
    .replace(/\b([A-Za-z_][A-Za-z0-9_.]*\(\))/g, "<code>$1</code>"));
}

// Paragraphs at the comment's own indentation are reflowed; indented or aligned lines (tables,
// diagrams, hanging lists) stay as they are, in monospace. A line ending ":" introduces such a block.
function proseHtml(textLines) {
  const body = textLines.filter((line) => !isRule(line));
  const nonBlank = body.filter((line) => line.trim() !== "");
  if (nonBlank.length === 0) return "";
  const base = Math.min(...nonBlank.map(indentOf));
  const paragraphs = body.join("\n").split(/\n\s*\n/).map((p) => p.split("\n").filter((l) => l.trim() !== ""));
  return paragraphs.filter((p) => p.length > 0).map((paragraph) => {
    const plain = (line, k) => indentOf(line) === base && !/\S {3,}\S/.test(line) &&
      !(k + 1 < paragraph.length && indentOf(paragraph[k + 1]) > base && !line.trimEnd().endsWith(":"));
    const blocks = [];
    paragraph.forEach((line, k) => {
      const kind = plain(line, k) ? "p" : "pre";
      const last = blocks[blocks.length - 1];
      if (last !== undefined && last.kind === kind) last.lines.push(line);
      else blocks.push({ kind, lines: [line] });
    });
    return blocks.map((block) => block.kind === "p"
      ? `<p>${inline(block.lines.map((l) => l.trim()).join(" "))}</p>`
      : `<pre class="figure">${escape(block.lines.map((l) => l.slice(base)).join("\n"))}</pre>`).join("\n");
  }).join("\n");
}

/* ---- Sections. */

const SECTION = /^\s*(S\d)\s{2,}(.+?)\s*$/;
const toc = lines.slice(0, 30).map((line) => line.match(/^\s+(S\d)\s{2,}(.+?)\s{2,}(.+)$/)).filter(Boolean)
  .map(([, id, name, about]) => ({ id, name, about }));

function sectionOf(start, end) {
  const text = commentText(start, end);
  if (!isRule(text[0]) && !/^\s*=+/.test(text[0])) return null;
  const heading = text.slice(0, 4).find((line) => SECTION.test(line));
  if (heading === undefined) return null;
  const [, id] = heading.match(SECTION);
  const entry = toc.find((t) => t.id === id);
  const rest = text.slice(text.indexOf(heading) + 1);
  return { id, name: entry === undefined ? heading.trim() : entry.name, rest };
}

function subsectionOf(start, end) {
  const text = commentText(start, end);
  const match = text[0].match(/^\s*-{4}\s+(.*?)\s*(-{3,})?\s*$/);
  if (match === null) return null;
  const [titlePart, ...lead] = match[2] === undefined && match[1].includes(":")
    ? [match[1].slice(0, match[1].indexOf(":")), match[1].slice(match[1].indexOf(":") + 1).trim()]
    : [match[1]];
  const first = lead.length > 0 && lead[0] !== "" ? ["   " + lead[0][0].toUpperCase() + lead[0].slice(1)] : [];
  return { title: titlePart.replace(/\.$/, ""), rest: [...first, ...text.slice(1)] };
}

/* ---- The index: top-level declarations and class members, with their lines. */

function declarations() {
  const file = ts.createSourceFile("engine.ts", source, ts.ScriptTarget.Latest, true);
  const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const result = [];
  const add = (name, node, within) => result.push({ name, line: lineOf(node), within });
  // A function named inside another (`const report = (...) => ...` in think) is listed with the one it is in.
  const addLocals = (within, body) => {
    const visit = (node) => {
      const init = ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) ? node.initializer : undefined;
      if (init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) add(node.name.text, node.name, within);
      else if (ts.isFunctionDeclaration(node) && node.name) add(node.name.text, node.name, within);
      ts.forEachChild(node, visit);
    };
    if (body) ts.forEachChild(body, visit);
  };
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      add(statement.name.text, statement.name);
      addLocals(statement.name.text, statement.body);
    } else if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      add(statement.name.text, statement.name);
    } else if (ts.isClassDeclaration(statement) && statement.name) {
      add(statement.name.text, statement.name);
      for (const member of statement.members) {
        if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name)) {
          add(`${statement.name.text}.${member.name.text}`, member.name);
          addLocals(`${statement.name.text}.${member.name.text}`, member.body);
        }
      }
    }
  }
  return result.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/* ---- The page. */

// Code split at blank lines before a top-level line, or before a member in a class body, so a declaration and its
// comment stay on one page.
function topLevelGroups(indices) {
  const groups = [[]];
  let inClass = false;
  indices.forEach((index, k) => {
    const next = indices[k + 1];
    if (/^(export )?class\b/.test(lines[index])) inClass = true;
    else if (/^\S/.test(lines[index])) inClass = false;
    const member = next !== undefined && (/^\S/.test(lines[next]) || (inClass && /^  \S/.test(lines[next])));
    if (lines[index].trim() === "" && member) groups.push([]);
    else groups[groups.length - 1].push(index);
  });
  return groups.filter((group) => group.length > 0);
}

// Code lines on a page; a group longer than a page that fits on two starts a page, so it is split only once.
const PAGE_HEIGHT = PAGE.size === "letter" ? 11 : parseFloat(PAGE.size.split(" ")[1]);
const PAGE_LINES = Math.floor((PAGE_HEIGHT - PAGE.margin[0] - PAGE.margin[2]) * 72 / (PAGE.code * 1.17));

function render() {
  const parts = [];
  let inSection = false;
  const openSection = (id) => {
    if (inSection) parts.push("</section>");
    parts.push(`<section class="chapter" style="page: ${id}">`);
    inSection = true;
  };
  for (const seg of segments()) {
    if (seg.kind === "code") {
      for (const group of topLevelGroups(seg.lines)) {
        const long = group.length > PAGE_LINES && group.length <= 2 * PAGE_LINES ? " long two"
          : group.length > 20 ? " long" : "";
        parts.push(`<pre class="code${long}">${group.map(codeLine).join("\n")}</pre>`);
      }
      continue;
    }
    if (seg.start === 0) continue;
    const s = sectionOf(seg.start, seg.end);
    if (s !== null) {
      openSection(s.id);
      parts.push(`<h2 id="${s.id}"><span class="sid">${s.id}</span> ${escape(s.name)}<span class="at">line ${seg.start + 1}</span></h2>`);
      parts.push(`<div class="prose">${proseHtml(s.rest)}</div>`);
      continue;
    }
    const sub = subsectionOf(seg.start, seg.end);
    if (sub !== null) {
      parts.push(`<h3>${inline(sub.title)}</h3>`);
      const html = proseHtml(sub.rest);
      if (html !== "") parts.push(`<div class="prose">${html}</div>`);
    }
  }
  if (inSection) parts.push("</section>");
  return parts.join("\n");
}

function titlePage() {
  const intro = commentText(0, blockCommentAt(0));
  const from = intro.findIndex((line) => /P E D A G O G/.test(line)) + 1;
  const to = intro.findIndex((line) => /TABLE OF CONTENTS/.test(line));
  const startLine = (id) => lines.findIndex((line, i) => SECTION.test(line) && line.trim().startsWith(id) &&
    i > 0 && /^\/\* =+/.test(lines[i - 1]));
  // The section's first line of code, past its heading and any comments.
  const firstCode = (id) => {
    let inComment = true;
    for (let i = startLine(id); i < lines.length; i++) {
      const t = lines[i].trim();
      if (inComment) inComment = !t.includes("*/");
      else if (t.startsWith("/*")) inComment = !t.includes("*/");
      else if (t !== "" && !t.startsWith("//")) return i + 1;
    }
  };
  const rows = toc.map((t) => `<tr><td class="sid">${t.id}</td><td><a href="#${t.id}">${escape(t.name)}</a></td>` +
    `<td class="about"><a href="#${t.id}">${escape(t.about)}</a></td><td class="at"><a href="#${t.id}">${firstCode(t.id)}</a></td></tr>`).join("\n");
  const commit = spawnSync("git", ["log", "-1", "--format=%h %cs", "--", "engine.ts"], { cwd: root, encoding: "utf8" })
    .stdout.trim();
  const [hash, day] = commit.split(" ");
  // The variant typeset here, named by its folder: extra/variants/engine-pencil.
  const variant = "pencil";
  const monthYear = new Date(`${day}T12:00:00`).toLocaleString("en-US", { month: "long", year: "numeric" });
  return `<section class="title">
${PAGE.sideways ? `<h1 class="illum"><b>P</b>edagog</h1>` : "<h1>P&#8202;E&#8202;D&#8202;A&#8202;G&#8202;O&#8202;G</h1>"}
<p class="edition">${escape(hash)} &middot; &ldquo;${variant}&rdquo; &middot; ${monthYear}</p>
<div class="prose">${proseHtml(intro.slice(from, to))}</div>
<h2 class="contents">Contents</h2>
<table class="toc"><tr><th></th><th></th><th></th><th>line</th></tr>
${rows}${withNotes ? `
<tr><td></td><td><a href="#listings">Listings</a></td><td class="about"><a href="#listings">Our code beside published versions</a></td><td></td></tr>
<tr><td></td><td><a href="#figures">Figures</a></td><td class="about"><a href="#figures">Every other figure</a></td><td></td></tr>
<tr><td></td><td><a href="#positions">Positions</a></td><td class="about"><a href="#positions">Every board diagram, with its FEN</a></td><td></td></tr>` : ""}
<tr><td></td><td><a href="#index">Index</a></td><td class="about"><a href="#index">Types, classes and functions</a></td><td></td></tr></table>
</section>`;
}

// `name()` in prose links to name's declaration: a top-level function, or a method if only one class has it.
// The note pages are printed apart from the code, so their links point at NOTE_LINK#L<line>; note-pages.py turns
// them into links to the code page.
const NOTE_LINK = "https://pedagog.invalid/";
const declared = declarations();
function declarationLine(name) {
  const bare = name.replace(/^this\./, "");
  const exact = declared.find((d) => d.name === bare);
  if (exact !== undefined) return exact.line;
  const last = bare.split(".").pop();
  const methods = declared.filter((d) => d.name.endsWith(`.${last}`));
  return methods.length === 1 ? methods[0].line : null;
}
function linkDefs(html, base = "") {
  return html.replace(/<code>([A-Za-z_][\w.]*)(\([^<]*\))<\/code>/g, (whole, name) => {
    const line = declarationLine(name);
    return line === null ? whole : `<a class="def" href="${base}#L${line}">${whole}</a>`;
  });
}

function indexPage() {
  const initial = (d) => d.name[0].toUpperCase();
  const items = declarations().flatMap((d, i, all) => [
    ...(i === 0 || initial(all[i - 1]) !== initial(d) ? [`<li class="letter">${initial(d)}</li>`] : []),
    `<li><a href="#L${d.line}"><span class="name">${escape(d.name)}</span>${d.within ? `<span class="in">&nbsp;in ${escape(d.within)}()</span>` : ""}<span class="dots"></span><span class="at">${d.line}</span></a></li>`]);
  return `<section class="index" style="page: index">
<h2 id="index">Index</h2>
<p class="intro">Types, classes, methods and functions; numbers are lines of engine.ts.</p>
<div class="cols">${"<span>line</span>".repeat(3)}</div>
<ul>${items.join("\n")}</ul>
</section>`;
}

const withNotes = !process.argv.includes("--no-notes");
const notesData = withNotes ? notes(root, lines) : null;

// Indexes of the note pages' listings and board positions. `pages[k]` is the printed page of note k; it is known
// only once the notes are placed, so the first pass prints "00" and a second pass the real numbers.
function listingsIndex(pages) {
  const rows = notesData.listings.map((l) =>
    `<tr><td class="lbl">Listing&nbsp;${l.n}</td><td>${l.ours}</td><td class="about">${l.theirs}</td><td class="at">${pages[l.k] ?? "00"}</td></tr>`);
  return `<section class="index notes-index" style="page: index">
<h2 id="listings">Listings</h2>
<p class="intro">Our code beside a published version of it; numbers are pages.</p>
<table>${rows.join("\n")}</table>
</section>`;
}

function positionsIndex(pages) {
  const rows = notesData.positions.map((p) =>
    `<tr><td class="lbl">${p.word}&nbsp;${p.n}</td><td>${p.caption}</td><td class="fen">${escape(p.fen)}</td><td class="at">${pages[p.k] ?? "00"}</td></tr>`);
  return `<section class="index notes-index" style="page: index">
<h2 id="positions">Positions</h2>
<p class="intro">Every board diagram, with its FEN; numbers are pages.</p>
<table>${rows.join("\n")}</table>
</section>`;
}

function figuresIndex(pages) {
  const rows = notesData.figures.map((f) =>
    `<tr><td class="lbl">${f.word}&nbsp;${f.n}</td><td>${f.caption}</td><td class="at">${pages[f.k] ?? "00"}</td></tr>`);
  return `<section class="index notes-index" style="page: index">
<h2 id="figures">Figures</h2>
<p class="intro">Every figure other than a board position; numbers are pages.</p>
<table>${rows.join("\n")}</table>
</section>`;
}

// With note pages, note-pages.py numbers the pages instead, in their final order.
const CSS = `
@page { size: ${PAGE.size}; margin: ${PAGE.margin.map((m) => `${m}in`).join(" ")};
  @bottom-center { content: ${withNotes ? "none" : "counter(page)"}; font: 9pt Cambria, Georgia, serif; color: #555; } }
@page :first { @bottom-center { content: none; } }
@page index { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Index"; font: 9pt Cambria, Georgia, serif; color: #555; } }
${toc.map((t) => `@page ${t.id} {
  @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "${t.id}  ${t.name}"; font: 9pt Cambria, Georgia, serif; color: #555; white-space: pre; } }`).join("\n")}
:root { --gutter: ${(6 * 0.55 * PAGE.code).toFixed(1)}pt; } /* six Consolas columns of code: the line-number gutter */
html { font: 10pt/1.38 Cambria, Georgia, serif; color: #111; -webkit-print-color-adjust: exact; }
body { margin: 0; }
code, pre { font-family: Consolas, "Courier New", monospace; }
.hexnum { font: 0.88em "Cascadia Mono", Consolas, monospace; font-feature-settings: "zero"; } /* slashed 0, as in Consolas */
.q { font-family: "Century Schoolbook", Georgia, serif; }
code { font-size: 0.9em; }
:not(pre) > code { background: #e8e8e8; color: #000; padding: 0.05em 0.25em; border-radius: 2pt;
  -webkit-box-decoration-break: clone; box-decoration-break: clone; }
section.chapter, section.index { break-before: page; }
.prose, h3 { margin-left: var(--gutter); max-width: 39em; }
.prose p { margin: 0.55em 0 0; text-align: justify; hyphens: auto; }
pre.figure { font-size: 8.5pt; line-height: 1.2; margin: 0.45em 0 0 1.5em; break-inside: avoid; }
pre.code { font-size: ${PAGE.code}pt; line-height: 1.17; margin: 0 0 1.17em; break-inside: avoid; orphans: 4; widows: 4; }
pre.code.long { break-inside: auto; }
pre.code.two { break-before: page; }
.prose + pre.code { margin-top: 1.1em; } /* air between a section's prose and its first code */
.prose { break-after: avoid; }
h2, h3 { break-after: avoid; }
.ln { color: #9a9a9a; }
.kw { font-weight: bold; }
.cm { font-style: italic; color: #555; }
.st { color: #333; }
.nu { color: #333; }
h2 { font-size: 17pt; font-weight: normal; margin: 0 0 0.4em 0; padding-bottom: 0.2em; border-bottom: 0.6pt solid #888; }
h2 .sid { font-variant-numeric: lining-nums; color: #666; margin-right: 0.4em; }
h2 .at, .toc .at { float: right; font-size: 9pt; color: #777; margin-top: 0.7em; }
h3 { font-size: 11.5pt; font-style: italic; font-weight: normal; margin-top: 1.4em; margin-bottom: 0; }
${PAGE.sideways ? SIDEWAYS_CSS : ""}
section.title h1 { text-align: center; font-size: 34pt; font-weight: normal; letter-spacing: 0.08em;
  margin: 1.6in 0 0.15in; }
section.title .edition { text-align: center; font-size: 11pt; color: #555; margin: 0 0 0.5in; }
section.title .prose { margin: 0 auto; }
h2.contents { margin-top: 0.6in; margin-left: var(--gutter); max-width: 39em; }
.toc { margin-left: var(--gutter); width: min(39em, 100% - var(--gutter)); border-collapse: collapse; }
.toc th { font-weight: normal; font-size: 8.5pt; color: #777; text-align: right; }
.toc td { padding: 0.18em 0.6em 0.18em 0; vertical-align: baseline; }
.toc td.sid { color: #666; width: 2.2em; }
.toc td.about { color: #444; font-style: italic; }
.toc td.at { float: none; text-align: right; margin: 0; }
.toc a { color: inherit; text-decoration: none; }
a.def { color: inherit; text-decoration: none; }
.index .intro { font-size: 9pt; color: #555; }
.index ul { columns: 3; column-gap: 2em; list-style: none; padding: 0; margin: 0; font-size: 8.6pt; line-height: 1.3; }
.index li { break-inside: avoid; }
.index div.cols { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 2em; font-size: 8pt; color: #555; font-style: italic; text-align: right; margin-bottom: 0.2em; }
.index li.letter { font-weight: bold; font-size: 10pt; margin: 0.5em 0 0.15em; break-after: avoid; }
.index li.letter:first-child { margin-top: 0; }
.index li a { display: flex; color: inherit; text-decoration: none; }
.index .name { font-family: Consolas, monospace; font-size: 8.2pt; }
.index .in { font-style: italic; color: #777; }
.index .dots { flex: 1; border-bottom: 0.5pt dotted #aaa; margin: 0 0.3em 0.3em; }
.notes-index { break-before: page; }
.notes-index table { border-collapse: collapse; width: 100%; font-size: 8.6pt; }
.notes-index td { padding: 0.15em 0.8em 0.15em 0; vertical-align: top; border-bottom: 0.4pt solid #e4e4e4; }
.notes-index td.lbl { white-space: nowrap; color: #555; }
.notes-index td.about { font-style: italic; color: #444; }
.notes-index td.fen { font: 6.8pt Consolas, monospace; color: #333; }
.notes-index td.at { text-align: right; padding-right: 0; color: #777; }
.notes-index td code { font: 0.95em Consolas, monospace; background: none; padding: 0; }
`;

const mainHtml = (pages = []) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pedagog &middot; engine.ts</title>
<style>${CSS}</style></head><body>
${titlePage()}
${linkDefs(render())}
${withNotes ? listingsIndex(pages) + figuresIndex(pages) + positionsIndex(pages) : ""}
${indexPage()}
</body></html>
`;
const html = mainHtml();

mkdirSync(outDir, { recursive: true });
const htmlPath = resolve(outDir, `engine${PAGE.suffix}.html`);
writeFileSync(htmlPath, html);
console.log(`wrote ${htmlPath}`);
const notesHtmlPath = resolve(outDir, `notes${PAGE.suffix}.html`);
if (withNotes) {
  const { html: notesBody, css: notesCss } = notesData;
  writeFileSync(notesHtmlPath, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pedagog notes</title>
<style>${CSS}
@page note { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Notes"; font: 9pt Cambria, Georgia, serif; color: #555; } }
section.note { page: note; zoom: ${PAGE.notesZoom}; }
.note-mark { font-size: 2pt; line-height: 2pt; height: 2pt; margin-bottom: -2pt; color: #fff; }
${notesCss}
${PAGE.sideways ? SIDEWAYS_NOTES_CSS : ""}</style></head><body>
${curlyProse(linkDefs(notesBody, NOTE_LINK)).replace(/<section class="note">/g,
  '$&<div class="note-mark">NOTESTARTMARK</div>')}
<script>
// A caption below a figure narrower than the column takes the figure's width (at least 55% of the column) and sits
// under it, so it reads as that figure's and not the next one's.
for (const cap of document.querySelectorAll("section.note p.figcap")) {
  const fig = cap.previousElementSibling;
  if (!fig || cap.closest(".dpair") || /^(P|H\\d|STYLE|UL|OL|DIV)$/.test(fig.tagName)) continue;
  const f = fig.getBoundingClientRect(), c = cap.getBoundingClientRect();
  if (f.width === 0 || f.width >= c.width - 1) continue;
  const w = Math.max(f.width, 0.55 * c.width);
  const left = Math.min(Math.max(f.left + f.width / 2 - w / 2, c.left), c.right - w) - c.left;
  cap.style.width = (100 * w / c.width) + "%";
  cap.style.marginLeft = (100 * left / c.width) + "%";
}
</script>
</body></html>
`);
  console.log(`wrote ${notesHtmlPath}`);
}

if (!process.argv.includes("--html-only")) {
  const browsers = [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge",
  ];
  const browser = browsers.find((path) => existsSync(path));
  if (browser === undefined) {
    console.log("no Edge or Chrome found; print engine.html from a browser instead");
  } else {
    const pdfPath = resolve(outDir, `engine${PAGE.suffix}.pdf`);
    const printed = withNotes ? resolve(outDir, `engine-pages${PAGE.suffix}.pdf`) : pdfPath;
    // Headless Edge sometimes hangs without printing: give up after two minutes and try once more.
    const print = (htmlFile, pdfFile, tries = 2) => {
      rmSync(pdfFile, { force: true });
      const run = spawnSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer",
        `--print-to-pdf=${pdfFile}`, pathToFileURL(htmlFile).href], { encoding: "utf8", timeout: 120000 });
      if (run.error?.code === "ETIMEDOUT" && tries > 1) {
        console.error(`warning: printing ${htmlFile} timed out; retrying`);
        return print(htmlFile, pdfFile, tries - 1);
      }
      if (run.status !== 0 || !existsSync(pdfFile)) {
        console.error(run.stderr);
        process.exit(1);
      }
    };
    print(htmlPath, printed);
    if (withNotes) {
      // Each note page goes right after the code page it annotates.
      const { anchors, listings, positions, figures } = notesData;
      const notesPdf = resolve(outDir, `notes${PAGE.suffix}.pdf`), anchorsPath = resolve(outDir, `notes${PAGE.suffix}.json`);
      const pagesPath = resolve(outDir, `note-pages${PAGE.suffix}.json`);
      const links = [...listings.map((l) => ({ label: `Listing ${l.n}`, k: l.k })),
        ...[...positions, ...figures].map((p) => ({ label: `${p.word} ${p.n}`, k: p.k }))];
      writeFileSync(anchorsPath, JSON.stringify({ anchors, lines, clean: cleanBreaks(), links,
        top: PAGE.margin[0] * 72, right: PAGE.margin[1] * 72, bottom: PAGE.margin[2] * 72, left: PAGE.margin[3] * 72,
        lineHeight: PAGE.code * 1.17, noteLink: NOTE_LINK,
        sideways: Boolean(PAGE.sideways), book: PAGE.size !== "letter" }));
      print(notesHtmlPath, notesPdf);
      const merge = () => {
        const run = spawnSync("python", [resolve(import.meta.dir, "note-pages.py"), printed, pdfPath, notesPdf,
          anchorsPath, pagesPath], { encoding: "utf8" });
        if (run.status !== 0) {
          console.error(run.stderr || run.error);
          process.exit(1);
        }
        return { out: run.stdout, pages: JSON.parse(readFileSync(pagesPath, "utf8")) };
      };
      // Pass 1 places the notes; pass 2 reprints the code with the indexes' page numbers filled in.
      const first = merge();
      writeFileSync(htmlPath, mainHtml(first.pages));
      print(htmlPath, printed);
      const second = merge();
      if (JSON.stringify(second.pages) !== JSON.stringify(first.pages)) {
        console.error("warning: note pages moved between passes; the listings and positions indexes may be off");
      }
      rmSync(printed, { force: true });
      rmSync(notesPdf, { force: true });
      rmSync(anchorsPath, { force: true });
      rmSync(pagesPath, { force: true });
      process.stdout.write(second.out);
    } else console.log(`wrote ${pdfPath}`);
  }
}
