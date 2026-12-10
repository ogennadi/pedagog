import { expect, test } from "bun:test";
import { engine, START } from "./course.js";

test("handKey(): each piece's code times its square's number, mod 97", () => {
  const e = engine();
  expect(e.read(`handKey(parseFen("${START}"))`)).toBe(35);
  expect(e.read(`handKey(parseFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"))`)).toBe(51);
  // A lone white knight (code 2) on e4 (square 29): 58.
  expect(e.read(`handKey(parseFen("8/8/8/8/4N3/8/8/8 w - - 0 1"))`)).toBe(58);
  // A black king (code 14) on h8 (64): 896 mod 97 = 23.
  expect(e.read(`handKey(parseFen("7k/8/8/8/8/8/8/8 w - - 0 1"))`)).toBe(23);
  expect(e.read(`handKey(parseFen("8/8/8/8/8/8/8/8 w - - 0 1"))`)).toBe(0);
});

test("a move changes the key by code x (to - from)", () => {
  const e = engine();
  // White pawn (1) e2 (13) to e4 (29): +16.
  expect((e.read(`handKey(parseFen("${START}"))`) + 16) % 97).toBe(51);
});

test("glance(): key times seed, mod 97", () => {
  const e = engine();
  expect(e.read("glance(75, 1)")).toBe(75);
  expect(e.read("glance(75, 2)")).toBe(53);
  expect(e.read("glance(2209, 1)")).toBe(75);
  expect(e.read("LOOK_MOD")).toBe(97);
  expect(e.read("SEED_MAX")).toBe(96);
});

test("d shows the key", () => {
  const e = engine();
  expect(e.uci("position startpos", "d").slice(-3)).toEqual([
    "fen " + START, "key 35", "eval 0 (side to move)",
  ]);
});
