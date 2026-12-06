// The noprose book's appendix: a page (or more) for each engine Pedagog draws on, from the snapshot in
// engines.json (refresh-engines.js). build-pdf.js puts it before the indexes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dir;
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const thousands = (n) => n.toLocaleString("en-US");

export const appendixCss = `
@page appendix { @top-left { content: "Pedagog"; font: italic 9pt Cambria, Georgia, serif; color: #555; }
  @top-right { content: "Appendix"; font: 9pt Cambria, Georgia, serif; color: #555; } }
section.appendix { break-before: page; page: appendix; }
section.appendix h3 { margin: 1.1em 0 0.3em; font-size: 10.5pt; }
section.appendix .head { display: flex; gap: 1.2em; align-items: flex-start; }
section.appendix .head table { flex: 1; border-collapse: collapse; font-size: 8.6pt; }
section.appendix .head th { font-weight: normal; color: #666; text-align: left; vertical-align: baseline;
  padding: 0.12em 0.9em 0.12em 0; white-space: nowrap; }
section.appendix .head td { padding: 0.12em 0; vertical-align: baseline; }
section.appendix .head td.url { font: 7.6pt Consolas, monospace; }
section.appendix img.logo { max-width: 1.3in; max-height: 1.1in; }
section.appendix p.from { font-size: 8pt; color: #666; margin: 0 0 0.3em; font-style: italic; }
section.appendix .uci { font: 7pt/1.25 Consolas, monospace; margin: 0; }
section.appendix pre.tree { font: 7pt/1.12 Consolas, monospace; margin: 0; }
section.appendix .uci div { white-space: pre-wrap; padding-left: 2em; text-indent: -2em; }
`;

function engineSection(e, first) {
  const total = e.languages.reduce((sum, l) => sum + l.lines, 0);
  const langs = e.languages.filter((l) => l.lines / total >= 0.02)
    .map((l) => `${l.language} ${Math.round((100 * l.lines) / total)}%`).join(", ");
  const rows = [
    ["Language", `${langs} <span class="small">(of ${thousands(total)} lines)</span>`],
    ...(e.runtime ? [["Runs as", escape(e.runtime)]] : []),
    ["Author", escape(e.author)],
    ["License", escape(e.license)],
    ["Source", `<span class="url">${escape(e.url.replace(/^https:\/\//, ""))}</span>`],
    ["In Pedagog", escape(e.use)],
    ...(e.note ? [["Note", escape(e.note)]] : []),
  ];
  const logo = e.logo ? `<img class="logo" src="${pathToFileURL(join(here, "logos", e.logo)).href}" alt="">` : "";
  return `<section class="appendix"${first ? ' id="appendix"' : ""}>
<h2>${escape(e.name)}<span class="at">${escape(e.commit).replace(" ", " &middot; ")}</span></h2>
<div class="head"><table>${rows.map(([k, v]) => `<tr><th>${k}</th><td${k === "Source" ? ' class="url"' : ""}>${v}</td></tr>`).join("")}</table>${logo}</div>
<h3>UCI output</h3>
<p class="from">Answer to <code>uci</code>, ${escape(e.uciFrom)}</p>
<div class="uci">${e.uci.trimEnd().split("\n").map((l) => `<div>${escape(l) || "&nbsp;"}</div>`).join("")}</div>
<h3>Source tree</h3>
<pre class="tree">${escape(e.tree.join("\n"))}</pre>
</section>`;
}

export function engineAppendix() {
  const engines = JSON.parse(readFileSync(join(here, "engines.json"), "utf8"));
  return { css: appendixCss, html: engines.map((e, i) => engineSection(e, i === 0)).join("\n") };
}
