import { expect, test } from "bun:test";
import { engine, KIWIPETE, searched } from "./course.js";

test("go depth 4 reports depths 1, 2, 3 and 4, in turn", () => {
  const e = engine();
  const { infos, bestmove, last } = searched(e.uci(`position fen ${KIWIPETE}`, "go depth 4"));
  expect(infos.map((info) => info.depth)).toEqual([1, 2, 3, 4]);
  const nodes = infos.map((info) => info.nodes);
  expect(nodes).toEqual([...nodes].sort((a, b) => a - b));
  expect(bestmove).toBe(last.pv[0]);
  for (const info of infos) expect(info.pv.length).toBeGreaterThanOrEqual(1);
});
