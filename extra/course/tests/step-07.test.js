import { expect, test } from "bun:test";
import { engine, ucis } from "./course.js";

const moves = (e, fen, from = "") => ucis(e, `generateMoves(parseFen("${fen}"))`)
  .filter((move) => move.startsWith(from));

test("a knight in the middle has eight moves; a king in the corner, three", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/3N4/8/8/K7 w - - 0 1")).toEqual([
    "a1a2", "a1b1", "a1b2",
    "d4b3", "d4b5", "d4c2", "d4c6", "d4e2", "d4e6", "d4f3", "d4f5",
  ]);
});

test("pieces on the edge do not wrap round the board", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/8/8/8/N6K w - - 0 1"))
    .toEqual(["a1b3", "a1c2", "h1g1", "h1g2", "h1h2"]);
  expect(moves(e, "7k/8/8/7N/8/8/8/K7 w - - 0 1", "h5"))
    .toEqual(["h5f4", "h5f6", "h5g3", "h5g7"]);
});

test("a piece may take the other side's pieces but not its own", () => {
  const e = engine();
  expect(moves(e, "7k/8/8/8/8/1p6/2N5/N6K w - - 0 1", "a1")).toEqual(["a1b3"]);
});

test("only the side to move moves", () => {
  const e = engine();
  expect(moves(e, "n6k/8/8/8/8/8/8/N6K b - - 0 1"))
    .toEqual(["a8b6", "a8c7", "h8g7", "h8g8", "h8h7"]);
});
