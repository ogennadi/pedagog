import { expect, test } from "bun:test";
import { engine } from "./course.js";

test("0x88 squares: rank * 16 + file", () => {
  const e = engine();
  expect(e.read("makeSquare(0, 0)")).toBe(0);
  expect(e.read("makeSquare(4, 3)")).toBe(0x34);
  expect(e.read("parseSquare('h8')")).toBe(0x77);
  expect(e.read("fileOf(0x34)")).toBe(4);
  expect(e.read("rankOf(0x34)")).toBe(3);
});

test("onBoard() spots the 64 squares among 128", () => {
  const e = engine();
  expect(e.read("SQUARES.length")).toBe(64);
  expect(e.read("SQUARES.every(onBoard)")).toBe(true);
  expect(e.read("Array.from({ length: 128 }, (_, sq) => sq).filter(onBoard).length"))
    .toBe(64);
  for (const sq of [0x08, 0x0f, 0x80, -1, -16, 0x78]) expect(e.read(`onBoard(${sq})`)).toBe(false);
});

test("square names round-trip, a1 first", () => {
  const e = engine();
  const names = Array.from({ length: 64 }, (_, i) => "abcdefgh"[i % 8] + (Math.floor(i / 8) + 1));
  // Ranks 1 and 2 as "name square": a2 is 16, not 8, on the 0x88 board.
  expect(e.json("SQUARES.slice(0, 16).map((sq) => squareName(sq) + ' ' + sq)"))
    .toEqual(names.slice(0, 16).map((name, i) => `${name} ${i < 8 ? i : i + 8}`));
  expect(e.json("SQUARES.map(squareName)")).toEqual(names);
  // Each square whose name doesn't parse back to it: "sq name -> parsed".
  expect(e.json(`SQUARES.filter((sq) => parseSquare(squareName(sq)) !== sq)
    .map((sq) => sq + " " + squareName(sq) + " -> " + parseSquare(squareName(sq)))`))
    .toEqual([]);
  expect(e.read("squareName(parseSquare('e4'))")).toBe("e4");
});

test("index64() numbers squares 0..63 and flipRank() mirrors them", () => {
  const e = engine();
  expect(e.read("index64(parseSquare('a1'))")).toBe(0);
  expect(e.read("index64(parseSquare('h1'))")).toBe(7);
  expect(e.read("index64(parseSquare('a2'))")).toBe(8);
  expect(e.read("index64(parseSquare('h8'))")).toBe(63);
  expect(e.read("squareName(flipRank(parseSquare('b2')))")).toBe("b7");
  expect(e.read("NO_SQUARE")).toBe(-1);
});
