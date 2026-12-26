// Snapshot the engines of the appendix:  bun extra/book/appendix/refresh-engines.js
// Writes engines.json and logos/ beside this file, so the book builds without the engines or their sources.
// Each engine's source is a git checkout (default ../engine-list/.cache/src/<dir>, or ENGINE_SRC=<dir of checkouts>).
// Its UCI output is what its binary prints for "uci" (STOCKFISH, GAIA, LC0 with MAIA_WEIGHTS), or, with no
// binary, the lines its source prints; an engine with uci: null has none. ONLY=<names> refreshes just those (see below). The extras, a source
// listing (Chal, Chess Coding Challenge, Gaia, Sapeli, Patricia) and Maia-1900's Lichess rating history (Lc0), are refreshed for every engine.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const here = import.meta.dir;
const root = resolve(here, "..", "..", "..");
const sources = process.env.ENGINE_SRC ?? resolve(root, "..", "engine-list", ".cache", "src");
const logos = resolve(root, "..", "engine-list", ".cache", "logos");

const sourceLines = (src, file) => readFileSync(join(src, file), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);

// The lines from the first matching start to the first matching end after it, numbered from 1.
function cut(src, file, isStart, isEnd, dedent = 0) {
  const lines = sourceLines(src, file);
  const start = lines.findIndex(isStart);
  const end = lines.findIndex((l, i) => i >= start && isEnd(l));
  if (start < 0 || end < 0) throw new Error(`${file}: listing not found`);
  return { from: `${file}, lines ${start + 1}–${end + 1}`,
    lines: lines.slice(start, end + 1).map((l) => l.startsWith(" ".repeat(dedent)) ? l.slice(dedent) : l) };
}

// maia9, the Lichess bot that plays the Maia-1900 weights: its classical rating over the 365 days before the
// download, as [date, rating] a day (Lichess keeps each day's last rating; its months count from 0). Lichess
// sometimes answers [] instead; MAIA_HISTORY=<file> reads a saved download of the same URL.
async function maiaRatings() {
  const url = "https://lichess.org/api/user/maia9/rating-history";
  const file = process.env.MAIA_HISTORY;
  const history = file ? JSON.parse(readFileSync(file, "utf8")) : await (await fetch(url)).json();
  const classical = history.find((p) => p.name.toLowerCase() === "classical");
  if (!classical) throw new Error(`${file ?? url}: no classical ratings (Lichess answered ${JSON.stringify(history).slice(0, 40)})`);
  const fetched = file ? statSync(file).mtime : new Date();
  const since = new Date(fetched.getTime() - 365 * 864e5);
  const days = classical.points.map(([y, m, d, rating]) => [new Date(Date.UTC(y, m, d)), rating])
    .filter(([date]) => date >= since).map(([date, rating]) => [date.toISOString().slice(0, 10), rating]);
  return { from: `maia9's classical rating on Lichess, a point a day, ${url.replace(/^https:\/\//, "")}, fetched `
    + fetched.toISOString().slice(0, 10), days };
}

const ENGINES = [
  { name: "Chal", dir: "Chal", author: "Naman Thanki", license: "MIT",
    use: "The model for the layout of the source: options beside uciok, search near the top.",
    listing: (src) => ({ title: "The header of chal.c, the model for this book's contents",
      ...cut(src, "src/chal.c", (l) => l.startsWith("/*"), (l) => l.trim() === "*/") }),
    logo: (src) => join(src, "logo.png"),
    uci: (src) => {
      const text = readFileSync(join(src, "src", "chal.c"), "utf8");
      const version = /#define CHAL_VERSION "([^"]+)"/.exec(text)[1];
      const printed = /printf\("(id name Chal " CHAL_VERSION "[^)]*uciok\\n)"\)/.exec(text)[1];
      return { from: "printed by src/chal.c (no binary)",
        text: printed.replace('" CHAL_VERSION "', version).replace(/\\n/g, "\n") };
    } },
  { name: "Chess Coding Challenge", dir: "Chess-Challenge", author: "Sebastian Lague", license: "MIT",
    expand: ["Chess-Challenge/src", "Chess-Challenge/src/API", "Chess-Challenge/src/My Bot", "Chess-Challenge/src/Evil Bot",
      "Chess-Challenge/src/Framework", "Chess-Challenge/src/Framework/Application", "Chess-Challenge/src/Framework/Chess",
      "Chess-Challenge/src/Framework/Chess/Board",
      "Chess-Challenge/src/Framework/Chess/Helpers", "Chess-Challenge/src/Framework/Chess/Move Generation",
      "Chess-Challenge/src/Framework/Chess/Result"],
    runtime: "A bot class inside the challenge's app (C#, .NET 6), not a UCI engine.",
    use: "One of the five naming sources (Appendix B): its API's names, such as SquareIsAttackedByOpponent.",
    note: "The framework of the Tiny Chess Bot Challenge (2023): each entry is MyBot.cs, written against this API "
      + "in at most 1024 tokens.",
    listing: (src) => ({ title: "MyBot.cs, the starting bot: Think() gets the board and a timer, and returns a move",
      ...cut(src, "Chess-Challenge/src/My Bot/MyBot.cs", (l) => l.startsWith("using"), (l) => l === "}") }),
    uci: () => null },
  { name: "Gaia", dir: "Gaia", author: "Jean-François Romang, David Rabel", license: "GPL-3.0-or-later",
    use: "The model for the skill levels (depth, blunders, vision) and the Skill_Seed option.",
    listing: (src) => ({ title: "Gaia's ladder: Pedagog's levels keep its depth and vision columns",
      ...cut(src, "src/skill.rs", (l) => l.startsWith("const LADDER"), (l) => l === "];", 4) }),
    logo: () => join(logos, "Gaia.jpg"),
    binary: process.env.GAIA, args: [] },
  { name: "Lc0/Maia", dir: "Leela_Chess", author: "the LCZero authors", license: "GPL-3.0-or-later",
    use: "The rating anchor: level 10 is set against Lc0 playing the Maia-1900 weights.",
    note: "Maia (CSSLab, University of Toronto, github.com/CSSLab/maia-chess) is not an engine but a set of "
      + "neural-network weights, trained to play the moves humans play; maia-1900.pb.gz learned from Lichess "
      + "games of players rated about 1900. Lc0 runs them, here at one node per move (cutechess nodes=1).",
    ratings: maiaRatings,
    binary: process.env.LC0, args: process.env.MAIA_WEIGHTS ? [`--weights=${process.env.MAIA_WEIGHTS}`] : [] },
  { name: "Stockfish", dir: "Stockfish", author: "the Stockfish developers", license: "GPL-3.0",
    use: "The judge of blunders, and the convention for the bench command's last line.",
    logo: () => join(logos, "Stockfish.jpg"),
    binary: process.env.STOCKFISH, args: [] },
  { name: "Sapeli", dir: "Sapeli", author: "Toni Helminen", license: "GPL-3.0-or-later",
    use: "A one-knob skill level to compare (Choosing the knobs): Level 0-100 adds random noise to the evaluation.",
    listing: (src) => ({ title: "Sapeli's Eval(): below Level 100, every evaluation gets random noise",
      ...cut(src, "Sapeli.c", (l) => l.startsWith("static int Eval(const bool wtm)"), (l) => l === "}") }),
    logo: () => join(logos, "Sapeli.jpg"),
    uci: (src) => {
      const text = readFileSync(join(src, "Sapeli.c"), "utf8");
      const value = (name) => new RegExp(`\\b${name} = (\\w+)`).exec(text)[1];
      const values = { NAME: /#define NAME\s+"([^"]+)"/.exec(text)[1], LEVEL: value("LEVEL"),
        MOVEOVERHEAD: value("MOVEOVERHEAD"), CHESS960: value("CHESS960") };
      const body = /static void UciUci\(void\) \{([\s\S]*?)\n\}/.exec(text)[1];
      const printed = [...body.matchAll(/Print\("([^"]*)"(?:, ([^;]*))?\);/g)].map(([, format, arg]) => {
        const v = arg === undefined ? "" : /CHESS960/.test(arg) ? (values.CHESS960 === "true" ? "true" : "false")
          : values[arg.trim()];
        return format.replace(/%[is]/, v);
      });
      return { from: "printed by Sapeli.c (no binary)", text: printed.join("\n") + "\n" };
    } },
  { name: "Patricia", dir: "Patricia", author: "Adam Kulju", license: "MIT", expand: ["engine/src"],
    use: "A skill level to compare (Choosing the knobs): Skill_Level spends a centipawn-loss budget among its top five moves.",
    listing: (src) => ({ title: "Patricia's search_human(): the evaluation is untouched; the move is chosen from five "
        + "searched lines, against a centipawn-loss budget",
      ...cut(src, "engine/src/human.h", (l) => l.startsWith("// cp loss 5 "), (l) => l === "}") }),
    logo: () => join(logos, "Patricia.jpg"),
    uci: (src) => {
      const text = readFileSync(join(src, "engine", "src", "uci.h"), "utf8");
      const block = /command == "uci"\) \{\s*printf\(((?:\s*"[^"]*")+)\);/.exec(text)[1];
      const lines = [...block.matchAll(/"([^"]*)"/g)].map(([, s]) => s).join("").replace(/\\n/g, "\n");
      return { from: "printed by engine/src/uci.h (no binary)", text: lines + "uciok\n" };
    } },
];

const LANGUAGES = { ".c": "C", ".cpp": "C++", ".cc": "C++", ".hpp": "C++", ".rs": "Rust", ".py": "Python",
  ".js": "JavaScript", ".ts": "TypeScript", ".sh": "Shell", ".go": "Go", ".java": "Java", ".cs": "C#" };
const hidden = (name) => name.startsWith(".");

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => !hidden(e.name))
  .flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

// Lines of code per language, most first; a .h counts as C++ beside .cpp files, else as C.
function languages(src) {
  const files = walk(src);
  const cpp = files.some((f) => extname(f) === ".cpp");
  const lang = (f) => extname(f) === ".h" ? (cpp ? "C++" : "C") : LANGUAGES[extname(f)];
  const counts = files.reduce((acc, f) => {
    const l = lang(f);
    return l ? { ...acc, [l]: (acc[l] ?? 0) + readFileSync(f, "utf8").split("\n").length } : acc;
  }, {});
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([language, lines]) => ({ language, lines }));
}

// The top two levels, hidden entries left out: every directory, and the second level's files by name if few,
// else counted by extension.
// The source tree, two levels down, and the dirs in `expand` (paths from the top) one level further. The top level
// and those dirs list every file; others summarise more than 6 by extension.
function tree(src, depth = 2, expand = [], rel = "", prefix = "") {
  const entries = readdirSync(src, { withFileTypes: true }).filter((e) => !hidden(e.name))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  const dirs = entries.filter((e) => e.isDirectory());
  const files = entries.filter((e) => !e.isDirectory());
  const ext = (e) => extname(e.name) || "no extension";
  const byExt = Object.entries(files.reduce((acc, e) => ({ ...acc, [ext(e)]: (acc[ext(e)] ?? 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1]);
  const fileItems = rel === "" || expand.includes(rel) || files.length <= 6 ? files.map((e) => ({ name: e.name }))
    : [{ name: `(${files.length} files: ${byExt.map(([x, n]) => `${n} ${x}`).join(", ")})` }];
  const items = [...dirs.map((e) => ({ name: `${e.name}/`, dir: e.name })), ...fileItems];
  return items.flatMap((item, i) => {
    const last = i === items.length - 1;
    const line = `${prefix}${last ? "└── " : "├── "}${item.name}`;
    const path = item.dir && (rel ? `${rel}/${item.dir}` : item.dir);
    return item.dir && (depth > 1 || expand.includes(path))
      ? [line, ...tree(join(src, item.dir), depth - 1, expand, path, prefix + (last ? "    " : "│   "))]
      : [line];
  });
}

function uciOf(engine, src) {
  if (engine.uci) return engine.uci(src);
  if (engine.uci === null) return null;
  if (!engine.binary || !existsSync(engine.binary)) throw new Error(`${engine.name}: set the binary's path (see ENGINES)`);
  const run = spawnSync(engine.binary, engine.args, { input: "uci\nquit\n", encoding: "utf8", timeout: 30000 });
  const text = run.stdout.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim() && !l.startsWith("info string"))
    .join("\n") + "\n";
  return { from: ["printed by", basename(engine.binary), ...engine.args.map((a) => a.replace(/=.*[\\/]/, "="))].join(" "), text };
}

mkdirSync(join(here, "logos"), { recursive: true });
// ONLY=Lc0/Maia,Chal refreshes just those engines and keeps the others' snapshots, so their binaries are not needed;
// ONLY=none refreshes only the extras.
const only = process.env.ONLY?.split(",");
const kept = only ? JSON.parse(readFileSync(join(here, "engines.json"), "utf8")) : [];
const gitIn = (src) => (...args) => spawnSync("git", ["-C", src, ...args], { encoding: "utf8" }).stdout.trim();

// A kept engine's listing must come from the commit its snapshot names.
async function extras(engine, src, commit) {
  if (engine.listing && gitIn(src)("log", "-1", "--format=%h %cs") !== commit)
    throw new Error(`${engine.name}: check out ${commit} in ${src} for its listing`);
  return { listing: engine.listing?.(src) ?? null, ratings: (await engine.ratings?.()) ?? null };
}

const engines = await Promise.all(ENGINES.map(async (engine) => {
  const old = kept.find((e) => e.name === engine.name);
  const src = join(sources, engine.dir);
  if (only && !only.includes(engine.name)) {
    if (!old) throw new Error(`${engine.name}: no snapshot to keep; add it to ONLY`);
    return { ...old, ...(await extras(engine, src, old.commit)) };
  }
  const git = gitIn(src);
  const logoFrom = engine.logo?.(src);
  const logo = logoFrom && existsSync(logoFrom) ? `${engine.name.replace(/\W/g, "")}${extname(logoFrom)}` : null;
  if (logo) copyFileSync(logoFrom, join(here, "logos", logo));
  const uci = uciOf(engine, src);
  const commit = git("log", "-1", "--format=%h %cs");
  return { name: engine.name, author: engine.author, license: engine.license, use: engine.use,
    runtime: engine.runtime ?? null, note: engine.note ?? null, url: git("remote", "get-url", "origin").replace(/\.git$/, ""),
    commit, logo, languages: languages(src), tree: tree(src, 2, engine.expand),
    uciFrom: uci?.from ?? null, uci: uci?.text ?? null, ...(await extras(engine, src, commit)) };
}));
writeFileSync(join(here, "engines.json"), JSON.stringify(engines.toSorted((a, b) => a.name.localeCompare(b.name)), null, 1) + "\n");
console.log(engines.map((e) => `${e.name}: ${(e.uci ?? "no UCI").split("\n")[0]}; logo ${e.logo ?? "none"}; ` +
  `${e.languages.slice(0, 2).map((l) => l.language).join(", ")}; ${e.tree.length} tree lines`).join("\n"));
