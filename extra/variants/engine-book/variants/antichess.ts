/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Antichess: lose all your pieces, or be stalemated, to win. Taking is
   compulsory; the king is an ordinary piece (no check, and a pawn may
   promote to one). */

/* Does `move` of pos take a piece? */
function takes(pos: Position, move: Move): boolean {
  return moveType(move) === FLAG_EP ||
    (moveType(move) !== FLAG_CASTLE && pos.board[toSq(move)] !== EMPTY);
}

/* Has `colour` no pieces left in `pos`? */
function hasNoPieces(pos: Position, colour: Colour): boolean {
  return pos.pieceCount.every((n, piece) =>
    n === 0 || piece === EMPTY || colourOf(piece) !== colour);
}

const ANTICHESS: Rules = {
  ...CHESS,
  name: "antichess",
  startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1",
  parseFen: (fen) => parseFen(fen, ANTICHESS),
  generateMoves: (pos) => {
    const moves = generateMoves(pos, () => false).flatMap((move) =>
      promoType(move) === QUEEN
        ? [move, encodeMove(fromSq(move), toSq(move), KING, 0)] : [move]);
    const captures = moves.filter((move) => takes(pos, move));
    return captures.length > 0 ? captures : moves;
  },
  makeMove: playMove,
  endScore: (pos, ply) => {
    if (hasNoPieces(pos, pos.sideToMove)) return MATE - ply;
    if (hasNoPieces(pos, opponent(pos.sideToMove))) return -MATE + ply;
    return null;
  },
  noLegalMoveScore: (_pos, ply) => MATE - ply,
  isDraw: drawnByRule,
  evaluate: (pos) => -evaluate(pos),
};
