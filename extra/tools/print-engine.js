// Typeset engine.ts for printing:  bun extra/tools/print-engine.js [--html-only] [--no-notes]
// Writes print/engine.html and print/engine.pdf (gitignored). The PDF is printed by headless Edge or Chrome,
// then note-pages.py (Python + PyMuPDF) puts each note page from print-notes.js right after the code page it
// annotates; --no-notes leaves them out.
// Section and subsection comments (S0..S6 banners, "---- X ----") become serif prose; every other comment
// stays in the code. Sections start a new page with a running header; code keeps the file's line numbers (every fifth one shown) and keywords are bold.
// A contents page and an index of declarations give line numbers, which match the file.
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

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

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
  return escape(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/(\S) {2}(\S.*?\S)([.,]?) {2}(?=\S)/g, "$1 <code>$2</code>$3 ")
    .replace(/\b([A-Za-z_][A-Za-z0-9_.]*\(\))/g, "<code>$1</code>");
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
  const add = (name, node) => result.push({ name, line: lineOf(node) });
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) add(statement.name.text, statement.name);
    else if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      add(statement.name.text, statement.name);
    } else if (ts.isClassDeclaration(statement) && statement.name) {
      add(statement.name.text, statement.name);
      for (const member of statement.members) {
        if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name)) {
          add(`${statement.name.text}.${member.name.text}`, member.name);
        }
      }
    }
  }
  return result.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/* ---- The page. */

// Code split at blank lines before a top-level line, so a declaration and its comment stay on one page.
function topLevelGroups(indices) {
  const groups = [[]];
  indices.forEach((index, k) => {
    const next = indices[k + 1];
    if (lines[index].trim() === "" && next !== undefined && /^\S/.test(lines[next])) groups.push([]);
    else groups[groups.length - 1].push(index);
  });
  return groups.filter((group) => group.length > 0);
}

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
        const long = group.length > 20 ? " long" : "";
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
  const rows = toc.map((t) => `<tr><td class="sid">${t.id}</td><td><a href="#${t.id}">${escape(t.name)}</a></td>` +
    `<td class="about"><a href="#${t.id}">${escape(t.about)}</a></td><td class="at"><a href="#${t.id}">${startLine(t.id)}</a></td></tr>`).join("\n");
  const commit = spawnSync("git", ["log", "-1", "--format=%h %cs", "--", "engine.ts"], { cwd: root, encoding: "utf8" })
    .stdout.trim();
  return `<section class="title">
<h1>P&#8202;E&#8202;D&#8202;A&#8202;G&#8202;O&#8202;G</h1>
<div class="prose">${proseHtml(intro.slice(from, to))}</div>
<h2 class="contents">Contents</h2>
<table class="toc"><tr><th></th><th></th><th></th><th>line</th></tr>
${rows}
<tr><td></td><td><a href="#index">Index</a></td><td class="about"><a href="#index">Types, classes and functions</a></td><td></td></tr></table>
<p class="colophon">engine.ts &middot; ${lines.length.toLocaleString("en-US")} lines &middot; ${escape(commit)}.
Line numbers are the file&rsquo;s.</p>
</section>`;
}

function indexPage() {
  const items = declarations().map((d) =>
    `<li><a href="#L${d.line}"><span class="name">${escape(d.name)}</span><span class="dots"></span><span class="at">${d.line}</span></a></li>`);
  return `<section class="index" style="page: index">
<h2 id="index">Index</h2>
<p class="intro">Types, classes, methods and functions; numbers are lines of engine.ts.</p>
<ul>${items.join("\n")}</ul>
</section>`;
}

const withNotes = !process.argv.includes("--no-notes");

// With note pages, note-pages.py numbers the pages instead, in their final order.
const CSS = `
@page { size: letter; margin: 0.7in 0.6in 0.65in 0.7in;
  @bottom-center { content: ${withNotes ? "none" : "counter(page)"}; font: 9pt Cambria, Georgia, serif; color: #555; } }
@page :first { @bottom-center { content: none; } }
@page index { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Index"; font: 9pt Cambria, Georgia, serif; color: #555; } }
${toc.map((t) => `@page ${t.id} {
  @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "${t.id}  ${t.name}"; font: 9pt Cambria, Georgia, serif; color: #555; white-space: pre; } }`).join("\n")}
:root { --gutter: 29.7pt; } /* six Consolas columns at 9pt: the line-number gutter */
html { font: 10pt/1.38 Cambria, Georgia, serif; color: #111; -webkit-print-color-adjust: exact; }
body { margin: 0; }
code, pre { font-family: Consolas, "Courier New", monospace; }
code { font-size: 0.9em; }
:not(pre) > code { background: #e8e8e8; color: #000; padding: 0.05em 0.25em; border-radius: 2pt;
  -webkit-box-decoration-break: clone; box-decoration-break: clone; }
section.chapter, section.index { break-before: page; }
.prose, h3 { margin-left: var(--gutter); max-width: 39em; }
.prose p { margin: 0.55em 0 0; text-align: justify; hyphens: auto; }
pre.figure { font-size: 8.5pt; line-height: 1.2; margin: 0.45em 0 0 1.5em; break-inside: avoid; }
pre.code { font-size: 9pt; line-height: 1.17; margin: 0 0 1.17em; break-inside: avoid; orphans: 4; widows: 4; }
pre.code.long { break-inside: auto; }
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
section.title h1 { text-align: center; font-size: 34pt; font-weight: normal; letter-spacing: 0.08em;
  margin: 1.6in 0 0.5in; }
section.title .prose { margin: 0 auto; }
h2.contents { margin-top: 0.6in; margin-left: var(--gutter); max-width: 39em; }
.toc { margin-left: var(--gutter); width: 39em; border-collapse: collapse; }
.toc th { font-weight: normal; font-size: 8.5pt; color: #777; text-align: right; }
.toc td { padding: 0.18em 0.6em 0.18em 0; vertical-align: baseline; }
.toc td.sid { color: #666; width: 2.2em; }
.toc td.about { color: #444; font-style: italic; }
.toc td.at { float: none; text-align: right; margin: 0; }
.toc a { color: inherit; text-decoration: none; }
.colophon { margin: 0.5in 0 0 var(--gutter); max-width: 39em; font-size: 8.5pt; color: #666; }
.index .intro { font-size: 9pt; color: #555; }
.index ul { columns: 3; column-gap: 2em; list-style: none; padding: 0; margin: 0; font-size: 8.6pt; line-height: 1.3; }
.index li { break-inside: avoid; }
.index li a { display: flex; color: inherit; text-decoration: none; }
.index .name { font-family: Consolas, monospace; font-size: 8.2pt; }
.index .dots { flex: 1; border-bottom: 0.5pt dotted #aaa; margin: 0 0.3em 0.3em; }
`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pedagog &middot; engine.ts</title>
<style>${CSS}</style></head><body>
${titlePage()}
${render()}
${indexPage()}
</body></html>
`;

mkdirSync(outDir, { recursive: true });
const htmlPath = resolve(outDir, "engine.html");
writeFileSync(htmlPath, html);
console.log(`wrote ${htmlPath}`);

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
    const pdfPath = resolve(outDir, "engine.pdf");
    const printed = withNotes ? resolve(outDir, "engine-pages.pdf") : pdfPath;
    const print = (htmlFile, pdfFile) => {
      const run = spawnSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer",
        `--print-to-pdf=${pdfFile}`, pathToFileURL(htmlFile).href], { encoding: "utf8" });
      if (run.status !== 0 || !existsSync(pdfFile)) {
        console.error(run.stderr);
        process.exit(1);
      }
    };
    print(htmlPath, printed);
    if (withNotes) {
      // Each note page goes right after the code page it annotates.
      const { html: notesBody, anchors, css: notesCss } = notes(root, lines);
      const notesHtmlPath = resolve(outDir, "notes.html");
      const notesPdf = resolve(outDir, "notes.pdf"), anchorsPath = resolve(outDir, "notes.json");
      writeFileSync(notesHtmlPath, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pedagog notes</title>
<style>${CSS}
@page note { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Notes"; font: 9pt Cambria, Georgia, serif; color: #555; } }
section.note { page: note; }
${notesCss}</style></head><body>
${notesBody}
</body></html>
`);
      writeFileSync(anchorsPath, JSON.stringify(anchors));
      print(notesHtmlPath, notesPdf);
      const merge = spawnSync("python",
        [resolve(import.meta.dir, "note-pages.py"), printed, pdfPath, notesPdf, anchorsPath], { encoding: "utf8" });
      rmSync(printed, { force: true });
      rmSync(notesPdf, { force: true });
      rmSync(anchorsPath, { force: true });
      if (merge.status !== 0) {
        console.error(merge.stderr || merge.error);
        process.exit(1);
      }
      process.stdout.write(merge.stdout);
    } else console.log(`wrote ${pdfPath}`);
  }
}
