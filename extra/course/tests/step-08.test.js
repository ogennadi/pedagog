import { expect, test } from "bun:test";
import { engine, ucis } from "./course.js";

const moves = (e, fen, from) => ucis(e, `generateMoves(parseFen("${fen}"))`)
  .filter((move) => move.startsWith(from));

test("a rook, bishop and queen in the middle of an empty board", () => {
  const e = engine();
  expect(moves(e, "k7/8/8/8/3R4/8/8/7K w - - 0 1", "d4")).toHaveLength(14);
  expect(moves(e, "k7/8/8/8/3B4/8/8/7K w - - 0 1", "d4")).toHaveLength(13);
  expect(moves(e, "k7/8/8/8/3Q4/8/8/7K w - - 0 1", "d4")).toHaveLength(27);
});

test("a slider stops at the first piece, taking it if it is the other side's", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/3p4/1P1R4/8/3N4/K7 w - - 0 1", "d4")).toEqual([
    "d4c4", "d4d3", "d4d5", "d4e4", "d4f4", "d4g4", "d4h4",
  ]);
  expect(moves(e, "7k/8/8/8/8/2p5/1B6/K7 w - - 0 1", "b2"))
    .toEqual(["b2a3", "b2c1", "b2c3"]);
});

test("isSlider() knows the bishop, rook and queen", () => {
  const e = engine();
  expect(e.json("[PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING].map(isSlider)"))
    .toEqual([false, false, true, true, true, false]);
});
