import { expect, test } from "bun:test";
import { engine, START } from "./course.js";

test("printBoard() draws rank 8 first, then the file letters", () => {
  const e = engine();
  e.run(`printBoard(parseFen("${START}"), false, (line) => console.log(line))`);
  expect(e.output.slice(0, 9)).toEqual([
    "8  r n b q k b n r",
    "7  p p p p p p p p",
    "6  . . . . . . . .",
    "5  . . . . . . . .",
    "4  . . . . . . . .",
    "3  . . . . . . . .",
    "2  P P P P P P P P",
    "1  R N B Q K B N R",
    "   a b c d e f g h",
  ]);
});

test("printBoard() shows a lone piece on its square", () => {
  const e = engine();
  e.run(`printBoard(parseFen("8/8/8/8/4N3/8/8/8 w - - 0 1"), false, (line) => console.log(line))`);
  expect(e.output[4]).toBe("4  . . . . N . . .");
});
