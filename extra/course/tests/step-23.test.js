import { expect, test } from "bun:test";
import { engine, searched } from "./course.js";

test("it finds a mate in one and calls it mate 1", () => {
  const e = engine();
  const { bestmove, last } = searched(
    e.uci("position fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", "go depth 3"));
  expect(bestmove).toBe("d1d8");
  expect(last.score).toBe("mate 1");
});

test("a sooner mate scores higher", () => {
  const e = engine();
  expect(e.read("MATE - 1 > MATE - 3")).toBe(true);
  const { last } = searched(
    e.uci("position fen 7k/8/6K1/8/8/8/8/R7 w - - 0 1", "go depth 3"));
  expect(last.score).toBe("mate 1");
});

test("a draw by the fifty-move rule scores 0, however far ahead", () => {
  const e = engine();
  const { last } = searched(e.uci("position fen 7k/8/8/8/8/8/8/KQ6 w - - 99 60", "go depth 1"));
  expect(last.score).toBe("cp 0");
});

test("being mated scores mate -1", () => {
  const e = engine();
  // Black's only move, Kb8, walks into Rh8 mate: the third ply finds it.
  const { last } = searched(
    e.uci("position fen k7/8/1K6/8/8/8/8/7R b - - 0 1", "go depth 3"));
  expect(last.score).toBe("mate -1");
});
