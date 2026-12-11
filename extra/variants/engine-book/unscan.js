// Turns a scan of this book's code pages back into engine.ts:
//   bun extra/variants/engine-book/unscan.js scan.txt [--out engine.ts] [--compare engine.ts]
// scan.txt is OCR text, its pages separated by form feeds (as tesseract writes them). A code page is one whose
// running head starts "//"; the others (title, notes, indexes, appendix) are skipped. Every line of a code page
// is TypeScript as printed: section prose stands between /* and */, the running head and folio are // comments,
// and the line numbers fill a six-column gutter, which is dropped. Each folio, "// 36 … checksum 3f1a", ends with the
// CRC-32 (low 16 bits, hex) of the page's tokens, comments and spacing aside: a page whose scan reads differently
// is reported by its number. With --compare, the program read is checked against a source, comments and spacing
// aside. Exits 0 if every page checks (and matches), 1 otherwise, 2 on a usage mistake.
// The build: --crc prints each page's checksum (null for pages that aren't code) as JSON, for scan.py to print.
import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { parseCli } from "../../tools/cli.js";

const HELP = `Usage: bun extra/variants/engine-book/unscan.js <scan.txt> [options]

Reads OCR text of the book (pages separated by form feeds) back into the engine's source.
Options:
  --out FILE        Write the source here (default: standard output)
  --compare FILE    Check the program read against FILE, comments and spacing aside
  --crc             Print each page's checksum as JSON (used by the build)
  --help            Show this help`;

const GUTTER = 6;
const FOLIO = /^\/\/\s*(\d+)(?:\s+checksum\s*([0-9a-f]{4}))?\s*$/i;

// A page as { code, number, crc, lines }: its lines without running head, folio and line numbers.
export function readPage(text) {
  const all = text.split(/\r?\n/).map((line) => line.trimEnd());
  const first = all.findIndex((line) => line.trim() !== "");
  if (first < 0 || !all[first].trim().startsWith("//")) return { code: false, lines: [] };
  const rest = all.slice(first + 1);
  const lastAt = rest.findLastIndex((line) => line.trim() !== "");
  const folio = lastAt >= 0 ? FOLIO.exec(rest[lastAt].trim()) : null;
  const body = folio === null ? rest : rest.slice(0, lastAt);
  return {
    code: true, number: folio === null ? null : Number(folio[1]), crc: folio?.[2]?.toLowerCase() ?? null,
    lines: trimBlank(body.map(ungutter)),
  };
}

// The gutter holds a line number or nothing. With the columns kept, it is the first six; where the scan lost
// them, a number that starts the line (no line of the engine starts with one) and the space after it. On Letter
// the number is printed again at the right margin; it goes too (no line of the engine ends with its own number).
function ungutter(line) {
  const kept = /^[ \d]*$/.test(line.slice(0, GUTTER));
  const number = kept ? line.slice(0, GUTTER).trim() : /^\s*(\d{1,4})\s/.exec(line)?.[1] ?? "";
  const code = kept ? line.slice(GUTTER) : line.replace(/^\s*\d{1,4}\s+/, "");
  return number === "" ? code : code.replace(new RegExp(`(^|\\s+)${number}$`), "");
}

const trimBlank = (lines) => {
  const from = lines.findIndex((line) => line.trim() !== "");
  const to = lines.findLastIndex((line) => line.trim() !== "");
  return from < 0 ? [] : lines.slice(from, to + 1);
};

// The program's tokens with the line each starts on: comments, spacing and line breaks aside. Template
// literals are rescanned after their "}", and "/" starts a regular expression unless it follows an operand.
export function tokens(source) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source);
  const K = ts.SyntaxKind;
  const operand = new Set([K.Identifier, K.NumericLiteral, K.BigIntLiteral, K.StringLiteral, K.CloseParenToken,
    K.CloseBracketToken, K.CloseBraceToken, K.ThisKeyword, K.SuperKeyword, K.TrueKeyword, K.FalseKeyword,
    K.NullKeyword, K.TemplateTail, K.NoSubstitutionTemplateLiteral, K.PlusPlusToken, K.MinusMinusToken,
    K.RegularExpressionLiteral]);
  const starts = source.split("\n").reduce((acc, line) => [...acc, acc[acc.length - 1] + line.length + 1], [0]);
  const lineOf = (pos) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const out = [];
  const braces = [];
  let previous = null;
  for (let kind = scanner.scan(); kind !== K.EndOfFileToken; kind = scanner.scan()) {
    if (kind === K.CloseBraceToken && braces.pop() === "template") kind = scanner.reScanTemplateToken(false);
    else if ((kind === K.SlashToken || kind === K.SlashEqualsToken) && !operand.has(previous)) {
      kind = scanner.reScanSlashToken();
    }
    if (kind === K.OpenBraceToken) braces.push("{");
    if (kind === K.TemplateHead || kind === K.TemplateMiddle) braces.push("template");
    out.push({ text: scanner.getTokenText(), line: lineOf(scanner.getTokenStart()) });
    previous = kind;
  }
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) =>
  Array.from({ length: 8 }).reduce((c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1), n));
export function crc16of(text) {
  const bytes = new TextEncoder().encode(text);
  const crc = bytes.reduce((c, b) => CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff;
  return ((crc >>> 0) & 0xffff).toString(16).padStart(4, "0");
}

// The source from the code pages in order, and each page's checksum over the tokens that start on it.
export function unscan(text) {
  const pages = text.split("\f").map(readPage);
  const ranges = pages.reduce((acc, page) => {
    const from = acc.length === 0 ? 0 : acc[acc.length - 1].to;
    return [...acc, { from, to: from + page.lines.length }];
  }, []);
  const source = pages.flatMap((page) => page.lines).join("\n") + "\n";
  const toks = tokens(source);
  const crcs = pages.map((page, i) => page.code
    ? crc16of(toks.filter((t) => t.line >= ranges[i].from && t.line < ranges[i].to).map((t) => t.text).join(" "))
    : null);
  return { source, pages, crcs };
}

// The program without comments, laid out by TypeScript's printer: equal for two sources that differ only there.
const canonical = (source) => ts.createPrinter({ removeComments: true })
  .printFile(ts.createSourceFile("engine.ts", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));

function main(argv) {
  const { help, values, positional } = parseCli(argv, { valued: ["--out", "--compare"], flags: ["--crc"] });
  if (help) return console.log(HELP), 0;
  if (positional.length !== 1) throw Object.assign(new Error("give one scan file"), { exitCode: 2 });
  const { source, pages, crcs } = unscan(readFileSync(positional[0], "utf8"));
  if (values["--crc"]) return console.log(JSON.stringify(crcs)), 0;
  if (values["--out"]) writeFileSync(values["--out"], source);
  else process.stdout.write(source);
  const code = pages.flatMap((page, i) => page.code ? [{ ...page, crc: crcs[i], printed: page.crc }] : []);
  const unchecked = code.filter((p) => p.printed === null);
  const bad = code.filter((p) => p.printed !== null && p.printed !== p.crc);
  const report = (s) => console.error(`unscan: ${s}`);
  report(`${code.length} code pages, ${source.split("\n").length - 1} lines`);
  if (unchecked.length > 0) report(`no checksum read on ${unchecked.length} page(s)`);
  bad.forEach((p) => report(`page ${p.number}: checksum ${p.crc}, printed ${p.printed}: check this page`));
  let same = true;
  if (values["--compare"]) {
    const [a, b] = [canonical(source), canonical(readFileSync(values["--compare"], "utf8"))].map((s) => s.split("\n"));
    const at = a.findIndex((line, i) => line !== b[i]);
    same = at < 0 && a.length === b.length;
    report(same ? `same program as ${values["--compare"]}`
      : `differs from ${values["--compare"]} at printed line ${at + 1}:\n  read:   ${a[at]}\n  source: ${b[at]}`);
  }
  return bad.length === 0 && same ? 0 : 1;
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`unscan: ${error.message}`);
    process.exitCode = error.exitCode ?? 1;
  }
}
