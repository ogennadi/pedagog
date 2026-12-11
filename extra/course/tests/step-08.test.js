import { expect, test } from "bun:test";
import { engine, START, ucis } from "./course.js";

// The position after `move` (UCI) from `fen`, found among
// generateMoves() and made by playMove().
const play = (e, fen, move) => e.run(`
  globalThis.pos = parseFen(${JSON.stringify(fen)});
  globalThis.after = playMove(pos, generateMoves(pos)
    .find((m) => moveToUci(m, false) === "${move}"))`);

// `fen` after the UCI `moves`, each made by playMove(), as globalThis.pos.
const chain = (e, fen, ...moves) => e.run(`globalThis.pos = ${JSON.stringify(moves)}
  .reduce((p, s) => playMove(p, generateMoves(p).find((m) => moveToUci(m, false) === s)),
    parseFen(${JSON.stringify(fen)}))`);

// A position's fields as a string, for comparing two positions.
const snapshot = (e, expr) => e.read(`((p) => JSON.stringify({
  board: [...p.board], kings: [...p.kingSq], counts: [...p.pieceCount],
  side: p.sideToMove, castling: p.castlingRights, ep: p.epSquare,
  fifty: p.halfmoveClock }))(${expr})`);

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
  chain(e, START, "g1f3", "g8f6", "f3g1");
  expect(e.read("toFen(pos, false)"))
    .toBe("rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 3 2");
});

test("a double step leaves an en passant square behind it", () => {
  const e = engine();
  chain(e, START, "e2e4");
  expect(e.read("squareName(pos.epSquare)")).toBe("e3");
  expect(e.read("toFen(pos, false)"))
    .toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  chain(e, START, "e2e4", "g8f6");
  expect(e.read("pos.epSquare")).toBe(-1);
});

test("en passant takes the pawn that passed", () => {
  const e = engine();
  chain(e, "7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "e5d6");
  expect(e.read("toFen(pos, false)")).toBe("7k/8/3P4/8/8/8/8/K7 b - - 0 1");
  expect(e.read("pos.pieceCount[makePiece(PAWN, BLACK)]")).toBe(0);
  chain(e, "7k/8/8/8/3Pp3/8/8/K7 b - d3 0 1", "e4d3");
  expect(e.read("toFen(pos, false)")).toBe("7k/8/8/8/8/3p4/8/K7 w - - 0 1");
});

test("en passant is only possible at once", () => {
  const e = engine();
  chain(e, "7k/3p4/8/4P3/8/8/8/K7 b - - 0 1", "d7d5");
  expect(ucis(e, "generateMoves(pos)")).toContain("e5d6");
  chain(e, "7k/3p4/8/4P3/8/8/8/K7 b - - 0 1", "d7d5", "a1a2", "h8h7");
  expect(ucis(e, "generateMoves(pos)")).not.toContain("e5d6");
});

test("moving the king or a rook, or losing a rook, loses castling rights", () => {
  const e = engine();
  const castles = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
  chain(e, castles, "e1e2");
  expect(e.read("toFen(pos, false)")).toContain(" b kq ");
  chain(e, castles, "h1h2");
  expect(e.read("toFen(pos, false)")).toContain(" b Qkq ");
  chain(e, castles, "a1a8");
  expect(e.read("toFen(pos, false)")).toContain(" b Kk ");
  chain(e, START, "e2e4", "e7e5", "e1e2", "e8e7", "e2e1");
  expect(e.read("toFen(pos, false)")).toContain(" b - ");
});

for (const [name, fen, move] of [
  ["double step", START, "e2e4"],
  ["capture", "7k/8/8/8/8/1p6/P7/K7 w - - 0 1", "a2b3"],
  ["en passant", "7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "e5d6"],
  ["black en passant", "7k/8/8/8/3Pp3/8/8/K7 b - d3 0 1", "e4d3"],
  ["promotion", "7k/P7/8/8/8/8/8/K7 w - - 0 1", "a7a8q"],
  ["black promotion", "7k/8/8/8/8/8/p7/7K b - - 0 1", "a2a1q"],
  ["capture promotion", "1r5k/P7/8/8/8/8/8/K7 w - - 0 1", "a7b8n"],
  ["rook capture", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "a1a8"],
]) {
  test(`playMove() agrees with reading its FEN afresh: ${name}`, () => {
    const e = engine();
    play(e, fen, move);
    expect(snapshot(e, "pos")).toBe(snapshot(e, `parseFen(${JSON.stringify(fen)})`));
    expect(snapshot(e, "after")).toBe(snapshot(e, "parseFen(toFen(after, true))"));
  });
}
