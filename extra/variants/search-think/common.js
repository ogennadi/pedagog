// Shared by explain.js and others: engine.ts read as numbered lines, blocks of it found by their first
// line, code set as HTML, and HTML printed to a Letter PDF with a headless Edge or Chrome.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

export const root = resolve(import.meta.dir, "..", "..", "..");
export const enginePath = resolve(root, "extra", "variants", "engine-two-knob", "engine-two-knob.ts");
export const engineLines = () => readFileSync(enginePath, "utf8").split(/\r?\n/);

export const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The 1-based number of the first line containing `text` at or after line `from`.
export function lineOf(lines, text, from = 1) {
  for (let i = from - 1; i < lines.length; i++) if (lines[i].includes(text)) return i + 1;
  throw new Error(`not in engine.ts: ${text}`);
}

// A function or method: from the /* */ comment just above its first line (`head`) to the closing brace at its
// indent. `body` is the line after the signature's opening brace.
export function block(lines, head, from = 1) {
  const first = lineOf(lines, head, from);
  const indent = /^\s*/.exec(lines[first - 1])[0];
  let start = first;
  if (/\*\/\s*$/.test(lines[first - 2])) {
    start = first - 1;
    while (!lines[start - 1].includes("/*")) start--;
  }
  let body = first;
  while (!/\{\s*$/.test(lines[body - 1])) body++;
  let end = body;
  while (lines[end - 1] !== `${indent}}`) end++;
  return { start, first, body: body + 1, end, indent };
}

// One line of TypeScript as HTML: comments grey, strings green, keywords bold. `inComment`: the whole line is
// inside a /* */ comment.
const KEYWORDS = /\b(const|let|function|class|return|if|else|for|of|while|break|continue|new|this|switch|case|null|true|false)\b/g;
export function codeHtml(text, inComment = false) {
  if (inComment) return `<span class="cmt">${escape(text)}</span>`;
  const at = text.search(/\/\/|\/\*/);
  const [code, rest] = at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at)];
  const coded = code.split(/("[^"]*"|`[^`]*`)/).map((part, i) => i % 2
    ? `<span class="str">${escape(part)}</span>` : escape(part).replace(KEYWORDS, "<b>$1</b>")).join("");
  return coded + (rest ? `<span class="cmt">${escape(rest)}</span>` : "");
}

// The numbers of the lines from `start` to `end` that are wholly inside a /* */ comment.
export function commentLines(lines, start, end) {
  const inside = new Set();
  let open = false;
  for (let n = start; n <= end; n++) {
    const t = lines[n - 1];
    const opens = /^\s*\/\*/.test(t);
    if (open || opens) inside.add(n);
    if (opens) open = true;
    if (t.includes("*/")) open = false;
  }
  return inside;
}

const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge",
];

// Print `html` to `pdfPath` (page size from the page's @page rule). The HTML is written beside the PDF, and
// removed afterwards unless --keep-html is given.
export function printPdf(html, pdfPath) {
  const htmlPath = pdfPath.replace(/\.pdf$/, ".html");
  writeFileSync(htmlPath, html);
  const browser = BROWSERS.find(existsSync);
  if (!browser) throw new Error("no Edge or Chrome found to print the PDF");
  const run = spawnSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer",
    "--generate-pdf-document-outline", `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href],
    { encoding: "utf8", timeout: 120000 });
  if (run.status !== 0 || !existsSync(pdfPath)) throw new Error(`printing failed: ${run.stderr}`);
  if (!process.argv.includes("--keep-html")) rmSync(htmlPath);
}

export const BASE_CSS = `
@page { size: Letter; margin: 0.45in 0.5in; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.35 Georgia, "Times New Roman", serif; color: #111; }
.page { break-after: page; }
.page:last-child { break-after: auto; }
h1 { font-size: 15pt; margin: 0 0 2pt; }
h2 { font-size: 11pt; margin: 8pt 0 3pt; }
p { margin: 0 0 5pt; }
.sub { color: #333; margin-bottom: 6pt; }
code, .code { font-family: Consolas, "Cascadia Mono", monospace; }
.str { color: #1a5e1a; }
.cmt { color: #666; font-style: italic; }
`;
