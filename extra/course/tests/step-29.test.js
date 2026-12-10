import { expect, test } from "bun:test";
import { engine, searched, ucis } from "./course.js";

const F960 = "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9";
const OPEN = "1r2k1r1/1p4p1/8/8/8/8/1P4P1/1R2K1R1 w GBgb - 0 1";

test("castling rights by rook file: HFhf, GBgb", () => {
  const e = engine();
  expect(e.read(`toFen(parseFen("${F960}"), true)`))
    .toBe("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KFkf - 2 1");
  expect(e.read(`toFen(parseFen("${F960}"), false)`))
    .toBe("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KQkq - 2 1");
  expect(e.read(`toFen(parseFen("${OPEN}"), true)`)).toBe(OPEN);
  expect(e.read(`parseFen("${OPEN}").castlingRights`)).toBe(15);
});

test("Chess960 perft", () => {
  const e = engine();
  expect(e.json(`[1, 2, 3].map((d) => perft(parseFen("${F960}"), d))`))
    .toEqual([21, 528, 12189]);
});

test("castling is king-takes-rook in Chess960, the king's move otherwise", () => {
  const e = engine();
  const castles = `legalMoves(parseFen("${OPEN}")).filter((m) => moveType(m) === FLAG_CASTLE)`;
  expect(ucis(e, castles, true)).toEqual(["e1b1", "e1g1"]);
  expect(ucis(e, castles, false)).toEqual(["e1c1", "e1g1"]);
});

test("castling with the king or rook already on its square", () => {
  const e = engine();
  for (const [fen, move, after] of [
    ["7k/8/8/8/8/8/8/5KR1 w G - 0 1", "f1g1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
    ["7k/8/8/8/8/8/8/6KR w H - 0 1", "g1h1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
  ]) {
    const e2 = engine();
    e2.uci("setoption name UCI_Chess960 value true", `position fen ${fen} moves ${move}`);
    expect(e2.uci("d").find((l) => l.startsWith("fen "))).toBe("fen " + after);
  }
  expect(e).toBeDefined();
});

test("UCI_Chess960: offered, switched on, and either castling notation is read", () => {
  const e = engine();
  expect(e.uci("uci")).toContain("option name UCI_Chess960 type check default false");
  e.uci("setoption name UCI_Chess960 value true",
    `position fen ${OPEN} moves e1b1`);
  expect(e.uci("d").find((l) => l.startsWith("fen ")))
    .toBe("fen 1r2k1r1/1p4p1/8/8/8/8/1P4P1/2KR2R1 b gb - 1 1");
  e.uci(`position fen ${OPEN} moves e1c1`);
  expect(e.uci("d").find((l) => l.startsWith("fen ")))
    .toBe("fen 1r2k1r1/1p4p1/8/8/8/8/1P4P1/2KR2R1 b gb - 1 1");
  const { bestmove } = searched(e.uci(
    "position fen 7k/8/8/8/8/8/6PP/4K2R w H - 0 1", "go depth 1"));
  expect(bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  e.uci("setoption name UCI_Chess960 value false", "position fen r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  expect(e.uci("perft 1").filter((l) => l.startsWith("e1"))).toContain("e1g1: 1");
});
