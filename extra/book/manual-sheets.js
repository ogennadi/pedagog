// The book's own pages around its notes (print-notes.js, as patched by build-pdf.js). manualBook(codeOrder,
// helpers) takes the notes sorted by their code and returns every note page in order: the quick start, the notes
// on each section of the code (placed after it by note-pages.py), then Appendices A–D, each with an opener.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EXTENSIONS } from "./extensions.js";
import { jsSheetPages } from "./js-sheet.js";

const here = import.meta.dir;
const ANCHOR = '"use strict";';

const CSS = `<style>
.manual h2 { margin-top: 0; }
.manual pre.sh, .manual pre.diff { font: 8.4pt Consolas, monospace; background: #f4f4f4; padding: 0.5em 0.7em;
  margin: 0.4em 0 0.8em; white-space: pre-wrap; border-left: 2pt solid #bbb; }
.manual pre.sh .c { color: #666; }
.manual pre.diff .del { color: #666; text-decoration: line-through; text-decoration-color: #aaa; }
.manual pre.diff .add { font-weight: bold; }
.manual table.kv { border-collapse: collapse; width: 100%; margin: 0.3em 0 0.8em; }
.manual table.kv td { padding: 0.2em 0.6em 0.2em 0; vertical-align: top; border-bottom: 0.4pt solid #ddd; }
.manual table.kv td:first-child { font: 0.92em Consolas, monospace; white-space: nowrap; }
.manual table.names td:first-child { width: 16em; }
.manual img.shot { width: 100%; border: 0.5pt solid #999; margin: 0.4em 0; }
.manual .caveat { font-style: italic; color: #444; }
.opener { text-align: center; padding-top: 38%; }
.opener .num { font: 14pt Cambria, Georgia, serif; letter-spacing: 0.3em; color: #666; }
.opener h1 { font: 28pt Cambria, Georgia, serif; margin: 0.2em 0 0.6em; }
.opener p { font-style: italic; color: #444; max-width: 26em; margin: 0 auto; }
</style>`;

const sh = (text) => `<pre class="sh">${text.split("\n").map((l) =>
  l.replace(/(#.*)$/, '<span class="c">$1</span>')).join("\n")}</pre>`;

function opener(number, title, about) {
  return {
    anchor: ANCHOR, opener: true,
    html: `${CSS}<div class="opener"><div class="num">APPENDIX ${number}</div><h1>${title}</h1><p>${about}</p></div>`,
  };
}
const page = (html) => ({ anchor: ANCHOR, html: `${CSS}<div class="manual">${html}</div>` });

function install() {
  return page(`<h2>Installing</h2>
<p>Pedagog is one TypeScript file, <code>engine.ts</code>. It runs under Bun, which runs TypeScript directly; there is
nothing to compile. Install Bun once:</p>
${sh(`# Windows (PowerShell)
powershell -c "irm bun.sh/install.ps1 | iex"
# macOS and Linux
curl -fsSL https://bun.sh/install | bash`)}
<p>Then fetch the repository and its one package, <code>typescript</code> (used by the tests, the web app, and the
type check, not by the engine):</p>
${sh(`git clone https://github.com/ogennadi/pedagog
cd pedagog
bun install
bun run check     # type-check engine.ts
bun test          # rules, perft, search, and UCI tests`)}
<h3>A program for a chess GUI</h3>
<p>Most GUIs (Arena, Cute Chess, BanksiaGUI, Lucas Chess) want an executable. Bun builds one with the runtime inside:</p>
${sh(`bun build --compile engine.ts --outfile pedagog.exe`)}
<p>Add <code>pedagog.exe</code> to the GUI as a UCI engine. Its options (next page) appear in the GUI&rsquo;s engine
settings. Without an executable, a GUI that runs a command can start <code>bun engine.ts</code> instead.</p>`);
}

function running({ engine, escape }) {
  const session = ["uci", "isready", "setoption name Skill_Level value 5", "position startpos moves e2e4 e7e5", "go depth 3"];
  const out = engine(session.join("\n") + "\n");
  return page(`<h2>Running</h2>
<p><code>bun run start</code> (or <code>bun engine.ts</code>) starts the engine, which then speaks UCI on standard input
and output. A session, typed in (&gt;) and answered:</p>
<pre class="sh">${session.slice(0, 1).map((l) => `&gt; ${escape(l)}`).join("\n")}
${out.slice(0, out.indexOf("uciok") + 1).map(escape).join("\n")}
${session.slice(1).map((l) => `&gt; ${escape(l)}`).join("\n")}
${out.slice(out.indexOf("uciok") + 1).map(escape).join("\n")}</pre>
<table class="kv">
<tr><td>Skill_Level 1&ndash;10</td><td>Strength: 1 moves at random, 2&ndash;10 are about 100 Elo apart, from about 945 to about 1755. 10 is the default.</td></tr>
<tr><td>Skill_Seed 1&ndash;96</td><td>Which of a level&rsquo;s deterministic opponents plays. 1 is the default.</td></tr>
<tr><td>UCI_Chess960</td><td>Chess960 castling notation; give the start position with <code>position fen</code>.</td></tr>
<tr><td>Hash, Threads</td><td>Accepted for GUIs and ignored: no transposition table, one thread.</td></tr>
</table>
<p>Besides UCI: <code>d</code> prints the board, <code>eval</code> the static evaluation, <code>key</code> the hand key, <code>perft N</code> counts
moves to depth N, and <code>bun engine.ts bench</code> searches the bench positions and prints nodes and speed.</p>`);
}

function webApp() {
  const png = readFileSync(resolve(here, "web-app.png")).toString("base64");
  return page(`<h2>The web app</h2>
<img class="shot" src="data:image/png;base64,${png}" alt="The Pedagog web app">
<p><code>bun run web</code> serves it at <code>http://localhost:8080</code>; <code>bun run build</code> writes the same
site to <code>dist/</code>. Pick each side (human or bot, and the bot&rsquo;s level), standard chess or Chess960, then
Play. The engine runs in the browser, so the app also works offline.</p>`);
}

function devEnv() {
  return page(`<h2>The development environment</h2>
<p>Any editor with TypeScript support (VS Code, WebStorm) works; open the repository root. The layout:</p>
<table class="kv">
<tr><td>engine.ts</td><td>The engine: the only code at the top level.</td></tr>
<tr><td>extra/tests/</td><td>The tests <code>bun test</code> runs.</td></tr>
<tr><td>extra/tools/</td><td>Match runner, Elo fit, UCI diff, server, build, and this book&rsquo;s printer.</td></tr>
<tr><td>extra/web/</td><td>The web app.</td></tr>
<tr><td>extra/book/</td><td>This book&rsquo;s pages, data, and build.</td></tr>
<tr><td>extra/variants/</td><td>Other engines built from engine.ts.</td></tr>
</table>
<p>The scripts in <code>package.json</code>:</p>
${sh(`bun run check     # type-check engine.ts, strict
bun test          # the tests
bun run bench     # nodes and speed on the bench positions
bun run web       # the web app on :8080
bun run build     # the site, in dist/
bun run match     # games between engines (next pages)
bun run elo       # ratings from those games
bun run diff      # another engine's UCI output beside ours`)}
<p>A change to the search should leave <code>bun test</code> passing. If it should not change what the engine
plays, the bench node count stays the same; if it should, measure it with <code>match</code> and <code>elo</code>.</p>`);
}

// Where engine.ts's names come from, checked against the five engines' sources.
function naming() {
  const kv = (rows) => `<table class="kv names">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>`;
  return [page(`<h2>Where the names come from</h2>
<p>Most names in <code>engine.ts</code> come from five open-source engines: Stockfish (SF), Chal, Gaia, Patricia
(Pat), and Tiny Chess Bot (TCB, the API of Sebastian Lague&rsquo;s Chess Coding Challenge). Appendix E has a page for each. A reader who goes on to one of
them meets the same names. Pedagog takes a name when two or more of the five agree. When they disagree, Pedagog keeps
its own name.</p>
<p>Each engine spells names in its own style (<code>side_to_move</code>, <code>SideToMove</code>);
<code>engine.ts</code> uses camelCase. A port keeps the names and changes only their case.</p>
<h3>Types</h3>
${kv([
    ["Move", "SF <code>Move</code>; Chal and Pat <code>typedef uint16_t Move</code>; Gaia <code>struct Move(u16)</code>; TCB <code>struct Move</code>."],
    ["Piece, PieceType", "SF, Gaia, and TCB keep the coloured piece apart from its type (pawn to king)."],
    ["Square", "SF <code>enum Square</code>; Gaia and TCB <code>Square</code>."],
    ["Score", "Pedagog&rsquo;s own word (<code>bestScore</code>, <code>Line.score</code>). SF uses <code>Value</code>; the others use a plain <code>int</code>."],
    ["Colour", "All five spell it <code>Color</code>. Pedagog keeps the British spelling."],
    ["Pv", "The line of best play, <code>readonly Move[]</code>. A port uses a list or array of its own move type."],
  ])}
<p><code>MoveType</code>, <code>Index64</code>, <code>File</code>, <code>Rank</code>, and <code>Millis</code> are
numbers too. Their names say what the number means.</p>
<h3>Functions taken from the five</h3>
${kv([
    ["parseFen", "Chal <code>parse_fen</code>. It also matches <code>parseMove</code> and <code>parseGo</code>."],
    ["parsePosition", "Chal and Gaia <code>parse_position</code>."],
    ["fromSq, toSq", "SF and Gaia <code>from_sq</code>, <code>to_sq</code>."],
    ["promoType", "Gaia <code>promo_type</code>; SF <code>promotion_type</code>."],
    ["moveType", "Gaia <code>move_type</code>; SF <code>type_of(Move)</code>; Pat <code>extract_type</code>."],
    ["pieceSquareTables, psqBonus", "The usual &ldquo;PST&rdquo; or &ldquo;psq&rdquo; term (SF, Gaia, and TCB)."],
    ["isSquareAttacked", "Chal <code>is_square_attacked</code>; TCB <code>SquareIsAttackedByOpponent</code>."],
    ["printBoard", "Pat and Gaia <code>print_board</code>."],
    ["outermostRook", "Gaia <code>outermost_rook</code>."],
  ])}
<p>Most of the five already share these: <code>think</code>, <code>search</code>, <code>evaluate</code>,
<code>makeMove</code>, <code>inCheck</code>, <code>isDraw</code>, <code>isCapture</code>, <code>generateMoves</code>,
<code>legalMoves</code>, <code>parseMove</code>, <code>toFen</code>, <code>parseGo</code>, <code>perft</code>,
<code>perftDivide</code>, and <code>bench</code>.</p>`),
  page(`<h2>Helpers, fields, and constants</h2>
<p>Named helpers hide the bit operations, as SF <code>types.h</code>, Gaia <code>types.rs</code>, and Pat
<code>defs.h</code> do:</p>
${kv([
    ["typeOf, colourOf, makePiece", "SF <code>type_of</code>, <code>color_of</code>, <code>make_piece</code>."],
    ["fileOf, rankOf, flipRank", "SF and Gaia."],
    ["onBoard", "The 0x88 test. The nearest is SF <code>is_ok</code>."],
    ["opponent, hasRight, isKingside", "Pedagog&rsquo;s own."],
  ])}
<p>Only the geometry block knows the 0x88 layout: <code>makeSquare</code>, <code>index64</code>,
<code>BOARD_SIZE</code>, <code>SQUARES</code>, and <code>PAWN_STEP</code>. The piece-square tables and the skill&rsquo;s
looks use <code>index64</code>. A port can thus use another board layout, and its output stays the same.</p>
<h3>Pedagog&rsquo;s own names</h3>
${kv([
    ["limitReached", "SF and Chal <code>check_time</code> return nothing; Pat has <code>out_of_time</code>."],
    ["skillFor, seesMove, glance", "The skill code. Only Gaia&rsquo;s <code>skill.rs</code> is close; it has <code>sees_move</code>."],
  ])}
<p>The five disagree on these, so Pedagog names them: <code>orderMoves</code>, <code>infoLine</code>,
<code>uciCommand</code>, <code>newSession</code>, <code>moveToUci</code>, and <code>encodeMove</code>.</p>
<h3>Position fields</h3>
${kv([
    ["sideToMove, capturedPiece", "SF."],
    ["castlingRightsMask", "SF."],
    ["castlingRookSquare", "SF."],
    ["castlingRights", "SF and Gaia."],
    ["epSquare", "SF, Gaia, and Pat."],
    ["halfmoveClock", "The FEN field&rsquo;s name; Gaia."],
    ["gamePly", "SF and Pat."],
    ["previous", "SF <code>StateInfo.previous</code>."],
    ["board, pieceCount, kingSq", "Most of the five."],
  ])}
<h3>Search and constants</h3>
${kv([
    ["alpha, beta, depth, ply", "The usual words."],
    ["us, them, from, to", "The usual words."],
    ["softMs, hardMs", "Gaia&rsquo;s soft and hard limits."],
    ["Line", "Chal <code>PVLine</code>, plus the score."],
    ["Result", "Its fields follow SF <code>RootMove</code> and UCI&rsquo;s words."],
    ["MATE, INF, DRAW", "SF <code>VALUE_MATE</code>, <code>VALUE_INFINITE</code>, <code>VALUE_DRAW</code>."],
    ["MAX_PLY", "SF."],
    ["EMPTY", "The usual mailbox word; SF <code>NO_PIECE</code>."],
    ["FLAG_EP, FLAG_CASTLE", "Chal."],
    ["PIECE_CHARS", "SF <code>PieceToChar</code>."],
  ])}`)];
}

function extendingIntro() {
  return page(`<h2>Adding a feature</h2>
<p>Pedagog leaves out most of what makes engines strong, on purpose, so the code stays short. Each of the following
pages sketches one popular feature as edits to the code: the lines struck through are replaced by the bold
ones. Each says what a user would notice, from the bench (12 positions to depth 5); none is rated in games yet, and
each will become a library of its own.</p>
<table class="kv">${EXTENSIONS.map((x) => `<tr><td>${x.key}</td><td>${x.title}</td></tr>`).join("")}</table>
<p>Others to try, in the same way: a transposition table, null-move pruning,
late-move reductions, aspiration windows, and pawn-structure terms in evaluate().</p>`);
}

function extension(x, escape) {
  const diff = x.edits.map(([from, to]) => {
    const a = from.split("\n"), b = to.split("\n");
    const lead = a.findIndex((l, i) => l !== b[i]);
    const common = lead < 0 ? a.length : lead;
    const tail = (() => { let n = 0; while (n < a.length - common && n < b.length - common && a.at(-1 - n) === b.at(-1 - n)) n++; return n; })();
    const keep = (ls) => ls.map((l) => `  ${escape(l)}`);
    return [...keep(a.slice(0, common)),
      ...a.slice(common, a.length - tail).map((l) => `<span class="del">- ${escape(l)}</span>`),
      ...b.slice(common, b.length - tail).map((l) => `<span class="add">+ ${escape(l)}</span>`),
      ...keep(a.slice(a.length - tail))].join("\n");
  });
  return page(`<h2>${x.title}</h2>
<p>${x.what}</p>
<p><i>What changes for the user.</i> ${x.result}</p>
${diff.map((d) => `<pre class="diff">${d}</pre>`).join("\n")}
<p class="caveat">Measured with <code>bun engine.ts bench</code> (12 positions, depth 5) on the edited file; not yet rated in games.</p>`);
}

function readingCode() {
  return page(`<h2>Reading the listing</h2>
<p>The code is set in full, in the order of the file, in three sections; the notes on a section follow its code.
Each section opens on a right-hand page with its call tree and a list of its figures and tables. The numbers in the margin are line numbers; the prose between <code>/*</code> and
<code>*/</code> is the file&rsquo;s own comments. The index at the back lists every type, class, and function, with its
page.</p>`);
}

function quickStart() {
  return page(`<h2>Quick start</h2>
<p>Pedagog is a chess engine in one TypeScript file, <code>engine.ts</code>, that runs under Bun. It needs Bun and
Git. Fetch the repository and run the tests:</p>
${sh(`git clone https://github.com/ogennadi/pedagog
cd pedagog
bun install
bun test`)}
<p>Then play it, in one of three ways:</p>
${sh(`bun engine.ts                       # UCI in the terminal: uci, go depth 5
bun build --compile engine.ts --outfile pedagog.exe   # for a chess GUI
bun run web                         # the web app on localhost:8080`)}
<p><code>setoption name Skill_Level value N</code> sets its strength, from 1 (random moves) to 10 (about 1755 Elo).</p>
<h3>This book</h3>
<p>The code follows, in three sections: S1 Search, S2 Chess Rules, and S3 UCI. Each opens on a right-hand page with
its call tree and a list of its figures; the notes on a section come after its code. A note&rsquo;s
&ldquo;line N&rdquo; is a link to that line, and a section heading&rsquo;s &ldquo;notes p. N&rdquo; to its first
note. The appendices cover using the engine (Appendix A), the development tools and names (B), features it leaves out (C), and the
JavaScript and TypeScript it is written in (D).</p>`);
}

// The sections of the code, from the title comment's table of contents and the banners: [{ id, name, at }].
function codeSections(lines) {
  const names = new Map(lines.slice(0, 30).map((l) => l.match(/^\s+(S\d)\s{2,}(.+?)\s{2,}/)).filter(Boolean)
    .map(([, id, name]) => [id, name]));
  return lines.flatMap((line, i) => {
    const m = /^ {3}(S\d)\s{2}/.exec(line);
    return m && lines[i - 1]?.startsWith("/* =====") ? [{ id: m[1], name: names.get(m[1]), at: i }] : [];
  });
}

// Every page of the book besides the code, in order, each with
//   place: "front" (after the title page), "back" (after the code), or none: after its anchor's section;
//   head: its running head; chapter: what its figures and tables are numbered by (1-3 for S1-S3, A-D);
//   and, for a contents entry, entry: { number, title, about }.
export function manualBook(codeOrder, { engine, escape, lines, figcap }) {
  const sections = codeSections(lines);
  const sectionOf = (anchor) => {
    const at = lines.findIndex((l) => l.includes(anchor));
    return sections.filter((s) => s.at <= at).at(-1);
  };
  const back = (head, sheets) => sheets.map((s) => ({ ...s, place: "back", head, chapter: head.match(/^Appendix (\w)/)[1] }));
  const developing = codeOrder.filter((s) => s.part === "developing");
  const works = codeOrder.filter((s) => s.part !== "developing").map((s) => {
    const sec = sectionOf(s.anchor);
    return { ...s, head: `${sec.id}  ${sec.name} \u00b7 notes`, chapter: sec.id.slice(1) };
  });
  // The opener's sentence, and a shorter one for the contents (one line).
  const appendix = (number, title, about, short) => ({ ...opener(number, title, about), entry: { number, title, about: short } });
  return [
    { ...quickStart(), place: "front", head: "Quick start",
      entry: { number: "", title: "Quick start", about: "Install, test, and play" } },
    ...works,
    ...back("Appendix A  Using", [appendix("A", "Using", "Installing Pedagog, running it in a terminal or a chess GUI, and the web app.", "Install, run, the web app"),
      install(), running({ engine, escape }), webApp(), readingCode()]),
    ...back("Appendix B  Developing", [appendix("B", "Developing", "The tools for changing the engine and measuring what a change does, and where its names come from.", "Tools, matches, measurements, and names"),
      devEnv(), ...developing, ...naming()]),
    ...back("Appendix C  Extending", [appendix("C", "Extending", "Popular features Pedagog leaves out, and how each could be added.", "Features left out, and how to add them"),
      extendingIntro(), ...EXTENSIONS.map((x) => extension(x, escape))]),
    ...back("Appendix D  JavaScript", [appendix("D", "JavaScript", "Every feature of JavaScript and TypeScript the engine uses, with the line where it first appears.", "A refresher on the language"),
      ...jsSheetPages(lines).map(page)]),
  ];
}
