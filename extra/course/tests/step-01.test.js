import { expect, test } from "bun:test";
import { engine } from "./course.js";

test("a piece packs its type and colour: type | colour << 3", () => {
  const e = engine();
  expect(e.read("makePiece(KNIGHT, BLACK)")).toBe(10);
  expect(e.read("makePiece(PAWN, WHITE)")).toBe(1);
  for (const colour of ["WHITE", "BLACK"])
    for (const type of ["PAWN", "KNIGHT", "BISHOP", "ROOK", "QUEEN", "KING"]) {
      const piece = `makePiece(${type}, ${colour})`;
      expect(e.read(`typeOf(${piece}) === ${type}`)).toBe(true);
      expect(e.read(`colourOf(${piece}) === ${colour}`)).toBe(true);
    }
});

test("PIECE_CHARS names each piece, white in capitals", () => {
  const e = engine();
  const types = ["PAWN", "KNIGHT", "BISHOP", "ROOK", "QUEEN", "KING"];
  const expected = {}, entries = [];
  for (const colour of ["WHITE", "BLACK"])
    types.forEach((type, i) => {
      const name = `${colour} ${type} (${type} | ${colour} << 3)`;
      const letter = "PNBRQK"[i];
      expected[name] = colour === "WHITE" ? letter : letter.toLowerCase();
      entries.push(`[${JSON.stringify(name)}, String(PIECE_CHARS[makePiece(${type}, ${colour})])]`);
    });
  expect(e.json(`Object.fromEntries([${entries.join(", ")}])`)).toEqual(expected);
  expect(e.read("PIECE_CHARS[EMPTY]")).toBe(".");
});

test("opponent() swaps the colours", () => {
  const e = engine();
  expect(e.read("opponent(WHITE) === BLACK && opponent(BLACK) === WHITE"))
    .toBe(true);
});
