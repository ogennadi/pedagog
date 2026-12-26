// Caches one level's rating match for the book (extra/tools/rating-cache.json), so building the
// book never plays games. The match is the retune's (extra/variants/engine-pencil/TUNING.md):
// level 10 against Maia-1900 (1755), the one rating every other hangs from, in four 100-game runs,
// cutechess seeds 1-4:
//   bun extra/tools/match.js L10 maia-1900 100 --seed 1 --concurrency 14 \
//     --out extra/tools/out/pencil-tune --tag L10-c86-a
// and seeds 2-4 as tags -b, -c and -d; then:
//   bun extra/tools/rating-cache.js 10 pencil-tune/L10-c86-a pencil-tune/L10-c86-b pencil-tune/L10-c86-c pencil-tune/L10-c86-d
// The retune played a copy of engine.ts (its --engine); the cache names it engine.ts, and Lc0 and
// Maia's weights by the names match.js looks for (LC0, MAIA_DIR).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const here = dirname(Bun.main);
const root = resolve(here, "..", "..");
const [level, ...tags] = [Number(process.argv[2]), ...process.argv.slice(3)];
if (!level || !tags.length) throw new Error("usage: bun extra/tools/rating-cache.js LEVEL TAG [TAG...]");
const MAIA = 1755;

// One game, as UCI moves, so the book can check the engines still play it.
const { engine } = await import(resolve(root, "extra", "tests", "engine.js"));
const c = engine().read("({ parseFen, legalMoves, makeLegalMove, moveToUci, parseSquare })");
const LETTERS = " PNBRQK";
const toUci = (fen, san) => san.split(" ").filter((t) => !/^\d+\.|^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).reduce(({ pos, moves }, token) => {
  const t = token.replace(/[+#!?]/g, "");
  const castle = { "O-O": "g", "O-O-O": "c" }[t];
  const [, piece = "P", file, rank, to, promo] = castle ? [] : t.match(/^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])=?([NBRQ])?$/);
  const fits = c.legalMoves(pos).filter((m) => {
    const u = c.moveToUci(m, false), type = LETTERS[pos.board[c.parseSquare(u.slice(0, 2))] & 7];
    if (castle) return type === "K" && u[2] === castle && Math.abs(u.charCodeAt(0) - u.charCodeAt(2)) === 2;
    return type === piece && u.slice(2, 4) === to && (!file || u[0] === file) && (!rank || u[1] === rank) &&
      (u[4] ?? "") === (promo ?? "").toLowerCase();
  });
  if (fits.length !== 1) throw new Error(`cannot read ${token} in ${fen}`);
  return { pos: c.makeLegalMove(pos, fits[0]), moves: [...moves, c.moveToUci(fits[0], false)] };
}, { pos: c.parseFen(fen), moves: [] }).moves;

const portable = (arg) => arg.split(root + "\\").join("").split(root + "/").join("").replace(/\\/g, "/")
  .replace(/^.*cutechess-cli(\.exe)?$/, "cutechess-cli").replace(/^cmd=.*bun(\.exe)?$/, "cmd=bun");
const games = (pgn) => [...pgn.matchAll(/\[White "([^"]+)"\][\s\S]*?\[Result "([^"]+)"\][\s\S]*?\[FEN "([^"]+)"\][\s\S]*?\n\n([\s\S]*?)\n\n/g)]
  .map(([, white, result, fen, text]) => ({ white, result, fen, text }));
const runs = tags.map((tag) => {
  const meta = JSON.parse(readFileSync(resolve(here, "out", `${tag}.json`), "utf8"));
  const played = games(readFileSync(resolve(here, "out", `${tag}.pgn`), "utf8"));
  const score = played.reduce((acc, { white, result }) => {
    if (result === "1/2-1/2") return { ...acc, draws: acc.draws + 1 };
    const won = (result === "1-0") === (white === `L${level}`);
    return won ? { ...acc, wins: acc.wins + 1 } : { ...acc, losses: acc.losses + 1 };
  }, { wins: 0, losses: 0, draws: 0 });
  // The candidate copy is engine.ts.
  const today = (args) => args.map(portable).map((a) => a
    .replace(/^extra\/tools\/out\/pencil-tune\/cand-[^/]+\.ts$/, "engine.ts").replace(/(arg=)extra\/tools\/out\/pencil-tune\/cand-[^/]+\.ts$/, "$1engine.ts")
    .replace(/^cmd=.*lc0(\.exe)?$/, "cmd=lc0").replace(/^(arg=--weights=).*[\\/](maia-\d+\.pb\.gz)$/, "$1$2"));
  const match = today(meta.invocation.slice(1));
  const drop = match.indexOf("--out");
  return {
    seed: meta.seed,
    match: [...match.slice(0, drop), "--tag", match[match.indexOf("--tag") + 1]],
    cutechess: today(meta.command),
    ...score,
    sample: { fen: played[0].fen, white: played[0].white,
      moves: toUci(played[0].fen, played[0].text.replace(/\{[^}]*\}/g, "").replace(/\s+/g, " ").trim()) },
  };
});
const opponent = (meta) => meta.players[1];
const first = JSON.parse(readFileSync(resolve(here, "out", `${tags[0]}.json`), "utf8"));
if (opponent(first) !== "maia-1900") throw new Error(`${tags[0]}: the opponent is ${opponent(first)}, not maia-1900`);
const out = resolve(here, "rating-cache.json");
writeFileSync(out, JSON.stringify({ level, opponent: "maia-1900", opponentRating: MAIA, earlier: null, runs }, null, 2) + "\n");
console.log(`wrote ${out}`);
