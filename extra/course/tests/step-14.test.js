import { expect, test } from "bun:test";
import { engine, load, START } from "./course.js";

for (const [fen, draw, why] of [
  ["7k/8/8/8/8/8/P7/K7 w - - 100 1", true, "fifty moves"],
  ["7k/8/8/8/8/8/P7/K7 w - - 99 1", false, "49 1/2 moves"],
  ["7k/8/8/8/8/8/8/K7 w - - 0 1", true, "bare kings"],
  ["7k/8/8/8/8/8/N7/K7 w - - 0 1", true, "a knight"],
  ["7k/8/8/8/8/8/B7/K7 w - - 0 1", true, "a bishop"],
  ["7k/8/8/8/8/8/NN6/K7 w - - 0 1", false, "two knights"],
  ["6bk/8/8/8/8/8/B7/K7 w - - 0 1", false, "a bishop each"],
  ["7k/8/8/8/8/8/P7/K7 w - - 0 1", false, "a pawn"],
  ["7k/8/8/8/8/8/R7/K7 w - - 0 1", false, "a rook"],
  ["7k/8/8/8/8/8/Q7/K7 w - - 0 1", false, "a queen"],
  [START, false, "the start"],
]) {
  test(`isDraw(): ${why}`, () => {
    const e = engine();
    load(e, fen);
    expect(e.read("isDraw(pos)")).toBe(draw);
  });
}

test("a position seen once before is a draw (in the search)", () => {
  const e = engine();
  load(e, START, "g1f3", "g8f6", "f3g1", "f6g8");
  expect(e.read("isDraw(pos)")).toBe(true);
  expect(e.read("samePosition(pos, pos.previous.previous.previous.previous)")).toBe(true);
  load(e, START, "g1f3", "g8f6", "f3g1");
  expect(e.read("isDraw(pos)")).toBe(false);
  load(e, START, "g1f3", "g8f6", "f3g1", "f6g8", "e2e4");
  expect(e.read("isDraw(pos)")).toBe(false);
});

test("any piece's shuffle repeats, not only the knights'", () => {
  const e = engine();
  load(e, "4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1", "a1a2", "e8d8", "a2a1", "d8e8");
  expect(e.read("isDraw(pos)")).toBe(true);
  load(e, "4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1", "a1a2", "e8d8", "a2a1", "d8d7");
  expect(e.read("isDraw(pos)")).toBe(false);
});
