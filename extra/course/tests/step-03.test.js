import { expect, test } from "bun:test";
import { engine, START } from "./course.js";

const F960 = "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9";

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

test("castling rights: one bit each, K Q k q = 1 2 4 8", () => {
  const e = engine();
  expect(e.read(`parseFen("${START}").castlingRights`)).toBe(15);
  expect(e.read(`parseFen("r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 1").castlingRights`)).toBe(9);
  expect(e.read("hasRight(9, castlingRight(BLACK, false))")).toBe(true);
  expect(e.read("hasRight(9, castlingRight(WHITE, false))")).toBe(false);
  expect(e.read("isKingside(castlingRight(BLACK, true))")).toBe(true);
});

test("each right remembers its rook's square, KQkq or by file", () => {
  const e = engine();
  const rooks = (fen) => e.json(`Array.from(parseFen("${fen}").castle.castlingRookSquare,
    (sq) => sq === NO_SQUARE ? "-" : squareName(sq))`);
  expect(rooks(START)).toEqual(["h1", "a1", "h8", "a8"]);
  expect(rooks(F960)).toEqual(["h1", "f1", "h8", "f8"]);
  expect(rooks("1r2k1r1/1p4p1/8/8/8/8/1P4P1/1R2K1R1 w GBgb - 0 1"))
    .toEqual(["g1", "b1", "g8", "b8"]);
  // K means the outermost rook on the king's right.
  expect(rooks("4k3/8/8/8/8/8/8/4K1RR w K - 0 1")).toEqual(["h1", "-", "-", "-"]);
});

test("a right with no rook or king is dropped; missing fields default", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("7k/8/8/8/8/8/8/K7 w KQ")`);
  expect(e.read("pos.castlingRights")).toBe(0);
  expect(e.read("pos.epSquare")).toBe(-1);
  expect(e.read("pos.halfmoveClock")).toBe(0);
  expect(e.read("pos.gamePly")).toBe(0);
});

test("the en passant square and the fifty-move clock are read", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("7k/8/8/3pP3/8/8/8/K7 w - d6 12 1")`);
  expect(e.read("squareName(pos.epSquare)")).toBe("d6");
  expect(e.read("pos.halfmoveClock")).toBe(12);
  expect(e.read("pos.previous")).toBe(null);
});

test("toInteger() reads whole numbers only", () => {
  const e = engine();
  expect(e.read("toInteger('12', 0)")).toBe(12);
  expect(e.read("toInteger('-3', 0)")).toBe(-3);
  expect(e.read("toInteger('1.5', 7)")).toBe(7);
  expect(e.read("toInteger('x', 5)")).toBe(5);
  expect(e.read("toInteger(undefined, 4)")).toBe(4);
});
