import { expect, test } from "bun:test";
import { engine } from "./course.js";

const evaluate = (e, fen) => e.read(`evaluate(parseFen("${fen}"))`);

test("in the endgame the king belongs in the centre", () => {
  const e = engine();
  expect(evaluate(e, "4k3/8/8/8/4K3/8/8/8 w - - 0 1"))
    .toBeGreaterThan(evaluate(e, "4k3/8/8/8/8/8/8/K7 w - - 0 1"));
});

test("in the endgame a pawn is worth more the further it has gone", () => {
  const e = engine();
  expect(evaluate(e, "4k3/8/P7/8/8/8/8/4K3 w - - 0 1"))
    .toBeGreaterThan(evaluate(e, "4k3/8/8/8/8/P7/8/4K3 w - - 0 1"));
});

test("the switch: a queen each is an endgame, plus a rook each is not", () => {
  const e = engine();
  const centreMinusCorner = (others) =>
    evaluate(e, `${others}/8/8/8/4K3/8/8/8 w - - 0 1`) -
    evaluate(e, `${others}/8/8/8/8/8/8/K7 w - - 0 1`);
  expect(centreMinusCorner("q3k2Q")).toBeGreaterThan(0);
  expect(centreMinusCorner("qr2kRQ1")).toBeLessThan(0);
  expect(e.read("PHASE_WEIGHT[QUEEN] * 2")).toBe(e.read("ENDGAME_PHASE"));
});
