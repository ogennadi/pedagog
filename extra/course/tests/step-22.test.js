import { expect, test } from "bun:test";
import { engine, searched, until } from "./course.js";

test("two plies deep, it sees the recapture", () => {
  const e = engine();
  const fen = "4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1"; // d5 is defended
  expect(searched(e.uci(`position fen ${fen}`, "go depth 1")).bestmove).toBe("d1d5");
  const { bestmove, last } = searched(e.uci("go depth 2"));
  expect(bestmove).not.toBe("d1d5");
  expect(last.depth).toBe(2);
  expect(last.pv).toHaveLength(2);
});

test("black searches as well as white", () => {
  const e = engine();
  const fen = "3qk3/8/8/8/3P4/4P3/8/4K3 b - - 0 1";
  expect(searched(e.uci(`position fen ${fen}`, "go depth 2")).bestmove).not.toBe("d8d4");
});

test.if(until(23))("negamax visits every node: 1 + 20 + 400 to depth 2", () => {
  const e = engine();
  expect(searched(e.uci("position startpos", "go depth 2")).last.nodes).toBe(421);
});
