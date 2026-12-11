import { expect, test } from "bun:test";
import { engine, searched, START, ucis } from "./course.js";

const OPEN = "1r2k1r1/1p4p1/8/8/8/8/1P4P1/1R2K1R1 w GBgb - 0 1";
const fenOf = (lines) => lines.find((line) => line.startsWith("fen "));

test("uci: the engine's name, then uciok", () => {
  const e = engine();
  const lines = e.uci("uci");
  expect(lines[0]).toStartWith("id name ");
  expect(lines).toContain("id author Oge Nnadi");
  expect(lines.at(-1)).toBe("uciok");
});

test("isready: readyok; an unknown command: nothing", () => {
  const e = engine();
  expect(e.uci("isready")).toEqual(["readyok"]);
  expect(e.uci("hello there")).toEqual([]);
});

test("position sets up the board that d shows", () => {
  const e = engine();
  const fen = (...lines) => fenOf(e.uci(...lines, "d"));
  expect(fen("position startpos")).toBe("fen " + START);
  expect(fen("position startpos moves e2e4 e7e5"))
    .toBe("fen rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2");
  expect(fen("position fen 7k/8/8/8/8/8/8/K6R w - - 0 1 moves h1h7"))
    .toBe("fen 7k/7R/8/8/8/8/8/K7 b - - 1 1");
  expect(fen("position startpos moves e2e5 e2e4")) // e2e5 is skipped
    .toBe("fen rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  expect(fen("ucinewgame")).toBe("fen " + START);
});

test("d: the board, then the FEN", () => {
  const e = engine();
  const lines = e.uci("position startpos", "d");
  expect(lines).toHaveLength(10);
  expect(lines.at(-1)).toBe("fen " + START);
});

test("go: a legal move, or 0000 when there is none", () => {
  const e = engine();
  const fen = "7k/8/8/8/8/2n5/8/K6R w - - 0 1";
  const legal = ucis(e, `legalMoves(parseFen("${fen}"))`);
  e.uci(`position fen ${fen}`);
  for (let i = 0; i < 5; i++)
    expect(legal).toContain(e.uci("go depth 1").at(-1).split(" ")[1]);
  e.uci("position fen 6k1/5ppp/8/8/8/8/5PPP/3r2K1 w - - 0 1");
  expect(e.uci("go depth 1").at(-1)).toBe("bestmove 0000");
});

test("perft: the count under each move, then the total", () => {
  const e = engine();
  const lines = e.uci("position startpos", "perft 2");
  expect(lines).toHaveLength(21);
  expect(lines.at(-1)).toStartWith("perft 2 nodes 400 ");
});

test("UCI_Chess960: offered, switched on, and either castling notation is read", () => {
  const e = engine();
  expect(e.uci("uci")).toContain("option name UCI_Chess960 type check default false");
  e.uci("setoption name UCI_Chess960 value true", `position fen ${OPEN} moves e1b1`);
  expect(fenOf(e.uci("d"))).toBe("fen 1r2k1r1/1p4p1/8/8/8/8/1P4P1/2KR2R1 b gb - 1 1");
  e.uci(`position fen ${OPEN} moves e1c1`);
  expect(fenOf(e.uci("d"))).toBe("fen 1r2k1r1/1p4p1/8/8/8/8/1P4P1/2KR2R1 b gb - 1 1");
  const { bestmove } = searched(e.uci(
    "position fen 7k/8/8/8/8/8/6PP/4K2R w H - 0 1", "go depth 1"));
  expect(bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  e.uci("setoption name UCI_Chess960 value false",
    "position fen r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  expect(e.uci("perft 1").filter((l) => l.startsWith("e1"))).toContain("e1g1: 1");
});

test("castling with the king or rook already on its square", () => {
  for (const [fen, move, after] of [
    ["7k/8/8/8/8/8/8/5KR1 w G - 0 1", "f1g1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
    ["7k/8/8/8/8/8/8/6KR w H - 0 1", "g1h1", "7k/8/8/8/8/8/8/5RK1 b - - 1 1"],
  ]) {
    const e = engine();
    e.uci("setoption name UCI_Chess960 value true", `position fen ${fen} moves ${move}`);
    expect(fenOf(e.uci("d"))).toBe("fen " + after);
  }
});
