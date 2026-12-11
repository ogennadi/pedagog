/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Horde: white's 36 pawns, and no king, against black's army. A side
   with no pieces left loses. White's pawns on the first rank may also
   step two squares (with no en passant after it). */

const HORDE: Rules = {
  ...CHESS,
  name: "horde",
  startFen:
    "rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1",
  parseFen: (fen) => parseFen(fen, HORDE),
  generateMoves: (pos) => {
    const board = pos.board, up = PAWN_STEP[WHITE];
    const isWhite = pos.sideToMove === WHITE;
    const doubleSteps = !isWhite ? [] : SQUARES
      .filter((sq) => rankOf(sq) === 0 && board[sq] === makePiece(PAWN, WHITE)
        && board[sq + up] === EMPTY && board[sq + 2 * up] === EMPTY)
      .map((sq) => encodeMove(sq, sq + 2 * up, 0, 0));
    return [...generateMoves(pos), ...doubleSteps];
  },
  makeMove: (pos, move) => {
    const next = makeMove(pos, move);
    return next !== null && rankOf(fromSq(move)) === 0 &&
      typeOf(pos.board[fromSq(move)]) === PAWN
      ? { ...next, epSquare: NO_SQUARE } : next;
  },
  endScore: (pos, ply) => {
    const has = (colour: Colour) => pos.pieceCount.some(
      (n, piece) => n > 0 && piece !== EMPTY && colourOf(piece) === colour);
    if (!has(pos.sideToMove)) return -MATE + ply;
    if (!has(opponent(pos.sideToMove))) return MATE - ply;
    return null;
  },
  isDraw: drawnByRule,
};
