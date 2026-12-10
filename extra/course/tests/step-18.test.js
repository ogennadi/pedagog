import { expect, test } from "bun:test";
import { engine, START, until } from "./course.js";

const evaluate = (e, fen) => e.read(`evaluate(parseFen("${fen}"))`);

test("the start position is level", () => {
  const e = engine();
  expect(evaluate(e, START)).toBe(0);
  expect(e.uci("position startpos", "eval")).toEqual(["eval 0 (side to move)"]);
});

test("pieces are worth 100, 300, 300, 500 and 900", () => {
  const e = engine();
  expect(e.json("VALUE")).toEqual([0, 100, 300, 300, 500, 900, 0]);
});

test("the score is for the side to move", () => {
  const e = engine();
  for (const board of ["4k3/8/8/8/8/8/8/3QK3", "r3k3/8/8/8/8/8/8/4K3", "4k3/pppppppp/8/8/8/8/8/RNB1K3"])
    expect(evaluate(e, `${board} w - - 0 1`)).toBe(-evaluate(e, `${board} b - - 0 1`));
  expect(evaluate(e, "4k3/8/8/8/8/8/8/3QK3 w - - 0 1")).toBeGreaterThan(800);
  expect(evaluate(e, "4k3/8/8/8/8/8/8/3QK3 b - - 0 1")).toBeLessThan(-800);
});

test.if(until(18))("for now, material only", () => {
  const e = engine();
  expect(evaluate(e, "4k3/8/8/8/8/8/8/3QK3 w - - 0 1")).toBe(900);
  expect(evaluate(e, "4k3/pp6/8/8/8/8/8/1N2K3 b - - 0 1")).toBe(-100);
});

test("d shows the evaluation", () => {
  const e = engine();
  expect(e.uci("position fen 4k3/8/8/8/8/8/8/3QK3 b - - 0 1", "d").at(-1))
    .toMatch(/^eval -\d+ \(side to move\)$/);
});
