import { expect, test } from "bun:test";
import { engine, KIWIPETE, searched } from "./course.js";

test("isCapture(): takes, en passant and promotions; not castling", () => {
  const e = engine();
  const capture = (fen, uci) => e.read(`((pos) => isCapture(pos, legalMoves(pos)
    .find((m) => moveToUci(m, false) === "${uci}")))(parseFen("${fen}"))`);
  expect(capture(KIWIPETE, "e5f7")).toBe(true);
  expect(capture(KIWIPETE, "a2a3")).toBe(false);
  expect(capture(KIWIPETE, "e1g1")).toBe(false);
  expect(capture("7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "e5d6")).toBe(true);
  expect(capture("7k/P7/8/8/8/8/8/K7 w - - 0 1", "a7a8n")).toBe(true);
});

test("orderMoves(): captures first, each group in board order", () => {
  const e = engine();
  e.run(`globalThis.pos = parseFen("${KIWIPETE}");
    globalThis.moves = generateMoves(pos); globalThis.ordered = orderMoves(pos, moves)`);
  expect(e.json("[...ordered].sort()")).toEqual(e.json("[...moves].sort()"));
  expect(e.read("ordered === moves")).toBe(false);
  const flags = e.json("ordered.map((m) => isCapture(pos, m))");
  expect(flags).toEqual([...flags].sort((a, b) => b - a));
  const index = (sq) => (sq.charCodeAt(0) - 97) + 8 * (Number(sq[1]) - 1);
  const keys = e.json("ordered.map((m) => moveToUci(m, true))").map((uci, i) =>
    [flags[i] ? 0 : 1, index(uci.slice(0, 2)), index(uci.slice(2, 4)), -"nbrq".indexOf(uci[4] ?? "")]);
  const sorted = [...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  expect(keys).toEqual(sorted);
});

test("captures first cut kiwipete's depth 3 to under 6000 nodes", () => {
  const e = engine();
  expect(searched(e.uci(`position fen ${KIWIPETE}`, "go depth 3")).last.nodes).toBeLessThan(6000);
});
