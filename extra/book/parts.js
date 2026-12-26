// Cross-references and running heads for the book, used by print-engine.js as patched by build-pdf.js.

const HEAD = "font: 9pt Cambria, Georgia, serif; color: #555;";

// Each note page is a named page whose running head is its sheet's head (heads[k]); an appendix's opener has none.
export function partPages({ heads, openers }) {
  const names = [...new Set(heads)];
  const css = `@page opener { @top-left { content: none; } @top-right { content: none; } }\n`
    + names.map((name, i) => `@page head${i} {
  @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "${name}"; ${HEAD} white-space: pre; } }`).join("\n");
  // A replacer for each <section class="note">, in order, putting the mark after it, numbered (NOTESTARTMARK<k>X)
  // so note-pages.py finds a note that starts partway down a page. A note runs on after the one before it (class
  // "run") when both are under one running head and neither is an opener.
  const runs = (k) => k > 0 && heads[k] === heads[k - 1] && !openers.includes(k) && !openers.includes(k - 1);
  const sections = (mark) => {
    let k = -1;
    return () => {
      k += 1;
      const page = openers.includes(k) ? "opener" : `head${names.indexOf(heads[k])}`;
      return `<section class="note${runs(k) ? " run" : ""}" style="page: ${page}">${mark.replace("NOTESTARTMARK", `NOTESTARTMARK${k}X`)}`;
    };
  };
  return { css, sections };
}

// The notes on each section, listed under its call tree by their headings: sectionNoteList(...)(id) is the list's
// HTML, inside the comment the call tree is in. pages[k] is note k's printed page (blank on the first pass).
export function sectionNoteList({ toc, lines, section, notesData, pages }) {
  const starts = toc.map((t) => ({ id: t.id, at: lines.findIndex((line, i) => section.test(line) &&
    line.trim().startsWith(t.id) && i > 0 && /^\/\* =+/.test(lines[i - 1])) }));
  const ownerOf = (k) => {
    const at = lines.findIndex((line) => line.includes(notesData.anchors[k]));
    return starts.filter((s) => s.at <= at).at(-1)?.id;
  };
  // Each note's first heading, without its "line N" and keeping <code>.
  const titles = notesData.html.split('<section class="note">').slice(1).map((h) => {
    const m = h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    return m ? m[1].replace(/<span class="at">[\s\S]*$/, "").replace(/<(?!\/?code>)[^>]*>/g, "").trim() : "";
  });
  const all = titles.flatMap((title, k) => notesData.place[k] == null && title !== "" ? [{ k, title }] : []);
  return (id) => {
    const own = all.filter((n) => ownerOf(n.k) === id);
    if (own.length === 0) return "";
    const rows = own.map((n) => `<tr><td class="cap">${noteLink(n.k, n.title)}</td><td class="pg">${pages[n.k] ?? "00"}</td></tr>`).join("");
    return `<p>Notes on this section:</p><table class="secnotes">${rows}</table>`;
  };
}

export const SECTION_NOTES_CSS = `table.secnotes { border-collapse: collapse; width: 100%; table-layout: fixed;
  font-size: 8pt; line-height: 1.12; margin-top: 0.3em; }
table.secnotes td { padding: 0 0.6em 0 0; vertical-align: baseline; }
table.secnotes td.cap { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
table.secnotes td.pg { width: 1.8em; text-align: right; padding-right: 0; color: #555; }
table.secnotes code { font-size: 0.92em; background: none; padding: 0; }`;

// A sheet's "line N" or "lines N–M" (in a heading's .at, or a caption's or equation's .srcln) links to line N of the
// code, or the first line after it set as code (not as a comment's prose); ids is the set of lines set as code.
const LINE_AT = /(<span class="(?:at|srcln)">lines? )(\d+)/g;
const codeLineFrom = (n, ids) => Array.from({ length: 60 }, (_, i) => n + i).find((m) => ids.has(m)) ?? n;
export const linkLines = (html, noteLink, ids) => html.replace(LINE_AT, (_, at, n) =>
  `${at}<a class="use" href="${noteLink}#L${codeLineFrom(Number(n), ids)}">${n}</a>`);

// Chrome writes a named destination only for an id something links to: invisible links to the lines the sheets
// cite, for the title page, so that note-pages.py can resolve the sheets' links.
export const lineTargets = (html, ids) => [...new Set([...html.matchAll(LINE_AT)].map((m) => codeLineFrom(Number(m[2]), ids)))]
  .map((n) => `<a href="#L${n}" style="font-size: 1pt; color: #fff; text-decoration: none;">.</a>`).join("");

// The lines a page of code's HTML sets as code.
export const codeIds = (html) => new Set([...html.matchAll(/id="L(\d+)"/g)].map((m) => Number(m[1])));

// The first note on each code section's lines (its page, and k, its index among the notes), by section id:
// "S3" → { page: 31, k: 12 }.
export function sectionNotes({ toc, lines, section, anchors, code, pages }) {
  const starts = toc.map((t) => ({ id: t.id, at: lines.findIndex((line, i) => section.test(line) &&
    line.trim().startsWith(t.id) && i > 0 && /^\/\* =+/.test(lines[i - 1])) }));
  return code.reduce((found, k) => {
    const at = lines.findIndex((line) => line.includes(anchors[k]));
    const owner = starts.filter((s) => s.at <= at).at(-1);
    return owner === undefined || pages[k] == null || (found[owner.id]?.page ?? Infinity) <= pages[k]
      ? found : { ...found, [owner.id]: { page: pages[k], k } };
  }, {});
}

// A link from a code page to note k: note-pages.py turns it into a link to the page the note lands on.
export const NOTE_HREF = "https://pedagog.invalid/note/";
export const noteLink = (k, html) => `<a href="${NOTE_HREF}${k}" style="color: inherit; text-decoration: none">${html}</a>`;
