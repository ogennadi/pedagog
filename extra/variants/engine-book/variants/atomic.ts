/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Atomic: every capture explodes. The capturing piece and every piece
   but a pawn next to the square it took on leave the board, and a
   side whose king explodes loses. Kings that touch can't be checked:
   to take one, a piece would explode its own king. */

/* Are the two kings next to each other? */
function kingsTouch(kingSq: KingSquares): boolean {
  const [white, black] = kingSq;
  return white !== NO_SQUARE && black !== NO_SQUARE &&
    KING_OFFSETS.includes(black - white);
}

/* Is the side to move in check, by atomic rules? */
function atomicInCheck(pos: Position): boolean {
  return pos.kingSq[opponent(pos.sideToMove)] !== NO_SQUARE &&
    !kingsTouch(pos.kingSq) && inCheck(pos);
}

/* The position after `move` with its explosion, legal or not. */
function explode(pos: Position, move: Move): Position {
  const next = playMove(pos, move);
  const to = toSq(move);
  const tookPiece = next.capturedPiece !== EMPTY || moveType(move) === FLAG_EP;
  if (!tookPiece) return next;
  const scratch = new Scratch(next);
  const mask = pos.castle.castlingRightsMask;
  let castlingRights = next.castlingRights;
  scratch.lift(to);
  for (const offset of KING_OFFSETS) {
    const sq = to + offset;
    if (!onBoard(sq) || typeOf(scratch.board[sq]) === PAWN) continue;
    castlingRights &= mask[sq];
    if (scratch.board[sq] !== EMPTY) scratch.lift(sq);
  }
  return {
    ...next, board: scratch.board, kingSq: scratch.kingSq,
    pieceCount: scratch.pieceCount, castlingRights,
  };
}

const ATOMIC: Rules = {
  ...CHESS,
  name: "atomic",
  parseFen: (fen) => parseFen(fen, ATOMIC),
  generateMoves: (pos) => {
    const us = pos.sideToMove, them = opponent(us);
    const theirKing = pos.kingSq[them];
    // Castling may cross attacked squares next to the enemy king, so it
    // is tested here, as python-chess does: the king's square and path
    // with the king lifted, its target square with the rook moved.
    const attacked = (board: Board, sq: Square) =>
      !KING_OFFSETS.includes(sq - theirKing) &&
      isSquareAttacked(board, sq, them);
    const castleIsSafe = (move: Move) => {
      const kFrom = fromSq(move), rFrom = toSq(move);
      const right = castlingRight(us, rFrom > kFrom);
      const kTo = CASTLE_KING_TO[right], rTo = CASTLE_ROOK_TO[right];
      const lifted = pos.board.slice();
      lifted[kFrom] = EMPTY;
      if (attacked(lifted, kFrom)) return false;
      const step = kTo > kFrom ? 1 : -1;
      for (let sq = kFrom; sq !== kTo; sq += step)
        if (attacked(lifted, sq)) return false;
      const castled = lifted.slice();
      castled[rFrom] = EMPTY;
      castled[rTo] = pos.board[rFrom];
      return !attacked(castled, kTo);
    };
    return generateMoves(pos, () => false).filter((move) =>
      moveType(move) !== FLAG_CASTLE || castleIsSafe(move));
  },
  makeMove: (pos, move) => {
    const us = pos.sideToMove, them = opponent(us);
    const next = explode(pos, move);
    if (next.kingSq[us] === NO_SQUARE) return null;
    if (next.kingSq[them] === NO_SQUARE || kingsTouch(next.kingSq))
      return next;
    return isSquareAttacked(next.board, next.kingSq[us], them) ? null : next;
  },
  endScore: (pos, ply) =>
    pos.kingSq[pos.sideToMove] === NO_SQUARE ? -MATE + ply : null,
  noLegalMoveScore: (pos, ply) => atomicInCheck(pos) ? -MATE + ply : DRAW,
};
