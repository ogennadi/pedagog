import { expect, test } from "bun:test";
import { engine, START, ucis } from "./course.js";

const load = (e, fen, ...moves) => e.run(`globalThis.pos = ${JSON.stringify(moves)}
  .reduce((p, s) => makeLegalMove(p, legalMoves(p).find((m) => moveToUci(m, false) === s)),
    parseFen(${JSON.stringify(fen)}))`);
const CASTLES = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";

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

test("moving the king or a rook, or losing a rook, loses the rights", () => {
  const e = engine();
  load(e, CASTLES, "e1e2");
  expect(e.read("toFen(pos, false)")).toContain(" b kq ");
  load(e, CASTLES, "h1h2");
  expect(e.read("toFen(pos, false)")).toContain(" b Qkq ");
  load(e, CASTLES, "a1a8");
  expect(e.read("toFen(pos, false)")).toContain(" b Kk ");
  load(e, START, "e2e4", "e7e5", "e1e2", "e8e7", "e2e1");
  expect(e.read("toFen(pos, false)")).toContain(" b - ");
});

test("moveToUci() writes castling as the king's move", () => {
  const e = engine();
  load(e, CASTLES);
  expect(e.json("legalMoves(pos).filter((m) => moveType(m) === FLAG_CASTLE).map((m) => moveToUci(m, false)).sort()"))
    .toEqual(["e1c1", "e1g1"]);
});
