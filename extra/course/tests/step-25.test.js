import { expect, test } from "bun:test";
import { engine, ENGINE, START } from "./course.js";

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

test("eval and key show what the engine sees", () => {
  const e = engine();
  expect(e.uci("position startpos", "eval", "key"))
    .toEqual(["eval 0 (side to move)", "key 35"]);
  expect(e.uci("position fen 4k3/8/8/8/8/8/8/3QK3 b - - 0 1", "eval")[0])
    .toMatch(/^eval -\d+ \(side to move\)$/);
  expect(e.uci("d").at(-1)).toStartWith("fen ");
  expect(e.uci(`position fen ${START}`, "key")).toEqual(["key 35"]);
});

// Pencil is read on phones, so no line may be wider than 80 columns.
test("the engine's lines fit in 80 columns", async () => {
  const lines = (await Bun.file(ENGINE).text()).split(/\r?\n/);
  const wide = lines.map((line, i) => ({ line: i + 1, width: line.length }))
    .filter(({ width }) => width > 80);
  expect(wide).toEqual([]);
});