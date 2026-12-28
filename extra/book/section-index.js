// The index in a section banner: the types, classes, constants, methods, and functions declared in the section,
// in alphabetical order and set like the book's Index, with a letter over each initial and the line at the right
// after dot leaders. build-pdf.js patches print-engine.js to call this for each section banner, with the
// declarations from print-engine.js's declarations() whose lines fall in the section.

export const sectionIndexCss = `
.prose p.si-head { margin: 0.4em 0 0; }
.srcbar + .prose { break-inside: avoid; }
/* Between the line numbers of the code below: from the end of the left ones (column 4) to the start of the right
   ones (column 100), the gutter being six columns. The section bar above takes the same span. */
section.chapter .srcbar, section.chapter .srcbar + .prose { margin-left: calc(var(--gutter) * 4 / 6); max-width: none;
  width: calc(var(--gutter) * 96 / 6); box-sizing: border-box; }
section.chapter .srcbar .ghost { display: none; }
ul.si { columns: 3; column-gap: 1.6em; list-style: none; padding: 0; margin: 0.3em 0 0; font-size: 8pt; line-height: 1.32; }
ul.si li { break-inside: avoid; }
ul.si li.letter { font-weight: bold; font-size: 8.6pt; margin: 0.35em 0 0.05em; break-after: avoid; }
ul.si li.letter:first-child { margin-top: 0; }
ul.si li a { display: flex; align-items: flex-end; color: inherit; text-decoration: none; }
ul.si .label { min-width: 0; }
ul.si .name { font-family: Consolas, "Courier New", monospace; color: #000; white-space: nowrap; }
ul.si .in { font-style: italic; color: #777; }
ul.si .dots { flex: 1; min-width: 0.6em; border-bottom: 0.5pt dotted #aaa; margin: 0 0.3em 0.25em; }
ul.si .at { color: #777; font-size: 0.9em; font-variant-numeric: tabular-nums; }
`;

const HEAD = "Declared in this section, in alphabetical order:";

// decls: { name, line, within? }, sorted by name.
export function sectionIndexHtml(decls, escape) {
  if (decls.length === 0) return "";
  const initial = (d) => d.name[0].toUpperCase();
  const items = decls.flatMap((d, i) => [
    ...(i === 0 || initial(decls[i - 1]) !== initial(d) ? [`<li class="letter">${initial(d)}</li>`] : []),
    `<li><a class="def" href="#L${d.line}"><span class="label"><span class="name">${escape(d.name).replace(/\./g, ".<wbr>")}</span>`
      + `${d.within ? ` <span class="in">in ${escape(d.within)}()</span>` : ""}</span>`
      + `<span class="dots"></span><span class="at">${d.line}</span></a></li>`]);
  return `<p class="si-head">${HEAD}</p><ul class="si">${items.join("")}</ul>`;
}
