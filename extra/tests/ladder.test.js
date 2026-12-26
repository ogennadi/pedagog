import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..", "..");

// The engine book prints pencil-ladder.json's ratings beside engine.ts's LEVEL_SETTINGS. A retune
// that changes a row without new games would print ratings of settings the engine no longer plays.
test("pencil-ladder.json rates the settings that engine.ts plays", () => {
  const rows = Object.fromEntries(readFileSync(resolve(root, "engine.ts"), "utf8").split(/\r?\n/).flatMap((l) => {
    const m = l.match(/\{\s*depth:\s*(\d+),\s*vision:\s*(\d+),\s*checkVision:\s*(\d+)\s*\},\s*\/\/\s*(\d+)/);
    return m && m[4] !== "1" ? [[`L${m[4]}`, `${m[1]}-${m[2]}-${m[3]}`]] : [];
  }));
  const ladder = JSON.parse(readFileSync(resolve(root, "extra/variants/engine-book/pencil-ladder.json"), "utf8"));
  expect(ladder.settings, "retune: run extra/tools/tune-pencil.js --write, or pencil-ladder.js").toEqual(rows);
});
