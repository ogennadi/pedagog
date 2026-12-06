// Collects the Skill_Seed sweep for this book (seed-sweep.json beside this file), so building the book plays no games.
// Level 3 against engine-classic.ts level 3, 400 games a run. First play the runs:
//   for each SEED in 0..9:
//     bun extra/tools/match.js L3 prev:L3 400 --engine extra/variants/engine-noprose/engine-noprose.ts \
//       --previous-engine extra/variants/engine-classic/engine-classic.ts --option Skill_Seed=SEED --seed 43 \
//       --concurrency 14 --out extra/tools/out/noprose-seeds --tag L3-skillSEED
//   and Skill_Seed 0 with opening orders --seed 7, 61, 101 (--tag L3-skill0-openN);
// then: bun extra/variants/engine-noprose/seed-sweep.js
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const here = import.meta.dir;
const outDir = resolve(here, "..", "..", "tools", "out", "noprose-seeds");
const opponentRating = JSON.parse(readFileSync(resolve(here, "rating-cache.json"), "utf8")).opponentRating;
const run = (tag) => {
  const path = resolve(outDir, `${tag}.json`);
  if (!existsSync(path)) throw new Error(`missing ${path}: play it first (see the header)`);
  const { seed, result, configuration } = JSON.parse(readFileSync(path, "utf8"));
  const skillSeed = Number(configuration.engineOptions.find((o) => o.startsWith("Skill_Seed=")).split("=")[1]);
  return { skillSeed, openingSeed: seed, wins: result.firstWins, losses: result.secondWins, draws: result.draws };
};
const sweep = Array.from({ length: 10 }, (_, s) => run(`L3-skill${s}`));
const openings = [sweep[0], ...[7, 61, 101].map((o) => run(`L3-skill0-open${o}`))];

// How many bench moves Skill_Seeds 1-5 change, against Skill_Seed 0, at levels 3 and 10 (slow at level 10: minutes).
const { createContext, runInContext } = await import("node:vm");
const { engineJs } = await import(resolve(here, "..", "..", "tools", "engine-js.js"));
const context = createContext({ performance: { now: () => 0 }, console: { log() {} } });
runInContext(engineJs(resolve(here, "engine-noprose.ts")), context);
const c = runInContext("({ parseFen, think, skillFor, limitsFor, BENCH_FENS, moveToUci })", context);
const moves = (level, seed) => c.BENCH_FENS.map((fen) => {
  const pos = c.parseFen(fen);
  const r = c.think(pos, c.limitsFor({ depth: 20 }, pos.sideToMove, level), c.skillFor(level, seed),
    { now: () => 0, shouldStop: () => false, onInfo() {} });
  return c.moveToUci(r.bestMove, false);
});
const changed = (level) => {
  const base = moves(level, 0);
  return [1, 2, 3, 4, 5].map((seed) => moves(level, seed).filter((m, i) => m !== base[i]).length);
};
const bench = { positions: c.BENCH_FENS.length, changed: { 3: changed(3), 10: changed(10) } };

writeFileSync(resolve(here, "seed-sweep.json"), JSON.stringify({
  level: 3, opponent: "engine-classic.ts level 3", opponentRating, target: 1046, sweep, openings, bench }, null, 1) + "\n");
console.log(`wrote seed-sweep.json: ${sweep.length} Skill_Seeds, ${openings.length} opening orders`);
