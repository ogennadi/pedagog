// The manual's pages on the project's data: the opening books (OpenBench's and the app's), the rating ladder's
// matches, the perft suites and where the piece-square numbers come from. Every number is read from the files
// at build time; `root` is the staged copy of the repository (engine-book/build-pdf.js copies in what is read).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOOKS } from "../../web/books.js";
import { treePaths, MAX_PLIES } from "../../web/book.js";

const css = `
table.data { border-collapse: collapse; margin: 0.4em 0 0.6em; }
table.data th, table.data td { padding: 0.12em 0.8em 0.12em 0; text-align: right; white-space: nowrap; vertical-align: baseline; }
table.data th { font-weight: normal; color: #555; border-bottom: 0.6pt solid #999; }
table.data td:first-child, table.data th:first-child, table.data td.l, table.data th.l { text-align: left; }
table.data tr.sum td { border-top: 0.6pt solid #999; font-weight: bold; }
table.data td.f { font: 0.85em Consolas, monospace; text-align: left; }
div.trio { display: flex; justify-content: space-between; gap: 10pt; margin: 0.4em 0; }
div.trio > div { width: 31%; } div.trio p { font-size: 8pt; margin: 0.2em 0 0; text-align: center; }
svg.bars text { font: 8.5px Georgia, serif; } svg.rings text { font-family: Georgia, serif; }
pre.book { font-size: 7.6pt; line-height: 1.3; margin: 0.3em 0 0.5em; columns: 4; column-rule: 0.4pt solid #ccc; }
`;

// Each piece's psqBonus() as typeset equations, with the code's names and line numbers; under its heatmaps.
export function psqEquations(lines) {
  const lineOf = (text) => {
    const hits = lines.flatMap((line, i) => line.includes(text) ? [i + 1] : []);
    if (hits.length !== 1) throw new Error(`psq equations: "${text}" is on ${hits.length} lines`);
    return hits[0];
  };
  const v = (name) => `<i>${name}</i>`;
  const [mg, eg, f, r, centre] = ["mg", "eg", "f", "r", "centre"].map(v);
  const m = "&#8722;";
  const eq = (rows, at) => `<div class="eq">${rows.join("<br>")} <span class="srcln">line ${lineOf(at)}</span></div>`;
  return {
    1: eq([`${mg} = 3(${r} ${m} 1) + (15 if ${f}, ${r} &isin; {3, 4}, else 0)`, `${eg} = 12(${r} ${m} 1)`],
      "return [(r - 1) * 3 + (centrePawn ? 15 : 0), (r - 1) * 12]"),
    2: eq([`${mg} = 12&thinsp;${centre} ${m} 24 + ${v("undeveloped")}`, `${eg} = 12&thinsp;${centre} ${m} 24`], "case KNIGHT:"),
    3: eq([`${mg} = 6&thinsp;${centre} ${m} 12 + ${v("undeveloped")}`, `${eg} = 6&thinsp;${centre} ${m} 12`], "case BISHOP:"),
    4: eq([`${mg} = (5 if ${f} &isin; {3, 4}, else 0) + ${v("seventh")}`, `${eg} = ${v("seventh")} = 15 if ${r} = 6, else 0`],
      "return [(f === 3 || f === 4 ? 5 : 0) + seventh, seventh]"),
    5: eq([`${mg} = 3&thinsp;${centre} ${m} 6`, `${eg} = 5&thinsp;${centre} ${m} 10`], "case QUEEN:"),
    6: eq([`${mg} = ${m}25 min(${r}, 3) + ${v("shelter")}, ${v("shelter")} = 20 if ${f} &le; 2 or ${f} &ge; 5, else ${m}10`,
      `${eg} = 15&thinsp;${centre} ${m} 30`], "return [-Math.min(r, 3) * 25 + shelter, centre * 15 - 30]"),
  };
}

// `centre` in psqBonus(), per square: the rings every centre term multiplies. Drawn above the heatmaps
// (build-pdf.js patches it into print-notes.js's psqTables()).
export function centreRings() {
  const centre = (f, r) => 3 - Math.floor((Math.max(Math.abs(2 * f - 7), Math.abs(2 * r - 7)) - 1) / 2);
  const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]).map(([f, r]) => {
    const c = centre(f, r), shade = ["#fff", "#e6e6e6", "#bdbdbd", "#8a8a8a"][c];
    return `<rect x="${f}" y="${7 - r}" width="1" height="1" fill="${shade}"/><text x="${f + 0.5}" y="${7 - r + 0.68}" text-anchor="middle" font-size="0.55" font-family="Georgia, serif" fill="${c === 3 ? "#fff" : "#111"}">${c}</text>`;
  }).join("");
  return `<svg viewBox="-0.05 -0.05 8.1 8.1" width="80pt" height="80pt" style="flex: none">${cells}
<rect width="8" height="8" fill="none" stroke="#000" stroke-width="0.05"/></svg>`;
}

export function dataSheets({ root, lines, figcap, ref, escape, thousands, board }) {
  const read = (...path) => readFileSync(resolve(root, ...path), "utf8");
  const json = (...path) => JSON.parse(read(...path));
  const lineOf = (text) => {
    const hits = lines.flatMap((line, i) => line.includes(text) ? [i + 1] : []);
    if (hits.length !== 1) throw new Error(`data sheets: "${text}" is on ${hits.length} lines`);
    return hits[0];
  };
  const pct = (x) => `${Math.round(100 * x)}%`;
  const row = (cells, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  const sheet = (anchor, part, html) => ({ anchor, ...(part ? { part } : {}), html: `<style>${css}</style>${html}` });
  // wins/losses/draws to a rating, given the opponent's; the score is clamped so a whitewash stays finite.
  const rate = (opp, { wins, losses, draws }) => {
    const n = wins + losses + draws;
    const s = Math.min(Math.max((wins + draws / 2) / n, 0.5 / n), 1 - 0.5 / n);
    return { n, s, elo: opp - 400 * Math.log10(1 / s - 1) };
  };

  // ---- The rating ladder: which matches gave the "measured" column of LEVEL_SETTINGS.
  function ladder() {
    const { retune } = json("extra", "variants", "engine-book", "ladder-cost.json");
    const classic = read("extra", "variants", "engine-classic", "engine-classic.ts").split("\n");
    const classicRating = (level) => {
      const hit = classic.find((l) => new RegExp(`//\\s+${level}\\s+\\d+\\s+(\\d+)\\s*$`).test(l));
      if (!hit) throw new Error(`ladder: no rating for engine-classic level ${level}`);
      return Number(hit.trim().split(/\s+/).at(-1));
    };
    const table = Object.fromEntries(lines.flatMap((l) => {
      const m = l.match(/vision:\s*(\d+)\s*\},\s*\/\/\s*(\d+)\s+(\d+)\s+(\d+)\s*$/);
      return m ? [[Number(m[2]), { vision: Number(m[1]), target: Number(m[3]), measured: Number(m[4]) }]] : [];
    }));
    const maia = 1755;
    const levels = Object.keys(table).map(Number).map((level) => {
      // The last vision tried at a level is the one shipped; a level that missed was played again.
      const tried = retune.matches.filter((m) => m.level === level);
      const shipped = tried.filter((m) => m.vision === table[level].vision);
      const sum = (k) => shipped.reduce((t, m) => t + m.score[k], 0);
      const score = { wins: sum(0), draws: sum(1), losses: sum(2) };
      const opponent = shipped[0].opponent;
      const opp = opponent === "maia-1900" ? maia : classicRating(level);
      const r = rate(opp, score);
      if (Math.round(r.elo) !== table[level].measured) {
        throw new Error(`ladder: level ${level} measures ${Math.round(r.elo)}, LEVEL_SETTINGS says ${table[level].measured}`);
      }
      return { level, ...table[level], opponent, opp, score, r, seeds: shipped.map((m) => m.seed), missed: tried.length > shipped.length,
        minutes: shipped.reduce((t, m) => t + m.seconds, 0) / 60 };
    });
    const signed = (x) => `${x < 0 ? "&#8722;" : "+"}${Math.abs(Math.round(x))}`;

    // Target against measured, one dot a level; the bar is the measured rating's distance from the target.
    const W = 330, H = 150, x0 = 34, y0 = 8, lo = 900, hi = 1800;
    const y = (e) => y0 + H * (hi - e) / (hi - lo), x = (level) => x0 + 14 + (level - 2) * 32;
    const dots = levels.map((l) => `<line x1="${x(l.level)}" y1="${y(l.target)}" x2="${x(l.level)}" y2="${y(l.measured)}" stroke="#222" stroke-width="0.9"/>
<rect x="${x(l.level) - 3}" y="${y(l.target) - 0.6}" width="6" height="1.2" fill="#222"/>
<circle cx="${x(l.level)}" cy="${y(l.measured)}" r="2.4" fill="${l.opponent === "maia-1900" ? "#fff" : "#222"}" stroke="#222" stroke-width="0.8"/>
<text x="${x(l.level)}" y="${y0 + H + 11}" text-anchor="middle">${l.level}</text>`);
    const ticks = Array.from({ length: (hi - lo) / 100 + 1 }, (_, k) => lo + 100 * k).map((e) =>
      `<line x1="${x0 - 3}" y1="${y(e)}" x2="${x0}" y2="${y(e)}" stroke="#555" stroke-width="0.6"/><text x="${x0 - 5}" y="${y(e) + 2.5}" text-anchor="end">${e}</text>`);
    const svg = `<svg class="bars" viewBox="0 0 ${W} ${H + 30}" width="${W}pt" height="${H + 30}pt">
<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 + H}" stroke="#555" stroke-width="0.6"/>${ticks.join("")}
${dots.join("\n")}<text x="${(x(2) + x(10)) / 2}" y="${y0 + H + 24}" text-anchor="middle">level</text></svg>`;

    const rows = levels.map((l) => row([`${l.level}`, l.opponent === "maia-1900" ? "Maia-1900" : `classic L${l.level}`, l.opp,
      `${l.score.wins}-${l.score.losses}-${l.score.draws}${l.missed ? "*" : ""}`, pct(l.r.s), signed(l.r.elo - l.opp),
      `<b>${l.measured}</b>`, l.target, Math.round(l.minutes)]));
    const engineGames = levels.filter((l) => l.opponent !== "maia-1900");
    return sheet("const LEVEL_SETTINGS", "developing", `<h2>The ladder&rsquo;s matches</h2>
${svg}
${figcap("ladderdata", `Each level&rsquo;s target (bar) and measured rating (dot) in the retune of ${retune.date}. Filled: rated against
the classic engine at the same level; open: level&nbsp;10, rated against Maia-1900 (${maia}). The rest of the measured column of
<code>LEVEL_SETTINGS</code> (line ${lineOf("const LEVEL_SETTINGS")}) is these numbers; the build recomputes each and stops if one differs.`)}
<table class="data"><tr><th>level</th><th class="l">opponent</th><th>rated</th><th>W-L-D</th><th>score</th><th>diff</th><th>measured</th>
<th>target</th><th>min</th></tr>
${rows.join("\n")}</table>
<p>Levels 2&ndash;9 each played ${engineGames[0].score.wins + engineGames[0].score.losses + engineGames[0].score.draws} games,
${engineGames[0].seeds.length} runs of 400 with cutechess seeds ${engineGames[0].seeds.join(" and ")} (two orders of the
same openings, ${ref("openbench")}). Their opponent is the level of the same number of <code>engine-classic.ts</code>, the
engine before the two-knob rewrite, whose own ladder was rated against Maia; so every rating here hangs from Maia-1900, one step
removed. Level&nbsp;10 is rated against Maia directly, in ${thousands(levels.at(-1).score.wins + levels.at(-1).score.losses + levels.at(-1).score.draws)}
games. * Level&nbsp;4 missed with vision ${retune.matches.find((m) => m.level === 4).vision} and was played again at
${table[4].vision}. Level&nbsp;1 is a random mover and is not rated. Rating level&nbsp;3 again from scratch is
${ref("match")}; what the matches cost is ${ref("cost")}, and how much the seed moves a level, ${ref("seeds")}.</p>`);
  }

  // ---- OpenBench's 8-move book: why matches start from it.
  function openBench() {
    const epd = read("extra", "tools", "8moves_v3.epd").split(/\r?\n/).filter(Boolean);
    const fields = epd.map((l) => l.split(" "));
    const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const balance = (placement) => [...placement].reduce((t, ch) =>
      /[a-z]/.test(ch) ? t - value[ch] : /[A-Z]/.test(ch) ? t + value[ch.toLowerCase()] : t, 0);
    const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
    const balances = count(fields.map((f) => Math.sign(balance(f[0]))));
    const rights = count(fields.map((f) => f[2]));
    const full = fields.filter((f) => f[0].replace(/[^a-z]/gi, "").length === 32).length;
    const whiteToMove = fields.filter((f) => f[1] === "w").length;
    const unique = new Set(fields.map((f) => f.slice(0, 4).join(" "))).size;
    if (whiteToMove !== epd.length) throw new Error("openbench: expected White to move in every position");
    const samples = [0, 1, Math.floor(epd.length / 2)].map((i) => ({ i, fen: epd[i] }));
    const share = (n) => `${thousands(n)} (${pct(n / epd.length)})`;
    return sheet("const LEVEL_SETTINGS", "developing", `<h2>Where matches start</h2>
<div class="trio">${samples.map(({ i, fen }) => `<div>${board(fen)}<p>line ${thousands(i + 1)}</p></div>`).join("")}</div>
${figcap("openbench", `Three of the ${thousands(epd.length)} positions in <code>extra/tools/8moves_v3.epd</code>, the opening book of
OpenBench (Andrew Grant&rsquo;s testing framework). Each is a position after eight moves a side, White to move.`)}
<p>A level is deterministic: <code>match.js</code> sends <code>go infinite</code> (<code>tc=inf</code>) and each level stops at its own
depth, so two levels started from the same position play the same game every time. The book is what makes 400 games 400 different
games. <code>match.js</code> passes cutechess <code>-openings file=8moves_v3.epd order=random</code> with
<code>-srand</code> set to the match&rsquo;s seed, so the order is random but repeatable, and <code>-repeat</code> with
<code>-games 2</code>: each opening is played twice, the colours swapped, so an opening that favours one side favours both
players once.</p>
<table class="data"><tr><th class="l">in the book</th><th>positions</th></tr>
${row(["all", thousands(epd.length)])}
${row(["distinct (board, side, castling, en passant)", thousands(unique)])}
${row(["material level", share(balances.get(0) ?? 0)])}
${row(["White a pawn or more up / down", `${share(balances.get(1) ?? 0)} / ${share(balances.get(-1) ?? 0)}`])}
${row(["no captures yet (32 pieces)", share(full)])}
${[...rights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([r, n]) =>
      row([r === "-" ? "neither side may castle" : `castling rights <code>${r}</code>`, share(n)])).join("\n")}
</table>
<p>The positions are ordinary openings, mostly level, with castling still to come in most: the book varies the game without
handing either player a won position. A 400-game match uses 200 of them, so two matches with different seeds share few
openings (${ref("seeds")} plays four orders). <code>--book none</code> starts every game from the initial position, and
<code>--book FILE</code> plays another EPD in order, as Chess960 matches must (<code>--variant 960</code>).</p>`);
  }

  // ---- The web app's three bot books, in book.js's format (extra/web/books.js).
  function appBooks() {
    const walk = (nodes) => nodes.flatMap((n) => [n, ...walk(n.children)]);
    const depth = (nodes) => nodes.length ? 1 + Math.max(...nodes.map((n) => depth(n.children))) : 0;
    const describe = (id) => {
      const tree = BOOKS[id], all = walk(tree);
      const white = tree.filter((n) => n.weight > 0 && n.san !== "*");
      const total = white.reduce((t, n) => t + n.weight, 0);
      return {
        id, lines: treePaths(tree).length, moves: all.length, systems: all.filter((n) => n.then.length > 0).length,
        own: all.filter((n) => n.weight > 0).length, depth: depth(tree),
        first: white.map((n) => `${n.san}${n.then.length ? "&hellip;" : ""} ${pct(n.weight / total)}`).join(", "),
      };
    };
    const books = ["pedagog", "aggressive", "constrictor", "hedgehog"].map(describe);
    // The top of the Aggressive tree, as the bot sees it: its own moves with their chance, the opponent's in brackets.
    const show = (nodes, indent, plies) => {
      const total = nodes.filter((n) => n.weight > 0).reduce((t, n) => t + n.weight, 0);
      return nodes.flatMap((n) => {
        const san = n.san === "*" ? "(any)" : n.weight === 0 ? `(${n.san})` : `${n.san}${n.then.length ? " " + n.then.map((t) => t.san).join(" ") : ""} ${pct(n.weight / total)}`;
        return [`${"  ".repeat(indent)}${san}`, ...(plies > 1 ? show(n.children, indent + 1, plies - 1) : [])];
      });
    };
    const excerpt = show(BOOKS.aggressive.filter((n) => n.san === "e4"), 0, 4);
    return sheet("const LEVEL_SETTINGS", "developing", `<h2>The app&rsquo;s opening books</h2>
<table class="data"><tr><th class="l">book</th><th>lines</th><th>moves</th><th>its own</th><th>systems</th><th>plies</th><th class="l">White&rsquo;s first move</th></tr>
${books.map((b) => `<tr><td>${b.id}</td><td>${b.lines}</td><td>${b.moves}</td><td>${b.own}</td><td>${b.systems}</td><td>${b.depth}</td><td class="l">${b.first}</td></tr>`).join("\n")}
</table>
${figcap("appbooks", `The web app&rsquo;s books: Pedagog&rsquo;s own (<code>TREE</code> in <code>extra/web/book.js</code>, at most
${MAX_PLIES} plies) and one each for the Aggressive, Constrictor and Hedgehog bots (<code>extra/web/books.js</code>). Lines: root-to-leaf
paths. Its own: moves the bot may pick, the rest being the opponent&rsquo;s moves it answers (weight 0). Systems: a first move followed
by fixed later moves, played while safe. Plies: the deepest line of the tree, a system&rsquo;s later moves not counted.`)}
<pre class="book">${escape(excerpt.join("\n"))}</pre>
${figcap("appbooktree", `The Aggressive bot&rsquo;s book after 1.e4, four plies deep. A bracketed move is the opponent&rsquo;s; the
percentages are the bot&rsquo;s chance of each move among its siblings.`)}
<p>These books are not the engine&rsquo;s: <code>engine.ts</code> has none, and plays from whatever position it is given. They
belong to the web app, which plays the book move while the game is in the tree and asks the engine once it leaves. Each bot&rsquo;s book
gives it a style before its evaluation can: gambits for Aggressive, closed centres for Constrictor, set-ups for Hedgehog. Rating
matches use OpenBench&rsquo;s book (${ref("openbench")}) instead, so a level is rated on its play, not its book. To measure a book,
<code>book-engine.js</code> plays it in front of an engine, as the app does, in a match started from the initial position
(<code>--book none</code>).</p>`);
  }

  // ---- The perft suites: what checks the move generator, and against whose counts.
  function perftSuites() {
    const tests = [...read("extra", "tests", "rules.test.js").matchAll(/\["([^"]+)", (\d+), (\d+)\],/g)]
      .map((m) => ({ fen: m[1], depth: Number(m[2]), nodes: Number(m[3]) }));
    const diff = read("extra", "tools", "uci-diff.js");
    const diffPerfts = (diff.match(/"perft \d+"/g) ?? []).length;
    const summary = json("extra", "variants", "engine-book", "variants", "perft-summary.json");
    const files = summary.files;
    const sum = (k) => files.reduce((t, f) => t + f[k], 0);
    if (files.some((f) => f.passed !== f.checks)) throw new Error("perft-summary.json records a failure");
    const testRows = tests.map((t) => `<tr><td class="f">${escape(t.fen.split(" ").slice(0, 2).join(" "))}</td><td>${t.depth}</td><td>${thousands(t.nodes)}</td></tr>`);
    return sheet("function bench(", "", `<h2>The perft suites</h2>
<p>A move generator is checked by counting: <code>perft()</code> counts the leaves of the legal-move tree to a depth, and the count
must equal one published for the same position. Three suites do it; <code>bench</code>&rsquo;s node counts (the positions before)
check the search instead.</p>
<table class="data"><tr><th class="l">rules.test.js (bun test)</th><th>depth</th><th>nodes</th></tr>
${testRows.join("\n")}</table>
${figcap("perfttests", `The unit tests&rsquo; perft positions: the start, Kiwipete and perft positions 3&ndash;5 of the Chess Programming
Wiki, kept shallow so <code>bun test</code> stays quick. Each test also checks that the position is unchanged afterwards, and that
the UCI <code>perft 1</code> agrees with <code>legalMoves()</code>.`)}
<table class="data"><tr><th class="l">variant (python-chess file)</th><th>positions</th><th>checks</th><th>deepest</th><th>nodes</th></tr>
${files.map((f) => row([`${f.variant}${f.file.replace(/\.perft$/, "") !== f.variant ? ` (${f.file})` : ""}`, f.positions, f.checks, f.deepest, thousands(f.nodes)])).join("\n")}
${row(["all", sum("positions"), sum("checks"), "", thousands(sum("nodes"))], "sum")}</table>
${figcap("perftvariants", `The variants (<code>extra/variants/engine-book/variants</code>) against python-chess&rsquo;s perft files
(<code>examples/perft</code> in its repository), every count up to ${thousands(summary.maxNodes)} nodes; ${sum("skipped")} larger
counts are skipped. All ${sum("checks")} agree. The files are python-chess&rsquo;s and stay outside this repository;
<code>perft.js</code> writes this summary (<code>perft-summary.json</code>).`)}
<p>python-chess has no file for King of the Hill or Duck chess. King of the Hill differs from chess only when a king reaches the centre,
which ends the game, so its counts were checked against python-chess&rsquo;s own move generator to depth&nbsp;4. Duck chess has no reference
at all; its counts are only checked by hand: from the start, perft&nbsp;1 is 640, White&rsquo;s 20 moves times the 32 empty squares
the duck may then take.
The third suite is <code>uci-diff.js</code>: ${diffPerfts} <code>perft</code> commands among its scripts, compared line by line with
another engine&rsquo;s output, which is how a port to another language is checked.</p>`);
  }

  // ---- Where the piece-square numbers come from.
  function psqProvenance() {
    const start = lineOf("function psqBonus(") - 1;
    const end = lines.findIndex((l, i) => i > start && l.trimEnd() === "}");
    const ts = `const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;\n${lines.slice(start, end + 1).join("\n")}`;
    const psqBonus = new Function(`${new Bun.Transpiler({ loader: "ts" }).transformSync(ts)}\nreturn psqBonus;`)();
    const values = (re) => {
      const hit = lines.find((l) => re.test(l));
      if (!hit) throw new Error(`psq provenance: no ${re}`);
      return hit.match(/\[(.*)\]/)[1].split(",").map(Number).slice(1, 6);
    };
    const [mg, eg] = [values(/^const MG_VALUE/), values(/^const EG_VALUE/)];
    if (mg.join() !== "100,320,330,500,900") throw new Error(`psq provenance: MG_VALUE is ${mg}`);
    const squares = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
    const span = (type, phase) => {
      const vs = squares.filter(([, r]) => type !== 1 || (r > 0 && r < 7)).map(([f, r]) => psqBonus(type, f, r)[phase]);
      return [Math.min(...vs), Math.max(...vs)];
    };
    const n = (v) => v < 0 ? `&#8722;${-v}` : `${v}`;
    const range = (type, phase) => span(type, phase).map(n).join("&hellip;");
    const terms = [
      [1, "Pawn", "3 a rank advanced; +15 on d4 e4 d5 e5", "12 a rank advanced"],
      [2, "Knight", "12 &times; centre &#8722; 24; &#8722;10 on the back rank", "12 &times; centre &#8722; 24"],
      [3, "Bishop", "6 &times; centre &#8722; 12; &#8722;10 on the back rank", "6 &times; centre &#8722; 12"],
      [4, "Rook", "+5 on the d and e files; +15 on the seventh", "+15 on the seventh"],
      [5, "Queen", "3 &times; centre &#8722; 6", "5 &times; centre &#8722; 10"],
      [6, "King", "&#8722;25 a rank up (to &#8722;75); +20 on a&ndash;c or f&ndash;h, else &#8722;10", "15 &times; centre &#8722; 30"],
    ];
    // The ranges as bars on one centipawn scale: middlegame dark, endgame light.
    const spans = terms.map(([type, name]) => ({ name, mg: span(type, 0), eg: span(type, 1) }));
    const all = spans.flatMap((s) => [...s.mg, ...s.eg]);
    const [lo, hi] = [Math.floor(Math.min(...all) / 30) * 30, Math.ceil(Math.max(...all) / 30) * 30];
    const [left, width, rowH, top] = [46, 270, 17, 4];
    const x = (v) => left + width * (v - lo) / (hi - lo);
    const ticks = Array.from({ length: (hi - lo) / 30 + 1 }, (_, i) => lo + 30 * i);
    const height = top + spans.length * rowH + 16;
    const bar = ([a, b], y, fill) => `<rect x="${x(a)}" y="${y}" width="${Math.max(x(b) - x(a), 1.2)}" height="5.5" fill="${fill}" stroke="#333" stroke-width="0.5"/>`;
    const chart = `<svg class="bars" viewBox="0 0 ${left + width + 80} ${height}" width="${left + width + 80}pt" height="${height}pt">
${ticks.map((t) => `<line x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${height - 14}" stroke="${t === 0 ? "#000" : "#ccc"}" stroke-width="${t === 0 ? 0.7 : 0.4}"/>
<text x="${x(t)}" y="${height - 5}" text-anchor="middle">${n(t)}</text>`).join("\n")}
${spans.map((s, i) => {
    const y = top + i * rowH + 2.5;
    return `<text x="0" y="${y + 8.5}">${s.name}</text>${bar(s.mg, y, "#555")}${bar(s.eg, y + 6.5, "#ddd")}`;
  }).join("\n")}
<rect x="${left + width + 10}" y="${top + 2}" width="9" height="5.5" fill="#555" stroke="#333" stroke-width="0.5"/><text x="${left + width + 22}" y="${top + 7.5}">middlegame</text>
<rect x="${left + width + 10}" y="${top + 12}" width="9" height="5.5" fill="#ddd" stroke="#333" stroke-width="0.5"/><text x="${left + width + 22}" y="${top + 17.5}">endgame</text>
</svg>`;
    return sheet("const [PSQ_MG, PSQ_EG]", "", `<h2>Where the numbers come from</h2>
<table class="data"><tr><th class="l">piece</th><th class="l">middlegame</th><th>range</th><th class="l">endgame</th><th>range</th></tr>
${terms.map(([type, name, m, e]) => `<tr><td>${name}</td><td class="l">${m}</td><td>${range(type, 0)}</td><td class="l">${e}</td><td>${range(type, 1)}</td></tr>`).join("\n")}
</table>
${chart}
${figcap("psqterms", `Each piece&rsquo;s bonus, term by term, in centipawns, with the range it spans, drawn below on one scale;
computed from <code>psqBonus()</code> (<span class="srcln">line ${start + 1}</span>). <code>centre</code> is the ring a square is on (${ref("rings")}).`)}
<p>No table was tuned. The brief for the first version asked for a naive piece-square evaluation first and PeSTO&rsquo;s tuned tables
only if the engine proved too weak; it was not (the first commit already beat Maia-1900 at 10+0.1), so the formulas stayed, unchanged
since that commit. Each is a rule of thumb from chess teaching made into arithmetic: minor pieces toward the centre, pawns forward and
more so in the endgame, rooks to the seventh, the king sheltered on a wing until the queens are off and then to the centre. The
numbers are round guesses, small next to the piece values.</p>
<p>The piece values are Tomasz Michniewski&rsquo;s from his Simplified Evaluation Function (Chess Programming Wiki): ${mg.join(", ")}
for pawn to queen in the middlegame. The endgame values, ${eg.join(", ")}, add a little to pawns, rooks and the queen, which gain in
open positions.</p>`);
  }

  return [ladder(), openBench(), appBooks(), perftSuites(), psqProvenance()];
}
