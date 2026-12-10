import { expect, test } from "bun:test";
import { engine, START } from "./course.js";

test("parseFen() places the start position's pieces", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("${START}")`);
  const at = (sq) => e.read(`PIECE_CHARS[pos.board[parseSquare('${sq}')]]`);
  expect(at("e1")).toBe("K");
  expect(at("d8")).toBe("q");
  expect(at("a2")).toBe("P");
  expect(at("h7")).toBe("p");
  expect(at("e4")).toBe(".");
  expect(e.read("pos.board.length")).toBe(128);
});

test("parseFen() counts pieces and finds the kings", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("${START}")`);
  expect(e.read("pos.pieceCount[makePiece(PAWN, WHITE)]")).toBe(8);
  expect(e.read("pos.pieceCount[makePiece(KNIGHT, BLACK)]")).toBe(2);
  expect(e.read("pos.pieceCount[makePiece(QUEEN, BLACK)]")).toBe(1);
  expect(e.read("squareName(pos.kingSq[WHITE])")).toBe("e1");
  expect(e.read("squareName(pos.kingSq[BLACK])")).toBe("e8");
});

test("parseFen() reads the side to move; a side may have no king", () => {
  const e = engine();
  expect(e.read(`parseFen("${START}").sideToMove === WHITE`)).toBe(true);
  e.run(`globalThis.pos = parseFen("8/8/8/3k4/8/8/8/8 b - - 0 1")`);
  expect(e.read("pos.sideToMove === BLACK")).toBe(true);
  expect(e.read("pos.kingSq[WHITE]")).toBe(-1);
  expect(e.read("squareName(pos.kingSq[BLACK])")).toBe("d5");
});

test("words() splits at runs of whitespace", () => {
  const e = engine();
  expect(e.json("words('  go   depth 3 ')")).toEqual(["go", "depth", "3"]);
});
