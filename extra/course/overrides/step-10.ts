
/* The position after `move`, legal or not, with no test of king
   safety (makeMove() adds it in step 12). `pos` itself is not
   changed. Step 13 adds en passant; step 14, castling. */
function playMove(pos: Position, move: Move): Position {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move);
  const us = pos.sideToMove, them = opponent(us);

  // Step 1. Copy.
  const scratch = new Scratch(pos);
  let capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  // Step 2. Move the pieces: capture, move and promote.
  if (scratch.board[to] !== EMPTY) {
    capturedPiece = scratch.lift(to);
    halfmoveClock = 0;
  }
  const piece = scratch.lift(from);
  scratch.put(to, promotion !== 0 ? makePiece(promotion, us) : piece);
  if (typeOf(piece) === PAWN) halfmoveClock = 0;

  // Step 3. The new position.
  return {
    ...pos,
    board: scratch.board, kingSq: scratch.kingSq,
    pieceCount: scratch.pieceCount, sideToMove: them,
    epSquare: NO_SQUARE, halfmoveClock, gamePly: pos.gamePly + 1,
    capturedPiece, previous: pos,
  };
}
