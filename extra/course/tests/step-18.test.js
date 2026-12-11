import { expect, test } from "bun:test";
import { engine, searched, until } from "./course.js";

test("two plies deep, it sees the recapture", () => {
  const e = engine();
  const fen = "4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1"; // d5 is defended
  expect(searched(e.uci(`position fen ${fen}`, "go depth 1")).bestmove).toBe("d1d5");
  const { bestmove, last } = searched(e.uci("go depth 2"));
  expect(bestmove).not.toBe("d1d5");
  expect(last.depth).toBe(2);
  expect(last.pv).toHaveLength(2);
});

test("black searches as well as white", () => {
  const e = engine();
  const fen = "3qk3/8/8/8/3P4/4P3/8/4K3 b - - 0 1";
  expect(searched(e.uci(`position fen ${fen}`, "go depth 2")).bestmove).not.toBe("d8d4");
});

test.if(until(18))("negamax visits every node: 1 + 20 + 400 to depth 2", () => {
  const e = engine();
  expect(searched(e.uci("position startpos", "go depth 2")).last.nodes).toBe(421);
});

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
