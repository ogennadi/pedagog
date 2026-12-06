// Cross-references and running heads for the manual, used by print-engine.js as patched by build-pdf.js.

const HEAD = "font: 9pt Cambria, Georgia, serif; color: #555;";

// Each note page is a named page whose running head is its part's title; a part's opener has no running head.
export function partPages(parts) {
  const css = `@page opener { @top-left { content: none; } @top-right { content: none; } }\n`
    + parts.map((p, i) => `@page part${i + 1} {
  @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "${p.title}"; ${HEAD} } }`).join("\n");
  // A replacer for each <section class="note">, in order, putting the mark after it.
  const sections = (mark) => {
    let k = -1;
    return () => {
      k += 1;
      const opens = parts.some((p) => p.k === k);
      const part = parts.filter((p) => p.k <= k).length;
      return `<section class="note" style="page: ${opens ? "opener" : `part${part}`}">${mark}`;
    };
  };
  return { css, sections };
}

// A sheet's "line N" or "lines N–M" links to line N of the code, or the first line after it set as code (not as a
// comment's prose); ids is the set of lines set as code.
const LINE_AT = /(<span class="at">lines? )(\d+)/g;
const codeLineFrom = (n, ids) => Array.from({ length: 60 }, (_, i) => n + i).find((m) => ids.has(m)) ?? n;
export const linkLines = (html, noteLink, ids) => html.replace(LINE_AT, (_, at, n) =>
  `${at}<a class="use" href="${noteLink}#L${codeLineFrom(Number(n), ids)}">${n}</a>`);

// Chrome writes a named destination only for an id something links to: invisible links to the lines the sheets
// cite, for the title page, so that note-pages.py can resolve the sheets' links.
export const lineTargets = (html, ids) => [...new Set([...html.matchAll(LINE_AT)].map((m) => codeLineFrom(Number(m[2]), ids)))]
  .map((n) => `<a href="#L${n}" style="font-size: 1pt; color: #fff; text-decoration: none;">.</a>`).join("");

// The lines a page of code's HTML sets as code.
export const codeIds = (html) => new Set([...html.matchAll(/id="L(\d+)"/g)].map((m) => Number(m[1])));

// The page of the first note on each code section's lines, by section id: "S3" → 31.
export function sectionNotes({ toc, lines, section, anchors, code, pages }) {
  const starts = toc.map((t) => ({ id: t.id, at: lines.findIndex((line, i) => section.test(line) &&
    line.trim().startsWith(t.id) && i > 0 && /^\/\* =+/.test(lines[i - 1])) }));
  return code.reduce((found, k) => {
    const at = lines.findIndex((line) => line.includes(anchors[k]));
    const owner = starts.filter((s) => s.at <= at).at(-1);
    return owner === undefined || pages[k] == null
      ? found : { ...found, [owner.id]: Math.min(found[owner.id] ?? Infinity, pages[k]) };
  }, {});
}
