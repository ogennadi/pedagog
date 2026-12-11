import { expect, test } from "bun:test";
import { engine, load, ucis } from "./course.js";

const CASTLES = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
const OPEN = "1r2k1r1/1p4p1/8/8/8/8/1P4P1/1R2K1R1 w GBgb - 0 1";

// A position's fields as a string, for comparing two positions.
const snapshot = (e, expr) => e.read(`((p) => JSON.stringify({
  board: [...p.board], kings: [...p.kingSq], counts: [...p.pieceCount],
  side: p.sideToMove, castling: p.castlingRights, ep: p.epSquare,
  fifty: p.halfmoveClock }))(${expr})`);

test("castling moves king and rook together", () => {
  const e = engine();
  load(e, CASTLES);
  expect(ucis(e, "legalMoves(pos)")).toEqual(expect.arrayContaining(["e1g1", "e1c1"]));
  load(e, CASTLES, "e1g1");
  expect(e.read("toFen(pos, false)")).toBe("r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1");
  load(e, CASTLES, "e1g1", "e8c8");
  expect(e.read("toFen(pos, false)")).toBe("2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2");
});

test("not through pieces, out of check or through an attacked square", () => {
  const e = engine();
  for (const fen of [
    "7k/8/8/8/8/8/8/R3KB1R w KQ - 0 1",
    "5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1",
    "4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1",
    "6rk/8/8/8/8/8/8/R3K2R w KQ - 0 1",
  ]) {
    load(e, fen);
    expect([fen, ucis(e, "legalMoves(pos)").includes("e1g1")]).toEqual([fen, false]);
  }
  load(e, "7k/8/8/8/8/8/8/RN2K2R w KQ - 0 1");
  expect(ucis(e, "legalMoves(pos)")).not.toContain("e1c1");
  load(e, "1r5k/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  expect(ucis(e, "legalMoves(pos)")).toContain("e1c1");
});

test("moveToUci() writes castling as the king's move", () => {
  const e = engine();
  load(e, CASTLES);
  expect(e.json("legalMoves(pos).filter((m) => moveType(m) === FLAG_CASTLE).map((m) => moveToUci(m, false)).sort()"))
    .toEqual(["e1c1", "e1g1"]);
});

test("castling is king-takes-rook in Chess960, the king's move otherwise", () => {
  const e = engine();
  const castles = `legalMoves(parseFen("${OPEN}")).filter((m) => moveType(m) === FLAG_CASTLE)`;
  expect(ucis(e, castles, true)).toEqual(["e1b1", "e1g1"]);
  expect(ucis(e, castles, false)).toEqual(["e1c1", "e1g1"]);
});

for (const [name, fen, move, after] of [
  ["kingside", CASTLES, "e1h1", "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1"],
  ["queenside", "r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1", "e8a8", "2kr3r/8/8/8/8/8/8/R3K2R w KQ - 1 1"],
  ["Chess960 swapped squares", "7k/8/8/8/8/8/8/5KR1 w G - 0 1", "f1g1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
  ["Chess960 king stays put", "7k/8/8/8/8/8/8/6KR w H - 0 1", "g1h1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
  ["Chess960 queenside", OPEN, "e1b1", "1r2k1r1/1p4p1/8/8/8/8/1P4P1/2KR2R1 b gb - 1 1"],
]) {
  test(`castling agrees with reading its FEN afresh: ${name}`, () => {
    const e = engine();
    e.run(`globalThis.pos = parseFen(${JSON.stringify(fen)});
      globalThis.after = makeMove(pos, legalMoves(pos)
        .find((m) => moveToUci(m, true) === "${move}"))`);
    expect(e.read("toFen(after, true)")).toBe(after);
    expect(snapshot(e, "pos")).toBe(snapshot(e, `parseFen(${JSON.stringify(fen)})`));
    expect(snapshot(e, "after")).toBe(snapshot(e, "parseFen(toFen(after, true))"));
  });
}
