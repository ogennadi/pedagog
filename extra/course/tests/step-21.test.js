import { expect, test } from "bun:test";
import { engine, searched } from "./course.js";

test("go takes a hanging queen, and reports it in an info line", () => {
  const e = engine();
  const lines = e.uci("position fen 4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1", "go depth 1");
  expect(lines.at(-1)).toBe("bestmove d1d5");
  expect(lines.at(-2)).toMatch(
    /^info depth 1 multipv 1 score cp \d+ nodes \d+ nps \d+ time \d+ pv d1d5$/);
});

test("go picks the move with the best evaluation for the side to move", () => {
  const e = engine();
  const { bestmove, last } = searched(
    e.uci("position fen 4k3/8/8/8/8/1r6/2P5/4K3 w - - 0 1", "go depth 1"));
  expect(bestmove).toBe("c2b3");
  expect(last.score).toMatch(/^cp \d+$/);
  const black = searched(e.uci("position fen 4k3/2p5/1R6/8/8/8/8/4K3 b - - 0 1", "go depth 1"));
  expect(black.bestmove).toBe("c7b6");
});

test("parseGo() reads the numbers of a go command", () => {
  const e = engine();
  expect(e.json(`parseGo(words("go wtime 1000 depth x infinite movetime 50 foo"))`))
    .toEqual({ wtime: 1000, infinite: true, movetime: 50 });
  expect(e.json(`parseGo(words("go"))`)).toEqual({});
});

test("isMateScore() tells mates from evaluations", () => {
  const e = engine();
  expect(e.read("isMateScore(MATE - 3)")).toBe(true);
  expect(e.read("isMateScore(-MATE + 8)")).toBe(true);
  expect(e.read("isMateScore(2500)")).toBe(false);
});
