import { expect, test } from "bun:test";
import { engine, START, ucis } from "./course.js";

// Load `fen` and play the UCI `moves`, as globalThis.pos.
const load = (e, fen, ...moves) => e.run(`globalThis.pos = ${JSON.stringify(moves)}
  .reduce((p, s) => makeLegalMove(p, legalMoves(p).find((m) => moveToUci(m, false) === s)),
    parseFen(${JSON.stringify(fen)}))`);

test("a double step leaves an en passant square behind it", () => {
  const e = engine();
  load(e, START, "e2e4");
  expect(e.read("squareName(pos.epSquare)")).toBe("e3");
  expect(e.read("toFen(pos, false)")).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  load(e, START, "e2e4", "g8f6");
  expect(e.read("pos.epSquare")).toBe(-1);
});

test("en passant takes the pawn that passed", () => {
  const e = engine();
  load(e, "7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "e5d6");
  expect(e.read("toFen(pos, false)")).toBe("7k/8/3P4/8/8/8/8/K7 b - - 0 1");
  expect(e.read("pos.pieceCount[makePiece(PAWN, BLACK)]")).toBe(0);
  load(e, "7k/8/8/8/3Pp3/8/8/K7 b - d3 0 1", "e4d3");
  expect(e.read("toFen(pos, false)")).toBe("7k/8/8/8/8/3p4/8/K7 w - - 0 1");
});

test("en passant is only possible at once", () => {
  const e = engine();
  load(e, "7k/3p4/8/4P3/8/8/8/K7 b - - 0 1", "d7d5");
  expect(ucis(e, "legalMoves(pos)")).toContain("e5d6");
  load(e, "7k/3p4/8/4P3/8/8/8/K7 b - - 0 1", "d7d5", "a1a2", "h8h7");
  expect(ucis(e, "legalMoves(pos)")).not.toContain("e5d6");
});

test("en passant may not uncover a check along the rank", () => {
  const e = engine();
  load(e, "7k/8/8/r4pPK/8/8/8/8 w - f6 0 1");
  expect(ucis(e, "legalMoves(pos)")).not.toContain("g5f6");
  expect(ucis(e, "generateMoves(pos)")).toContain("g5f6");
});
