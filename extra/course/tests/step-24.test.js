import { expect, test } from "bun:test";
import { engine, searched } from "./course.js";

test("uci offers Skill_Level and Skill_Seed", () => {
  const e = engine();
  const lines = e.uci("uci");
  expect(lines).toContain("option name Skill_Level type spin default 10 min 1 max 10");
  expect(lines).toContain("option name Skill_Seed type spin default 1 min 1 max 96");
});

test("skillFor() clamps the level and wraps the seed", () => {
  const e = engine();
  expect(e.json("skillFor(99, 500)"))
    .toEqual({ depth: 6, vision: 97, checkVision: 86, level: 10, captureVision: 97, seed: 20 });
  expect(e.json("skillFor(0, 0)"))
    .toEqual({ depth: 0, vision: 0, checkVision: 0, level: 1, captureVision: 0, seed: 96 });
});

test("level 1 moves at random, the same way for the same seed", () => {
  const e = engine();
  for (const [seed, move] of [[1, "f2f4"], [2, "d2d3"], [3, "c2c3"], [7, "d2d4"]]) {
    e.uci("setoption name Skill_Level value 1", `setoption name Skill_Seed value ${seed}`);
    expect(searched(e.uci("position startpos", "go depth 3")).bestmove).toBe(move);
    expect(searched(e.uci("position startpos", "go depth 3")).bestmove).toBe(move);
  }
});

test("level 1 still mates in one", () => {
  const e = engine();
  e.uci("setoption name Skill_Level value 1");
  expect(searched(e.uci("position fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", "go depth 3")).bestmove)
    .toBe("d1d8");
});

test("each level searches to its own depth and ignores the clock", () => {
  const e = engine();
  for (const [level, depth, best] of [[2, 2, "b1c3"], [5, 3, "g1f3"]]) {
    e.uci(`setoption name Skill_Level value ${level}`, "setoption name Skill_Seed value 1");
    const { last, bestmove } = searched(e.uci("position startpos", "go wtime 10 btime 10"));
    expect([level, last.depth, bestmove]).toEqual([level, depth, best]);
  }
});

test("level 8, seed 1, plays b2b3 at depth 5 in 80596 nodes", () => {
  const e = engine();
  e.uci("setoption name Skill_Level value 8", "setoption name Skill_Seed value 1");
  const { last, bestmove } = searched(e.uci("position startpos", "go"));
  expect([last.depth, last.nodes, bestmove]).toEqual([5, 80596, "b2b3"]);
}, 60000);
