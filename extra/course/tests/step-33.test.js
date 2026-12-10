import { expect, test } from "bun:test";
import { engine, searched, START } from "./course.js";

// A toy variant: chess that ends in a draw after two plies.
const TOY = `globalThis.TOY = {
  ...CHESS, name: "toy", startFen: "4k3/8/8/8/8/8/8/R3K3 w Q - 0 1",
  parseFen: (fen) => parseFen(fen, TOY),
  endScore: (pos) => pos.gamePly >= 2 ? DRAW : null,
}; addVariants([TOY])`;

test("every position carries its rules, chess by default", () => {
  const e = engine();
  expect(e.read(`parseFen("${START}").rules === CHESS`)).toBe(true);
  expect(e.read("CHESS.name")).toBe("chess");
  expect(e.read("CHESS.startFen")).toBe(START);
  expect(e.json(`Object.keys(CHESS).sort()`)).toEqual([
    "evaluate", "endScore", "generateMoves", "isDraw", "makeMove", "moveToUci",
    "name", "noLegalMoveScore", "parseFen", "startFen", "toFen",
  ].sort());
});

test("a variant's rules travel with its positions", () => {
  const e = engine();
  e.run(TOY);
  e.run(`globalThis.pos = parseFen(STANDARD_START_FEN, TOY)`);
  expect(e.read("perft(pos, 2)")).toBe(400);
  expect(e.read("perft(pos, 3)")).toBe(0);
  expect(e.read("legalMoves(makeLegalMove(makeLegalMove(pos, legalMoves(pos)[0]), legalMoves(makeLegalMove(pos, legalMoves(pos)[0]))[0])).length")).toBe(0);
});

test("UCI_Variant picks a variant added by addVariants()", () => {
  const e = engine();
  e.run(TOY);
  expect(e.uci("uci")).toContain("option name UCI_Variant type combo default chess var chess var toy");
  e.uci("setoption name UCI_Variant value toy");
  expect(e.uci("d").find((l) => l.startsWith("fen "))).toBe("fen 4k3/8/8/8/8/8/8/R3K3 w Q - 0 1");
  expect(e.uci("position startpos moves e1c1", "d").find((l) => l.startsWith("fen ")))
    .toBe("fen 4k3/8/8/8/8/8/8/2KR4 b - - 1 1");
  expect(searched(e.uci("position startpos moves a1a2 e8d8", "go depth 2")).bestmove).toBe("0000");
  e.uci("setoption name UCI_Variant value nonsense");
  expect(e.uci("ucinewgame", "d").find((l) => l.startsWith("fen ")))
    .toBe("fen 4k3/8/8/8/8/8/8/R3K3 w Q - 0 1");
});
