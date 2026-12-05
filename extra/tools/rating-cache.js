// Caches one level's rating match for the book (extra/tools/rating-cache.json), so building the
// book never plays games. First play the rounds, e.g. for level 3:
//   bun extra/tools/match.js L3 prev:L3 400 --previous-engine extra/variants/engine-classic/engine-classic.ts \
//     --seed 43 --concurrency 14 --tag book-L3-s43
// and the same with --seed 61 --tag book-L3-s61; then: bun extra/tools/rating-cache.js 3 43 61
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const here = dirname(Bun.main);
const root = resolve(here, "..", "..");
const [level, ...seeds] = process.argv.slice(2).map(Number);
if (!level || !seeds.length) throw new Error("usage: bun extra/tools/rating-cache.js LEVEL SEED [SEED...]");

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
const runs = seeds.map((seed) => {
  const tag = `book-L${level}-s${seed}`;
  const meta = JSON.parse(readFileSync(resolve(here, "out", `${tag}.json`), "utf8"));
  const played = games(readFileSync(resolve(here, "out", `${tag}.pgn`), "utf8"));
  const score = played.reduce((acc, { white, result }) => {
    if (result === "1/2-1/2") return { ...acc, draws: acc.draws + 1 };
    const won = (result === "1-0") === (white === `L${level}`);
    return won ? { ...acc, wins: acc.wins + 1 } : { ...acc, losses: acc.losses + 1 };
  }, { wins: 0, losses: 0, draws: 0 });
  return {
    seed,
    match: meta.invocation.slice(1).map(portable),
    cutechess: meta.command.map(portable),
    ...score,
    sample: { fen: played[0].fen, white: played[0].white,
      moves: toUci(played[0].fen, played[0].text.replace(/\{[^}]*\}/g, "").replace(/\s+/g, " ").trim()) },
  };
});
// The opponents' ratings, from the ladder that rated engine-classic.ts (28 pairings of 300 games,
// Maia-1900 = 1755; engine.ts's table at 9f552d7^).
const CLASSIC = { 2: 905, 3: 1026, 4: 1149, 5: 1219, 6: 1351, 7: 1442, 8: 1543, 9: 1646, 10: 1741 };
// What LEVEL_SETTINGS' "measured" column was measured with, before cb1a171 changed ZOBRIST_SEED.
const EARLIER = { 3: { zobristSeed: "0x2545F491", tags: ["h2r1", "hfr1"], wins: 387, losses: 405, draws: 8 } };
const out = resolve(here, "rating-cache.json");
writeFileSync(out, JSON.stringify({ level, opponent: `engine-classic.ts level ${level}`, opponentRating: CLASSIC[level],
  earlier: EARLIER[level] ?? null, runs }, null, 2) + "\n");
console.log(`wrote ${out}`);
