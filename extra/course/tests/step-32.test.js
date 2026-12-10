import { expect, test } from "bun:test";
import { engine } from "./course.js";

test("bench prints each position's nodes, then the total", () => {
  const e = engine();
  const lines = e.uci("bench 2");
  expect(lines).toHaveLength(e.read("BENCH_FENS.length") + 1);
  expect(lines[0]).toMatch(/^info string \d+ nodes  rnbqkbnr/);
  expect(lines.at(-1)).toMatch(/^1975 nodes \d+ nps$/);
});

test("bench 3 has pencil's signature, 25841 nodes", () => {
  const e = engine();
  expect(e.uci("bench 3").at(-1)).toMatch(/^25841 nodes /);
}, 60000);
