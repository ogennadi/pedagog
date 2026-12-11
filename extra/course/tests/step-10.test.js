import { expect, test } from "bun:test";
import { engine, START, ucis } from "./course.js";

const legal = (e, fen) => ucis(e, `legalMoves(parseFen("${fen}"))`);

test("the start position has twenty legal moves", () => {
  const e = engine();
  expect(legal(e, START)).toHaveLength(20);
});

test("a pinned piece may only move along the pin", () => {
  const e = engine();
  expect(legal(e, "4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1").filter((m) => m.startsWith("e2")))
    .toEqual(["e2e3", "e2e4", "e2e5", "e2e6", "e2e7", "e2e8"]);
});

test("a king may not step into check, but may take an undefended attacker", () => {
  const e = engine();
  expect(legal(e, "k7/8/8/8/8/8/1r6/K7 w - - 0 1")).toEqual(["a1b2"]);
  expect(legal(e, "k7/8/8/8/8/3n4/1r6/K7 w - - 0 1")).toEqual([]);
});

test("makeMove() returns null for a move that leaves the king in check", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1")`);
  expect(e.read("makeMove(pos, encodeMove(parseSquare('e2'), parseSquare('d2'), 0, 0))")).toBe(null);
  expect(e.read("makeMove(pos, encodeMove(parseSquare('e2'), parseSquare('e8'), 0, 0)) !== null")).toBe(true);
  expect(() => e.read("makeLegalMove(pos, encodeMove(parseSquare('e2'), parseSquare('d2'), 0, 0))")).toThrow();
});

test("en passant may not uncover a check along the rank", () => {
  const e = engine();
  const fen = "7k/8/8/r4pPK/8/8/8/8 w - f6 0 1";
  expect(legal(e, fen)).not.toContain("g5f6");
  expect(ucis(e, `generateMoves(parseFen("${fen}"))`)).toContain("g5f6");
});

test("checkmate and stalemate leave no legal move", () => {
  const e = engine();
  expect(legal(e, "6k1/5ppp/8/8/8/8/5PPP/3r2K1 w - - 0 1")).toEqual([]);
  expect(legal(e, "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toEqual([]);
});
