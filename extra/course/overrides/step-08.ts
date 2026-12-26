
/* Returns the position after `move`, legal or not, with no test of king
   safety (makeMove() adds it in step 10). `pos` itself is not changed.
   Step 11 adds castling. */
function playMove(pos: Position, move: Move): Position {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move), type = moveType(move);
  const us = pos.sideToMove, them = opponent(us);

  // Step 1. Copy.
  const scratch = new Scratch(pos);
  let epSquare = NO_SQUARE, capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  // Step 2. Move the pieces: capture, move, and promote.
  if (scratch.board[to] !== EMPTY) {
    capturedPiece = scratch.lift(to);
    halfmoveClock = 0;
  }
  const piece = scratch.lift(from);
  scratch.put(to, promotion !== 0 ? makePiece(promotion, us) : piece);
  if (typeOf(piece) === PAWN) {
    halfmoveClock = 0;
    if (type === FLAG_EP) scratch.lift(to - PAWN_STEP[us]);
    else if (Math.abs(rankOf(to) - rankOf(from)) === 2) {
      epSquare = from + PAWN_STEP[us];
    }
  }

  // Step 3. Castling rights, then the new position.
  const mask = pos.castle.castlingRightsMask;
  const castlingRights = pos.castlingRights & mask[from] & mask[to];
  return {
    ...pos,
    board: scratch.board, kingSq: scratch.kingSq,
    pieceCount: scratch.pieceCount, sideToMove: them, castlingRights,
    epSquare, halfmoveClock, gamePly: pos.gamePly + 1, capturedPiece,
    previous: pos,
  };
}
