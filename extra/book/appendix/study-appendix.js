// Appendix F: the worked examples (search-think/examples-doc.js), each page as in its own PDF, shrunk to the
// book's text block. Each doc's CSS is scoped to its section, so the book's styles and the doc's do not meet.
import { examplesDoc } from "../../variants/search-think/examples-doc.js";

// The book's text block on Letter is 7.2in x 9.65in; the docs' are 7.5in wide, and 10.28in (examples) tall, so
// each is zoomed to fit its height, a little under (the examples' first page is full to its last line, and wraps
// a little differently in the book).
const DOCS = [
  { id: "worked-examples", letter: "F", title: "Worked Examples", doc: examplesDoc, zoom: 0.92 },
];

// Each selector in `css` under `scope`; the doc's body is the section itself, and its @page rules go.
function scoped(css, scope) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@page[^{]*\{[^}]*\}/g, "");
  const rules = [...text.matchAll(/([^{}]+)\{([^}]*)\}/g)];
  return rules.map(([, selectors, body]) => {
    const each = selectors.split(/,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean)
      .map((s) => s === "body" ? scope : s === "*" ? `${scope}, ${scope} *` : `${scope} ${s}`);
    return `${each.join(", ")} {${body}}`;
  }).join("\n");
}

const head = (d) => `@page study${d.letter} { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Appendix ${d.letter}  ${d.title}"; white-space: pre; font: 9pt Cambria, Georgia, serif; color: #555; } }`;

export function studyAppendix() {
  const css = DOCS.map((d) => {
    const scope = `section.study-${d.letter}`;
    // The book's own rules for these elements (h2's rule, code's grey box) reset before the doc's own apply.
    return `${head(d)}
${scope} { page: study${d.letter}; break-before: page; zoom: ${d.zoom}; width: 7.5in; }
${scope} :where(h1, h2, h3, code, pre, a) { all: revert; }
${scoped(d.doc.css, scope)}`;
  }).join("\n");
  const html = DOCS.map((d) => `<section class="study-${d.letter}" id="${d.id}">${d.doc.body}</section>`).join("\n");
  return { css, html, docs: DOCS };
}
