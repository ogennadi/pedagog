import { expect, test } from "bun:test";
import { engine, START } from "./course.js";

// The position after `move` (UCI) from `fen`, found among
// generateMoves() and made by playMove().
const play = (e, fen, move) => e.run(`
  globalThis.pos = parseFen(${JSON.stringify(fen)});
  globalThis.after = playMove(pos, generateMoves(pos)
    .find((m) => moveToUci(m, false) === "${move}"))`);

test("playMove() moves the piece and passes the turn, leaving pos alone", () => {
  const e = engine();
  play(e, START, "g1f3");
  expect(e.read("toFen(after, false)"))
    .toBe("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1");
  expect(e.read("toFen(pos, false)")).toBe(START);
  expect(e.read("after.previous === pos")).toBe(true);
  expect(e.read("after.gamePly")).toBe(1);
});

test("a capture removes the piece taken and resets the fifty-move clock", () => {
  const e = engine();
  play(e, "7k/8/8/8/8/1p6/P7/K7 w - - 9 1", "a2b3");
  expect(e.read("toFen(after, false)")).toBe("7k/8/8/8/8/1P6/8/K7 b - - 0 1");
  expect(e.read("after.pieceCount[makePiece(PAWN, BLACK)]")).toBe(0);
  expect(e.read("after.capturedPiece === makePiece(PAWN, BLACK)")).toBe(true);
  expect(e.read("pos.pieceCount[makePiece(PAWN, BLACK)]")).toBe(1);
});

test("a promotion swaps the pawn for the new piece", () => {
  const e = engine();
  play(e, "7k/P7/8/8/8/8/8/K7 w - - 0 1", "a7a8n");
  expect(e.read("toFen(after, false)")).toBe("N6k/8/8/8/8/8/8/K7 b - - 0 1");
  expect(e.read("after.pieceCount[makePiece(PAWN, WHITE)]")).toBe(0);
  expect(e.read("after.pieceCount[makePiece(KNIGHT, WHITE)]")).toBe(1);
});

test("a king move updates its square", () => {
  const e = engine();
  play(e, "k7/8/8/8/8/8/8/7K b - - 3 1", "a8b7");
  expect(e.read("squareName(after.kingSq[BLACK])")).toBe("b7");
  expect(e.read("toFen(after, false)")).toBe("8/1k6/8/8/8/8/8/7K w - - 4 1");
});

test("the fullmove number counts plies from the FEN, two to a move", () => {
  const e = engine();
  e.run(`globalThis.after = ["g1f3", "g8f6", "f3g1"].reduce((p, s) =>
    playMove(p, generateMoves(p).find((m) => moveToUci(m, false) === s)),
    parseFen("${START}"))`);
  expect(e.read("toFen(after, false)"))
    .toBe("rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 3 2");
});
