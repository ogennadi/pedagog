import { expect, test } from "bun:test";
import { engine, KIWIPETE, START } from "./course.js";

const F960 = "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9";

// The standard perft positions, from chessprogramming.org.
for (const [fen, depth, count] of [
  [START, 4, 197281],
  [KIWIPETE, 3, 97862],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9467],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379],
  ["r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", 3, 89890],
]) {
  test(`perft ${depth}: ${fen}`, () => {
    const e = engine();
    e.run(`globalThis.pos = parseFen("${fen}")`);
    const before = e.read("toFen(pos, false)");
    expect(e.read(`perft(pos, ${depth})`)).toBe(count);
    expect(e.read("toFen(pos, false)")).toBe(before);
  }, 30000);
}

test("perftDivide() counts under each move, then the total", () => {
  const e = engine();
  e.run(`perftDivide(parseFen("${START}"), 2, false,
    { out: (line) => console.log(line), now: () => 0, shouldStop: () => false })`);
  expect(e.output).toHaveLength(21);
  expect(e.output).toContain("e2e4: 20");
  expect(e.output.at(-1)).toStartWith("perft 2 nodes 400 ");
});

test("Chess960 perft", () => {
  const e = engine();
  expect(e.json(`[1, 2, 3].map((d) => perft(parseFen("${F960}"), d))`))
    .toEqual([21, 528, 12189]);
});
