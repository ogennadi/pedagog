import { expect, test } from "bun:test";
import { engine } from "./course.js";

test("attacks distinguish piece directions, slider blockers, colours and board edges", () => {
  const e = engine();
  for (const [piece, square, target, color, expected] of [
    ["PAWN", "d3", "e4", "WHITE", true],
    ["PAWN", "f3", "e4", "WHITE", true],
    ["PAWN | 8", "d5", "e4", "BLACK", true],
    ["PAWN | 8", "f5", "e4", "BLACK", true],
    ["PAWN", "d5", "e4", "WHITE", false],
    ["PAWN", "e3", "e4", "WHITE", false],
    ["KNIGHT", "c3", "e4", "WHITE", true],
    ["KING", "d3", "e4", "WHITE", true],
    ["ROOK", "e2", "e4", "WHITE", true],
    ["BISHOP", "b1", "e4", "WHITE", true],
    ["QUEEN", "b1", "e4", "WHITE", true],
    ["QUEEN", "e2", "e4", "WHITE", true],
    ["ROOK", "b1", "e4", "WHITE", false],
    ["BISHOP", "e2", "e4", "WHITE", false],
    ["ROOK | 8", "e2", "e4", "WHITE", false],
    ["PAWN", "h2", "a4", "WHITE", false],
    ["KNIGHT", "h2", "a4", "WHITE", false],
  ]) {
    e.run(`globalThis.board = new Int8Array(128); board[parseSquare('${square}')] = ${piece}`);
    expect([piece, square, target, e.read(`isSquareAttacked(board, parseSquare('${target}'), ${color})`)])
      .toEqual([piece, square, target, expected]);
  }
  e.run("globalThis.board = new Int8Array(128); board[parseSquare('e1')] = ROOK; board[parseSquare('e2')] = PAWN | 8");
  expect(e.read("isSquareAttacked(board, parseSquare('e4'), WHITE)")).toBe(false);
});

test("inCheck() asks whether the side to move's king is attacked", () => {
  const e = engine();
  expect(e.read(`inCheck(parseFen("4r2k/8/8/8/8/8/8/4K3 w - - 0 1"))`)).toBe(true);
  expect(e.read(`inCheck(parseFen("4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1"))`)).toBe(false);
  expect(e.read(`inCheck(parseFen("4r2k/8/8/8/8/8/8/4K3 b - - 0 1"))`)).toBe(false);
  expect(e.read(`inCheck(parseFen("8/8/8/8/8/8/8/4r3 w - - 0 1"))`)).toBe(false);
});
