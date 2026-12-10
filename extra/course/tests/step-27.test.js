import { expect, test } from "bun:test";
import { engine, searched, ucis } from "./course.js";

// A clock that moves on `ms` every time the engine reads it.
const ticking = (e, ms) => e.run(`performance.now = (() => { let t = 0; return () => (t += ${ms}); })()`);

test("limitsFor() turns go's numbers into depth, nodes and time limits", () => {
  const e = engine();
  expect(e.json("limitsFor({ depth: 3 }, WHITE, SKILL_MAX)"))
    .toEqual({ depth: 3, nodes: 0, softMs: e.read("NO_TIME_LIMIT"), hardMs: e.read("NO_TIME_LIMIT") });
  expect(e.json("limitsFor({ movetime: 1000 }, WHITE, SKILL_MAX)"))
    .toEqual({ depth: 100, nodes: 0, softMs: 980, hardMs: 980 });
  expect(e.read("limitsFor({ movetime: 1000 }, WHITE, 5).hardMs")).toBe(e.read("NO_TIME_LIMIT"));
  expect(e.read("limitsFor({ wtime: 60000, btime: 1000 }, BLACK, SKILL_MAX).hardMs"))
    .toBe(e.read("limitsFor({ wtime: 1000 }, WHITE, SKILL_MAX).hardMs"));
  // A search that runs to its hard limit never takes the clock below the
  // one-second reserve, and below the reserve it gains on the increment.
  for (const time of [200, 1000, 1500, 3000, 10000, 60000]) {
    const hard = e.read(`limitsFor({ wtime: ${time}, winc: 100 }, WHITE, SKILL_MAX).hardMs`);
    expect(time + 100 - hard).toBeGreaterThanOrEqual(Math.min(1000, time));
  }
});

test("go nodes stops soon after the node limit", () => {
  const e = engine();
  const { bestmove, last } = searched(e.uci("position startpos", "go nodes 3000"));
  expect(ucis(e, `legalMoves(parseFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"))`)).toContain(bestmove);
  expect(last.nodes).toBeLessThanOrEqual(3000 + 1024);
});

test("go movetime stops on time", () => {
  const e = engine();
  ticking(e, 5);
  const { bestmove, last } = searched(e.uci("position startpos", "go movetime 300"));
  expect(bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  expect(last.time).toBeLessThanOrEqual(300);
});

test("go wtime/btime spends a share of the clock", () => {
  const e = engine();
  ticking(e, 5);
  const lines = e.uci("position startpos moves e2e4", "go wtime 1000 btime 3000 winc 0 binc 0");
  const { bestmove, last } = searched(lines);
  expect(bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  expect(last.time).toBeLessThan(500);
});
