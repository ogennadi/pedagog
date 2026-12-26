/*                    P E D A G O G

   CONTENTS
   S1  Search              Constants, search, skill levels, evaluation
   S2  Chess Rules         Squares, moves, draws, attacks, perft
   S3  UCI                 Sessions, options, time, bench, I/O
*/

/* ================================================================
   S1  SEARCH
*/

/* ---- Constants --------------------------------------------------- */

"use strict";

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
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
type PieceType = number;
const EMPTY = 0;
/** A piece type plus colour << 3: white 1..6, black 9..14 (PAWN + 8
    is a black pawn); or EMPTY. */
type Piece = number;
const WHITE = 0, BLACK = 1;
type Colour = typeof WHITE | typeof BLACK;

const PIECE_CHARS = ".PNBRQK..pnbrqk";
const FILE_NAMES = "abcdefgh";
const RANK_NAMES = "12345678";              // longest line the search will follow

// ---- The board layout.
const BOARD_SIZE = 128;
/** The 64 squares, a1, b1, ... h8: the order every board walk uses. */
const SQUARES: readonly Square[] = Array.from({ length: 64 },
  (_, i) => makeSquare(i % 8, Math.floor(i / 8)));

/* ================================================================
   S2  CHESS RULES AND POSITION
*/

/* ---- Pieces ------------------------------------------------------ */
/* Returns the other colour. */
function opponent(colour: Colour): Colour {
  return colour === WHITE ? BLACK : WHITE;
}
/* Returns the type of `piece`, PAWN to KING (EMPTY for an empty square). */
function typeOf(piece: Piece): PieceType {
  return piece & 7;
}
/* Returns the colour of `piece`, which must not be EMPTY. */
function colourOf(piece: Piece): Colour {
  return (piece >> 3) as Colour;
}
/* Returns the piece of `pieceType` and `colour`, packed: type | colour << 3. */
function makePiece(pieceType: PieceType, colour: Colour): Piece {
  return pieceType | (colour << 3);
}

/* ---- Squares ----------------------------------------------------- */
/* Returns the file of `sq`, 0 (a) to 7 (h). */
function fileOf(sq: Square): File {
  return sq & 7;
}
/* Returns the rank of `sq`, 0 (rank 1) to 7 (rank 8). */
function rankOf(sq: Square): Rank {
  return sq >> 4;
}
/* Returns the square on `file` and `rank`. */
function makeSquare(file: File, rank: Rank): Square {
  return rank * 16 + file;
}
/* Returns true if `sq` is on the board. Off-board 0x88 squares have bit
   3 or 7 set. */
function onBoard(sq: Square): boolean {
  return (sq & 0x88) === 0;
}
/* Returns the same square seen from black's side: a1 <-> a8. */
function flipRank(sq: Square): Square {
  return makeSquare(fileOf(sq), 7 - rankOf(sq));
}
/* Returns the index of `sq` from 0 (a1) to 63 (h8). */
function index64(sq: Square): Index64 {
  return rankOf(sq) * 8 + fileOf(sq);
}

/* Returns the algebraic name of `sq`, such as "e4". */
function squareName(sq: Square): string {
  return FILE_NAMES[fileOf(sq)] + RANK_NAMES[rankOf(sq)];
}
/* Returns the square named by `str`, such as "e4". */
function parseSquare(str: string): Square {
  return makeSquare(FILE_NAMES.indexOf(str[0]), RANK_NAMES.indexOf(str[1]));
}
