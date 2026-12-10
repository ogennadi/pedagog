import { expect, test } from "bun:test";
import { engine, KIWIPETE, START } from "./course.js";

const fen = (e, text) => e.read(`toFen(parseFen(${JSON.stringify(text)}), false)`);

test("toFen() gives back the FEN parseFen() read", () => {
  const e = engine();
  for (const text of [
    START, KIWIPETE,
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 1",
    "4k3/8/8/8/8/8/8/4K2R b K - 37 1",
  ]) expect(fen(e, text)).toBe(text);
});

test("castling rights: one bit each, K Q k q = 1 2 4 8", () => {
  const e = engine();
  expect(e.read(`parseFen("${START}").castlingRights`)).toBe(15);
  expect(e.read(`parseFen("r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 1").castlingRights`)).toBe(9);
  expect(e.read("hasRight(9, castlingRight(BLACK, false))")).toBe(true);
  expect(e.read("hasRight(9, castlingRight(WHITE, false))")).toBe(false);
  expect(e.read("isKingside(castlingRight(BLACK, true))")).toBe(true);
});

test("a right with no rook or king is dropped; missing fields default", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("7k/8/8/8/8/8/8/K7 w KQ")`);
  expect(e.read("pos.castlingRights")).toBe(0);
  expect(e.read("pos.epSquare")).toBe(-1);
  expect(e.read("pos.halfmoveClock")).toBe(0);
  expect(e.read("toFen(pos, false)")).toBe("7k/8/8/8/8/8/8/K7 w - - 0 1");
});

test("the en passant square and the fifty-move clock are read", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("7k/8/8/3pP3/8/8/8/K7 w - d6 12 1")`);
  expect(e.read("squareName(pos.epSquare)")).toBe("d6");
  expect(e.read("pos.halfmoveClock")).toBe(12);
  expect(e.read("pos.previous")).toBe(null);
});

test("printBoard() adds the FEN", () => {
  const e = engine();
  e.run(`printBoard(parseFen("${KIWIPETE}"), false, (line) => console.log(line))`);
  expect(e.output[9]).toBe("fen " + KIWIPETE);
});

test("toInteger() reads whole numbers only", () => {
  const e = engine();
  expect(e.read("toInteger('12', 0)")).toBe(12);
  expect(e.read("toInteger('-3', 0)")).toBe(-3);
  expect(e.read("toInteger('1.5', 7)")).toBe(7);
  expect(e.read("toInteger('x', 5)")).toBe(5);
  expect(e.read("toInteger(undefined, 4)")).toBe(4);
});
