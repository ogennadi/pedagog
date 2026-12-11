import { expect, test } from "bun:test";
import { engine, KIWIPETE, START } from "./course.js";

const evaluate = (e, fen) => e.read(`evaluate(parseFen("${fen}"))`);

// The same position with the colours swapped: ranks flipped, case
// swapped and the other side to move.
const mirror = (fen) => {
  const [board, side] = fen.split(" ");
  const swapped = board.split("/").reverse().join("/")
    .replace(/[a-z]/gi, (c) => c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
  return `${swapped} ${side === "w" ? "b" : "w"} - - 0 1`;
};

test("a position and its mirror image score the same", () => {
  const e = engine();
  for (const fen of [START, KIWIPETE,
    "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"])
    expect(evaluate(e, mirror(fen)) + 0).toBe(evaluate(e, fen) + 0); // -0 is 0
});

test("in the middlegame a knight is better in the centre than on the rim", () => {
  const e = engine();
  const knightOn = (rank4) =>
    evaluate(e, `rnbqkbnr/pppppppp/8/8/${rank4}/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1`);
  expect(knightOn("4N3")).toBeGreaterThan(knightOn("N7"));
});

test("in the middlegame a castled king is safer than one in the open", () => {
  const e = engine();
  const kingOn = (rank1, rank3) => evaluate(e,
    `rnbqkbnr/pppppppp/8/8/8/${rank3}/PPPPPPPP/RNBQ${rank1} w kq - 0 1`);
  expect(kingOn("1RK1", "8")).toBeGreaterThan(kingOn("1R2", "6K1"));
});

test("Pencil's bonuses, [middlegame, endgame]", () => {
  const e = engine();
  expect(e.json(`[[KNIGHT, 4, 3], [KNIGHT, 0, 0], [BISHOP, 2, 0], [PAWN, 3, 3],
    [PAWN, 0, 5], [ROOK, 3, 6], [QUEEN, 3, 0], [KING, 6, 0], [KING, 4, 1]]
    .map(([type, file, rank]) => psqBonus(type, file, rank))`)).toEqual([
    [10, 10], [-30, -20], [-30, -20], [10, 20],
    [0, 40], [20, 20], [0, -20], [20, -40], [-20, -20],
  ]);
  expect(evaluate(e, "rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq - 1 1"))
    .toBe(-30);
});

test("black's tables are white's, mirrored and negated", () => {
  const e = engine();
  expect(e.read(`PSQ_MG[makePiece(KNIGHT, BLACK) * 64 + index64(parseSquare('e5'))]
    === -PSQ_MG[makePiece(KNIGHT, WHITE) * 64 + index64(parseSquare('e4'))]`)).toBe(true);
});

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

test("the switch: up to 2200 of pieces, pawns aside, is an endgame", () => {
  const e = engine();
  const centreMinusCorner = (others) =>
    evaluate(e, `${others}/8/8/8/4K3/8/8/8 w - - 0 1`) -
    evaluate(e, `${others}/8/8/8/8/8/8/K7 w - - 0 1`);
  expect(e.read("ENDGAME_MATERIAL")).toBe(2200);
  expect(centreMinusCorner("q3k2Q")).toBeGreaterThan(0);
  expect(centreMinusCorner("rbn1kBNR")).toBeGreaterThan(0);
  expect(centreMinusCorner("qr2kRQ1")).toBeLessThan(0);
});
