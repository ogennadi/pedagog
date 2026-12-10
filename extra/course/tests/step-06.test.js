import { expect, test } from "bun:test";
import { engine } from "./course.js";

test("a move packs from, to, promotion and type", () => {
  const e = engine();
  e.run("globalThis.move = encodeMove(parseSquare('e7'), parseSquare('f8'), KNIGHT, 0)");
  expect(e.read("squareName(fromSq(move))")).toBe("e7");
  expect(e.read("squareName(toSq(move))")).toBe("f8");
  expect(e.read("promoType(move) === KNIGHT")).toBe(true);
  expect(e.read("moveType(move)")).toBe(0);
  e.run("globalThis.move = encodeMove(parseSquare('d5'), parseSquare('e6'), 0, FLAG_EP)");
  expect(e.read("moveType(move) === FLAG_EP")).toBe(true);
  expect(e.read("promoType(move)")).toBe(0);
  expect(e.read("NO_MOVE")).toBe(0);
  expect(e.read("encodeMove(parseSquare('a1'), parseSquare('a1'), 0, 0)")).toBe(0);
});

test("moveToUci() writes from, to and a lower-case promotion", () => {
  const e = engine();
  const uci = (from, to, promo) => e.read(
    `moveToUci(encodeMove(parseSquare('${from}'), parseSquare('${to}'), ${promo}, 0), false)`);
  expect(uci("e2", "e4", 0)).toBe("e2e4");
  expect(uci("e7", "e8", "QUEEN")).toBe("e7e8q");
  expect(uci("b2", "a1", "KNIGHT")).toBe("b2a1n");
});
