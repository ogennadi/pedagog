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
/** PAWN 1, KNIGHT 2, BISHOP 3, ROOK 4, QUEEN 5, KING 6. */
type PieceType = number;
/** A piece type plus colour << 3: white 1..6, black 9..14 (PAWN + 8
    is a black pawn); or EMPTY, 0. */
type Piece = number;
/** WHITE 0, BLACK 1. */
type Colour = typeof WHITE | typeof BLACK;


const WHITE = 0, BLACK = 1;
const EMPTY = 0, PAWN = 1, KNIGHT = 2, BISHOP = 3;
const ROOK = 4, QUEEN = 5, KING = 6;
const PIECE_CHARS = undefined!; // TODO

/* ================================================================
   S2  CHESS RULES AND POSITION
*/

/* ---- Pieces ------------------------------------------------------ */
/* The other colour. */
function opponent(colour: Colour): Colour {
  throw new Error("TODO: opponent");
}
/* The type of `piece`, PAWN to KING (EMPTY for an empty square). */
function typeOf(piece: Piece): PieceType {
  throw new Error("TODO: typeOf");
}
/* The colour of `piece`, which must not be EMPTY. */
function colourOf(piece: Piece): Colour {
  throw new Error("TODO: colourOf");
}
/* The piece of `pieceType` and `colour`, packed: type | colour << 3. */
function makePiece(pieceType: PieceType, colour: Colour): Piece {
  throw new Error("TODO: makePiece");
}
