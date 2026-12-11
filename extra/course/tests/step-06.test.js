import { expect, test } from "bun:test";
import { engine, ucis } from "./course.js";

// The moves pieceMoves() gives the piece on `from` in `fen`.
const moves = (e, fen, from) =>
  ucis(e, `pieceMoves(parseFen("${fen}"), parseSquare("${from}"))`);

test("a knight in the middle has eight moves; a king in the corner, three", () => {
  const e = engine();
  const fen = "7k/8/8/8/3N4/8/8/K7 w - - 0 1";
  expect(moves(e, fen, "d4")).toEqual([
    "d4b3", "d4b5", "d4c2", "d4c6", "d4e2", "d4e6", "d4f3", "d4f5",
  ]);
  expect(moves(e, fen, "a1")).toEqual(["a1a2", "a1b1", "a1b2"]);
});

test("pieces on the edge do not wrap round the board", () => {
  const e = engine();
  const fen = "7k/8/8/8/8/8/8/N6K w - - 0 1";
  expect(moves(e, fen, "a1")).toEqual(["a1b3", "a1c2"]);
  expect(moves(e, fen, "h1")).toEqual(["h1g1", "h1g2", "h1h2"]);
  expect(moves(e, "7k/8/8/7N/8/8/8/K7 w - - 0 1", "h5"))
    .toEqual(["h5f4", "h5f6", "h5g3", "h5g7"]);
});

test("a piece may take the other side's pieces but not its own", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/8/1p6/2N5/N6K w - - 0 1", "a1")).toEqual(["a1b3"]);
  expect(moves(e, "n6k/2n5/1P6/8/8/8/8/N6K b - - 0 1", "a8")).toEqual(["a8b6"]);
});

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

test("the king and queen move along the bishop's and the rook's lines", () => {
  const e = engine();
  expect(e.json("[...KING_OFFSETS].sort((a, b) => a - b)"))
    .toEqual([-17, -16, -15, -1, 1, 15, 16, 17]);
  expect(e.read("PIECE_OFFSETS[QUEEN] === KING_OFFSETS")).toBe(true);
});
