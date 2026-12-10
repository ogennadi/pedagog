import { expect, test } from "bun:test";
import { engine, KIWIPETE, START, searched, until } from "./course.js";

// Plain negamax, for checking alpha-beta's score: the same score, far
// fewer nodes.
const NEGAMAX = `globalThis.negamax = (pos, depth, ply) => {
  if (ply > 0 && isDraw(pos)) return DRAW;
  if (depth === 0) return evaluate(pos);
  const moves = legalMoves(pos);
  if (moves.length === 0) return inCheck(pos) ? -MATE + ply : DRAW;
  return Math.max(...moves.map((m) => -negamax(makeLegalMove(pos, m), depth - 1, ply + 1)));
}`;

// Skill levels (step 31) overlook some checks even at the top level,
// so from then on the score is no longer plain negamax's.
test.if(until(30))("alpha-beta scores what negamax scores", () => {
  const e = engine();
  e.run(NEGAMAX);
  for (const [fen, depth] of [
    [START, 3], [KIWIPETE, 2],
    ["r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4", 3],
    ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4],
  ]) {
    const { last } = searched(e.uci(`position fen ${fen}`, `go depth ${depth}`));
    expect([fen, last.score]).toEqual([fen, `cp ${e.read(`negamax(parseFen("${fen}"), ${depth}, 0)`)}`]);
  }
});

test("alpha-beta searches depth 4 in a tenth of negamax's 206604 nodes", () => {
  const e = engine();
  expect(searched(e.uci("position startpos", "go depth 4")).last.nodes).toBeLessThan(20000);
});
