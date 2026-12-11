import { expect, test } from "bun:test";
import { engine, KIWIPETE, START } from "./course.js";

const F960 = "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9";
const OPEN = "1r2k1r1/1p4p1/8/8/8/8/1P4P1/1R2K1R1 w GBgb - 0 1";
const fen = (e, text, chess960 = false) =>
  e.read(`toFen(parseFen(${JSON.stringify(text)}), ${chess960})`);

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

test("toFen() writes missing fields and dropped rights as defaults", () => {
  const e = engine();
  expect(fen(e, "7k/8/8/8/8/8/8/K7 w KQ")).toBe("7k/8/8/8/8/8/8/K7 w - - 0 1");
});

test("Chess960 rights are written by rook file, unless in the corner", () => {
  const e = engine();
  expect(fen(e, F960, true))
    .toBe("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KFkf - 2 1");
  expect(fen(e, F960, false))
    .toBe("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KQkq - 2 1");
  expect(fen(e, OPEN, true)).toBe(OPEN);
});

test("printBoard() draws rank 8 first, the file letters, then the FEN", () => {
  const e = engine();
  e.run(`printBoard(parseFen("${START}"), false, (line) => console.log(line))`);
  expect(e.output).toEqual([
    "8  r n b q k b n r",
    "7  p p p p p p p p",
    "6  . . . . . . . .",
    "5  . . . . . . . .",
    "4  . . . . . . . .",
    "3  . . . . . . . .",
    "2  P P P P P P P P",
    "1  R N B Q K B N R",
    "   a b c d e f g h",
    "fen " + START,
  ]);
});

test("printBoard() shows a lone piece on its square", () => {
  const e = engine();
  e.run(`printBoard(parseFen("8/8/8/8/4N3/8/8/8 w - - 0 1"), false, (line) => console.log(line))`);
  expect(e.output[4]).toBe("4  . . . . N . . .");
  expect(e.output[9]).toBe("fen 8/8/8/8/4N3/8/8/8 w - - 0 1");
});
