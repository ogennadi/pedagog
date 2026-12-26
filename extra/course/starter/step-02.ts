

/** A square's file or rank, 0..7: file a is 0, rank 1 is 0.
    file: a column; a letter; a to h; the x coordinate; first, the
          "e" of e4; the run; soldiers in single file, one behind
          the other.
    rank: a row; a number; 1 to 8; the y coordinate; second, the
          "4" of e4; the rise; soldiers in the ranks, shoulder to
          shoulder.
    makeSquare(file, rank) takes them in that order, x then y. */
type File = number;
type Rank = number;
/** A 0x88 square, rank * 16 + file: a1 0, b1 1 .. h1 7, a2 16 ..
    h8 119; or NO_SQUARE. */
type Square = number;
const NO_SQUARE: Square = -1;
/** A square from 0 (a1) to 63 (h8), rank * 8 + file, whatever the
    board layout. */
type Index64 = number;
const FILE_NAMES = "abcdefgh";
const RANK_NAMES = "12345678";              // longest line the search will follow

// ---- The board layout.
const BOARD_SIZE = 128;
/** The 64 squares, a1, b1, ... h8: the order every board walk uses. */
const SQUARES: readonly Square[] = undefined!; // TODO

/* ---- Squares ----------------------------------------------------- */
/* Returns the file of `sq`, 0 (a) to 7 (h). */
function fileOf(sq: Square): File {
  throw new Error("TODO: fileOf");
}
/* Returns the rank of `sq`, 0 (rank 1) to 7 (rank 8). */
function rankOf(sq: Square): Rank {
  throw new Error("TODO: rankOf");
}
/* Returns the square on `file` and `rank`. */
function makeSquare(file: File, rank: Rank): Square {
  throw new Error("TODO: makeSquare");
}
/* Returns true if `sq` is on the board. Off-board 0x88 squares have bit
   3 or 7 set. */
function onBoard(sq: Square): boolean {
  throw new Error("TODO: onBoard");
}
/* Returns the same square seen from black's side: a1 <-> a8. */
function flipRank(sq: Square): Square {
  throw new Error("TODO: flipRank");
}
/* Returns the index of `sq` from 0 (a1) to 63 (h8). */
function index64(sq: Square): Index64 {
  throw new Error("TODO: index64");
}

/* Returns the algebraic name of `sq`, such as "e4". */
function squareName(sq: Square): string {
  throw new Error("TODO: squareName");
}
/* Returns the square named by `str`, such as "e4". */
function parseSquare(str: string): Square {
  throw new Error("TODO: parseSquare");
}
