// Check the variants' move generators against perft files in python-chess's format (its
// examples/perft folder): `bun perft.js <folder> [maxNodes] [summary.json]`. Each "id"/"epd" block
// lists "perft <depth> <nodes>"; depths whose count is above maxNodes (default 1,000,000) are skipped.
// The summary (per file: positions, checks, skipped, deepest depth, nodes) is what the manual prints,
// since the files themselves are python-chess's and not in this repository.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { variantsJs } from "./variants-js.js";

const [folder, maxNodesArg, summaryPath] = process.argv.slice(2);
const maxNodes = Number(maxNodesArg ?? 1_000_000);
const summary = [];
const started = performance.now();

const context = vm.createContext({ performance, console });
vm.runInContext(variantsJs(), context);
const engine = (expr) => vm.runInContext(expr, context);
const variantOf = (file) => engine(
  `VARIANTS.find((rules) => rules.name === ${JSON.stringify(file === "giveaway" ? "antichess" : file)})`);

let failures = 0, checked = 0;
for (const name of readdirSync(folder).filter((f) => f.endsWith(".perft")).sort()) {
  const rules = variantOf(name.replace(/\.perft$/, ""));
  if (!rules) { console.log(`skip ${name}: no such variant`); continue; }
  const entry = { file: name, variant: rules.name, positions: 0, checks: 0, skipped: 0, deepest: 0, nodes: 0, largest: 0, passed: 0 };
  summary.push(entry);
  let pos = null, id = "";
  for (const line of readFileSync(join(folder, name), "utf8").split(/\r?\n/)) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === "id") id = rest.join(" ");
    else if (word === "epd") { pos = rules.parseFen(rest.join(" ")); entry.positions++; }
    else if (word === "perft" && pos) {
      const [depth, expected] = rest.map(Number);
      if (expected > maxNodes) { entry.skipped++; continue; }
      const got = engine("perft")(pos, depth);
      checked++;
      const ok = got === expected;
      if (!ok) failures++;
      Object.assign(entry, { checks: entry.checks + 1, passed: entry.passed + (ok ? 1 : 0), deepest: Math.max(entry.deepest, depth),
        nodes: entry.nodes + got, largest: Math.max(entry.largest, got) });
      console.log(`${ok ? "ok  " : "FAIL"} ${rules.name} ${id} perft ${depth}: ${got}` +
        (ok ? "" : ` (expected ${expected})`));
    }
  }
}
console.log(`${checked - failures}/${checked} passed`);
if (summaryPath) {
  writeFileSync(summaryPath, JSON.stringify({ source: "python-chess examples/perft", maxNodes,
    seconds: Math.round((performance.now() - started) / 1000), files: summary }, null, 1) + "\n");
}
process.exit(failures ? 1 : 0);
