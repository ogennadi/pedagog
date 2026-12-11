import { expect, test } from "bun:test";
import { engine, ucis } from "./course.js";

const moves = (e, fen, from = "") => ucis(e, `generateMoves(parseFen("${fen}"))`)
  .filter((move) => move.startsWith(from));

test("a pawn steps one, or two from its first rank", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/8/8/4P3/K7 w - - 0 1", "e2")).toEqual(["e2e3", "e2e4"]);
  expect(moves(e, "7k/8/8/8/8/4P3/8/K7 w - - 0 1", "e3")).toEqual(["e3e4"]);
  expect(moves(e, "k7/4p3/8/8/8/8/8/7K b - - 0 1", "e7")).toEqual(["e7e5", "e7e6"]);
});

test("a blocked pawn cannot step, nor jump", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/4p3/8/4P3/K7 w - - 0 1", "e2")).toEqual(["e2e3"]);
  expect(moves(e, "7k/8/8/8/8/4n3/4P3/K7 w - - 0 1", "e2")).toEqual([]);
});

test("a pawn takes diagonally forward, never round the edge", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/8/3p1P2/4P3/K7 w - - 0 1", "e2"))
    .toEqual(["e2d3", "e2e3", "e2e4"]);
  expect(moves(e, "7k/8/8/8/8/1p5p/P7/K7 w - - 0 1", "a2"))
    .toEqual(["a2a3", "a2a4", "a2b3"]);
});

test("a pawn reaching the last rank promotes to Q, R, B or N", () => {
  const e = engine();
  expect(moves(e, "1r5k/P7/8/8/8/8/8/K7 w - - 0 1", "a7")).toEqual([
    "a7a8b", "a7a8n", "a7a8q", "a7a8r", "a7b8b", "a7b8n", "a7b8q", "a7b8r",
  ]);
  expect(moves(e, "k7/8/8/8/8/8/p7/7K b - - 0 1", "a2"))
    .toEqual(["a2a1b", "a2a1n", "a2a1q", "a2a1r"]);
  expect(moves(e, "k7/8/8/8/8/8/6p1/K7 b - - 0 1", "g2"))
    .toEqual(["g2g1b", "g2g1n", "g2g1q", "g2g1r"]);
});

test("en passant: a pawn may take onto the FEN's en passant square", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "e5")).toEqual(["e5d6", "e5e6"]);
  expect(moves(e, "7k/8/8/3pP3/8/8/8/K7 w - - 0 1", "e5")).toEqual(["e5e6"]);
  expect(e.read(`moveType(pawnMoves(parseFen("7k/8/8/3pP3/8/8/8/K7 w - d6 0 1"),
    parseSquare("e5")).find((m) => squareName(toSq(m)) === "d6")) === FLAG_EP`)).toBe(true);
});

test("generateMoves(): every piece of the side to move, and only those", () => {
  const e = engine();
  expect(moves(e, "n6k/8/8/8/8/8/P7/N6K b - - 0 1"))
    .toEqual(["a8b6", "a8c7", "h8g7", "h8g8", "h8h7"]);
  expect(moves(e, "n6k/8/8/8/8/8/P7/N6K w - - 0 1"))
    .toEqual(["a1b3", "a1c2", "a2a3", "a2a4", "h1g1", "h1g2", "h1h2"]);
});
