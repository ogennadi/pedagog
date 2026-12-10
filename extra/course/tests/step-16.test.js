import { expect, test } from "bun:test";
import { engine, START, ucis } from "./course.js";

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
  const fen = (...lines) => e.uci(...lines, "d").find((line) => line.startsWith("fen "));
  expect(fen("position startpos")).toBe("fen " + START);
  expect(fen("position startpos moves e2e4 e7e5"))
    .toBe("fen rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2");
  expect(fen("position fen 7k/8/8/8/8/8/8/K6R w - - 0 1 moves h1h7"))
    .toBe("fen 7k/7R/8/8/8/8/8/K7 b - - 1 1");
  expect(fen("position startpos moves e2e5 e2e4")) // e2e5 is skipped
    .toBe("fen rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  expect(fen("ucinewgame")).toBe("fen " + START);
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
