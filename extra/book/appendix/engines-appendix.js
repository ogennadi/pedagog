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
  @top-right { content: "Appendix E  Other Engines"; white-space: pre; font: 9pt Cambria, Georgia, serif; color: #555; } }
section.appendix { break-before: page; page: appendix; }
section.appendix h3 { margin: 1.1em 0 0.3em; font-size: 10.5pt; }
section.appendix .head { display: flex; gap: 1.2em; align-items: flex-start; }
section.appendix .head table { flex: 1; border-collapse: collapse; font-size: 8.6pt; }
section.appendix .head th { font-weight: normal; color: #666; text-align: left; vertical-align: baseline;
  padding: 0.12em 0.9em 0.12em 0; white-space: nowrap; }
section.appendix .head td { padding: 0.12em 0; vertical-align: baseline; }
section.appendix .head td.url { font: 7.6pt Consolas, monospace; }
section.appendix img.logo { max-width: 1.3in; max-height: 1.1in; filter: grayscale(1); }
section.appendix p.from { font-size: 8pt; color: #666; margin: 0 0 0.3em; font-style: italic; }
section.appendix .uci { font: 7pt/1.25 Consolas, monospace; margin: 0; }
section.appendix pre.tree { font: 7pt/1.12 Consolas, monospace; margin: 0; }
section.appendix .uci div { white-space: pre-wrap; padding-left: 2em; text-indent: -2em; }
section.appendix pre.listing { font: 6.5pt/1.15 Consolas, monospace; margin: 0; }
section.appendix svg.ratings { display: block; margin: 0.3em 0 0.2em; }
section.appendix p.ratings { font-size: 8.6pt; margin: 0.2em 0 0; }
`;

const listingOf = (l) => `<h3>${escape(l.title)}</h3>
<p class="from">${escape(l.from)}</p>
<pre class="listing">${escape(l.lines.join("\n"))}</pre>`;

const ANCHOR = { rating: 1755, date: "2026-10-06" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A point a week (the average of its daily readings), gridlines every 50, the anchor dashed and its week
// marked; grays only, for print.
function ratingsChart(days) {
  const [w, h, left, right, top, bottom] = [360, 150, 30, 6, 6, 16];
  const t = (date) => Date.parse(date);
  const [t0, t1] = [t(days[0][0]), t(days.at(-1)[0])];
  const weeks = weekly(days);
  const ratings = weeks.map((wk) => wk.rating);
  const [lo, hi] = [Math.floor(Math.min(...ratings) / 50) * 50, Math.ceil(Math.max(...ratings) / 50) * 50];
  const x = (ms) => (left + ((ms - t0) / (t1 - t0)) * (w - left - right)).toFixed(1);
  const y = (r) => (top + ((hi - r) / (hi - lo)) * (h - top - bottom)).toFixed(1);
  const font = 'font-family="Cambria, Georgia, serif" font-size="7" fill="#444"';
  const grid = Array.from({ length: (hi - lo) / 50 + 1 }, (_, i) => lo + 50 * i).map((r) =>
    `<line x1="${left}" x2="${w - right}" y1="${y(r)}" y2="${y(r)}" stroke="#ddd" stroke-width="0.5"/>`
    + `<text x="${left - 3}" y="${y(r)}" dy="2.4" text-anchor="end" ${font}>${r}</text>`).join("");
  const firsts = days.map(([d]) => d).filter((d) => d.endsWith("-01"));
  const months = firsts.map((d) => {
    const [yr, mo] = d.split("-").map(Number);
    const label = mo === 1 ? `${MONTHS[0]} ${yr}` : MONTHS[mo - 1];
    return `<line x1="${x(t(d))}" x2="${x(t(d))}" y1="${h - bottom}" y2="${h - bottom + 2.5}" stroke="#888" stroke-width="0.5"/>`
      + `<text x="${x(t(d))}" y="${h - 4}" text-anchor="middle" ${font}>${label}</text>`;
  }).join("");
  const line = weeks.map((wk, i) => `${i ? "L" : "M"}${x(wk.mid)},${y(wk.rating)}`).join("");
  const dots = weeks.map((wk) => `<circle cx="${x(wk.mid)}" cy="${y(wk.rating)}" r="1.1" fill="#333"/>`).join("");
  const anchorMs = t(ANCHOR.date);
  const anchored = anchorMs >= t0 && anchorMs <= t1;
  return `<svg class="ratings" width="${w}pt" height="${h}pt" viewBox="0 0 ${w} ${h}">${grid}
<line x1="${left}" x2="${w - right}" y1="${h - bottom}" y2="${h - bottom}" stroke="#888" stroke-width="0.5"/>${months}
<path d="${line}" fill="none" stroke="#333" stroke-width="0.7" stroke-linejoin="round"/>${dots}
<line x1="${left}" x2="${w - right}" y1="${y(ANCHOR.rating)}" y2="${y(ANCHOR.rating)}" stroke="#000" stroke-width="0.8" stroke-dasharray="4 2"/>
<text x="${left + 3}" y="${y(ANCHOR.rating)}" dy="-2.5" ${font}>anchor ${ANCHOR.rating}</text>
${anchored ? `<circle cx="${x(anchorMs)}" cy="${y(ANCHOR.rating)}" r="2.4" fill="#fff" stroke="#000" stroke-width="0.8"/>` : ""}
</svg>`;
}

// The daily readings in runs of seven from the first, each as its middle day and average rating.
function weekly(days) {
  const runs = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(7 * i, 7 * i + 7));
  return runs.map((run) => ({
    mid: (Date.parse(run[0][0]) + Date.parse(run.at(-1)[0])) / 2,
    rating: Math.round(run.reduce((sum, [, r]) => sum + r, 0) / run.length),
  }));
}

// The chart, then what it says about the anchor (Maia-1900 = 1755, a reading taken on 2026-10-06).
function ratingsOf(r) {
  const ratings = r.days.map(([, rating]) => rating);
  const [low, high] = [Math.min(...ratings), Math.max(...ratings)];
  const averages = weekly(r.days).map((wk) => wk.rating);
  const [wLow, wHigh] = [Math.min(...averages), Math.max(...averages)];
  return `<h3>Maia-1900&rsquo;s rating over the past year</h3>
<p class="from">${escape(r.from)}; plotted as weekly averages</p>
${ratingsChart(r.days)}
<p class="ratings">The book&rsquo;s anchor, ${ANCHOR.rating} (dashed), is one reading of this rating, taken on ${ANCHOR.date}
(circled). Over the year shown the weekly average ran from ${wLow} to ${wHigh}, and single days from ${low} to ${high},
so the anchor is a snapshot: every rating here moves with it.</p>`;
}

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
${e.listing ? listingOf(e.listing) : ""}${e.ratings ? ratingsOf(e.ratings) : ""}
${e.uci ? `<h3>UCI output</h3>
<p class="from">Answer to <code>uci</code>, ${escape(e.uciFrom)}</p>
<div class="uci">${e.uci.trimEnd().split("\n").map((l) => `<div>${escape(l) || "&nbsp;"}</div>`).join("")}</div>
` : ""}<h3>Source tree</h3>
<pre class="tree">${escape(e.tree.join("\n"))}</pre>
</section>`;
}

export function engineAppendix() {
  const engines = JSON.parse(readFileSync(join(here, "engines.json"), "utf8")).toSorted((a, b) => a.name.localeCompare(b.name));
  return { css: appendixCss, html: engines.map((e, i) => engineSection(e, i === 0)).join("\n") };
}
