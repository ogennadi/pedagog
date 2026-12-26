// Writes pencil-ladder.json, the book's record of how each level of engine.ts is rated from Maia-1900 alone
// (extra/variants/engine-pencil/TUNING.md, step 3): level 10 against Maia-1900, then each level against the level
// above it, 400 games a link in four 100-game runs (cutechess seeds 1-4). Level 10's runs are the retune's
// (extra/tools/out/pencil-tune, a copy of engine.ts with the same level-10 row); the others were played as
//   bun extra/tools/match.js L9 L10 100 --engine engine.ts --seed 1 --concurrency 14 \
//     --out extra/tools/out/pencil-maia --tag L9-L10-a
// for each level 9..2 against the level above, tags -a..-d with --seed 1..4. Then:
//   bun extra/variants/engine-book/pencil-ladder.js
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..", "..", "..");
const out = resolve(root, "extra", "tools", "out");
const engine = readFileSync(resolve(root, "engine.ts"), "utf8");
const engineHash = createHash("sha256").update(readFileSync(resolve(root, "engine.ts"))).digest("hex");
// A level's settings, without the row's comment (the comment holds ratings, which a copy may not share).
const levelRow = (text, level) => text.split(/\r?\n/).find((l) => new RegExp(`//\\s+${level}\\s+\\d+\\s+\\d+\\s*$`).test(l))?.split("//")[0];
const run = (dir, tag, level) => {
  const path = resolve(out, dir, `${tag}.json`);
  if (!existsSync(path)) throw new Error(`missing ${path}: play it first (see the header)`);
  const meta = JSON.parse(readFileSync(path, "utf8"));
  const source = meta.artifacts.find((a) => a.kind === "Pedagog source");
  // A run must have played engine.ts's own level: engine.ts itself, or a copy with the same row for the level.
  if (source.sha256 !== engineHash && levelRow(readFileSync(source.path, "utf8"), level) !== levelRow(engine, level)) {
    throw new Error(`${tag}: ${source.path} plays another level ${level} than engine.ts`);
  }
  const r = meta.result;
  return { tag, seed: meta.seed, wins: r.firstWins, losses: r.secondWins, draws: r.draws, seconds: meta.durationSeconds };
};
const runs = (dir, prefix, level) => ["a", "b", "c", "d"].map((t) => run(dir, `${prefix}-${t}`, level));
const links = [{ level: 10, opponent: "maia-1900", runs: runs("pencil-tune", "L10-c86", 10) },
  ...[9, 8, 7, 6, 5, 4, 3, 2].map((level) => ({ level, opponent: `L${level + 1}`, runs: runs("pencil-maia", `L${level}-L${level + 1}`, level) }))];
writeFileSync(resolve(import.meta.dir, "pencil-ladder.json"), JSON.stringify({ maia: 1755, concurrency: 14, links }, null, 2) + "\n");
console.log(`wrote pencil-ladder.json: ${links.length} links, ${links.reduce((t, l) => t + l.runs.length, 0)} runs`);
