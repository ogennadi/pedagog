// The call tree in a section banner (written by call-trees.js as ASCII) typeset like a table of contents: names
// carry the ink, the structure only a hairline. Each name links to its declaration, whose line number stands at the
// right after dot leaders; callers from other sections follow the name, in grey. build-pdf.js patches print-engine.js
// to call this for each section banner; the helpers are print-engine.js's own.

export const callTreeCss = `
ul.ct, ul.ct ul { list-style: none; margin: 0; padding: 0; }
ul.ct { margin: 0.35em 0 0; font-size: 8pt; line-height: 1.38; }
ul.ct ul { margin-left: 0.3em; padding-left: 1em; border-left: 0.4pt solid #ccc; }
ul.ct > li.gap { margin-top: 0.5em; }
ul.ct .row { display: flex; align-items: baseline; column-gap: 0.45em; }
ul.ct .name { font-family: Consolas, "Courier New", monospace; color: #000; white-space: nowrap; }
ul.ct > li > .row > .name { font-weight: bold; }
ul.ct .seen .name { color: #888; font-weight: normal; }
ul.ct .note { color: #888; font-style: italic; font-size: 0.9em; white-space: nowrap; }
ul.ct .callers { color: #888; font-size: 0.85em; min-width: 0; }
ul.ct .callers a, ul.ct .callers .name { color: #888; font-weight: normal; }
ul.ct .lead { flex: 1 0 1em; overflow: hidden; white-space: nowrap; direction: rtl; color: #aaa; font-size: 0.85em;
  letter-spacing: 0.32em; }
ul.ct .lead::before { content: "${".".repeat(200)}"; }
ul.ct .at { color: #888; font-size: 0.85em; font-variant-numeric: tabular-nums; min-width: 2.1em; text-align: right; }
.prose p.ct-head { margin: 0.4em 0 0; }
`;

const HEAD = "Calls within this section, in alphabetical order:";
const CHILD = /^((?:\| {3}| {4})*)[|`]-- (.*)$/;
const ENTRY = /^(start-up|.+?\(\))(?:\s+\((above|recursive)\))?(?:\s+<- (.*))?$/;
const names = (text) => text.split(",").map((t) => t.trim()).filter((t) => t !== "");

// The banner's lines after the section title, as HTML: any prose, then the tree.
export function callTreeHtml(rest, { proseHtml, escape, indentOf, declarationLine }) {
  const at = rest.findIndex((line) => line.trim() === HEAD);
  if (at < 0) return proseHtml(rest);
  const body = rest.slice(at + 1).filter((line) => !/^\s*[=-]{8,}\s*$/.test(line));
  const base = Math.min(...body.filter((line) => line.trim() !== "").map(indentOf));

  // Flat entries { depth, label, note, callers, gap }: a blank line puts a gap before the next entry, and a line
  // indented under a root's callers continues them.
  const { entries } = body.reduce(({ entries, gap }, raw) => {
    if (raw.trim() === "") return { entries, gap: entries.length > 0 };
    const line = raw.slice(base);
    const child = CHILD.exec(line);
    if (child === null && line.startsWith(" ")) {
      const last = entries[entries.length - 1];
      return { entries: [...entries.slice(0, -1), { ...last, callers: [...last.callers, ...names(line)] }], gap };
    }
    const match = ENTRY.exec(child === null ? line : child[2]);
    if (match === null) throw new Error(`call tree: cannot read "${line}"`);
    const [, label, note = "", callers = ""] = match;
    const depth = child === null ? 0 : child[1].length / 4 + 1;
    return { entries: [...entries, { depth, label, note, callers: names(callers), gap }], gap: false };
  }, { entries: [], gap: false });

  // Entries into a tree, by depth.
  const nest = (list, depth) => list.reduce((out, e, i) => e.depth !== depth ? out : [...out, {
    ...e, kids: nest(list.slice(i + 1, nextAt(list, i, depth)), depth + 1),
  }], []);
  const nextAt = (list, i, depth) => {
    const j = list.findIndex((e, k) => k > i && e.depth <= depth);
    return j < 0 ? list.length : j;
  };

  const lineOf = (label) => label === "start-up" ? null : declarationLine(label.replace(/^new /, "").replace(/\(\)$/, ""));
  const name = (label) => {
    const line = lineOf(label);
    return line === null ? `<span class="name">${escape(label)}</span>`
      : `<a class="def name" href="#L${line}">${escape(label)}</a>`;
  };
  const item = (e) => {
    const line = e.note === "" ? lineOf(e.label) : null;
    const row = [
      name(e.label),
      e.note === "" ? "" : `<span class="note">${e.note}</span>`,
      e.callers.length === 0 ? "" : `<span class="callers">&larr; ${e.callers.map(name).join(", ")}</span>`,
      line === null ? "" : `<span class="lead"></span><a class="def at" href="#L${line}">${line}</a>`,
    ].join("");
    const classes = [e.gap && e.depth === 0 ? "gap" : "", e.note === "" ? "" : "seen"].filter(Boolean).join(" ");
    const kids = e.kids.length === 0 ? "" : `<ul>${e.kids.map(item).join("")}</ul>`;
    return `<li${classes ? ` class="${classes}"` : ""}><span class="row">${row}</span>${kids}</li>`;
  };
  return `${proseHtml(rest.slice(0, at))}<p class="ct-head">${HEAD}</p><ul class="ct">${nest(entries, 0).map(item).join("")}</ul>`;
}
