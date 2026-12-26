
/* Returns the pseudo-legal moves of pos for the side to move, as a new
   array: each piece's, square by square. Step 11 adds castling. */
function generateMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  for (const sq of SQUARES) {
    const piece = pos.board[sq];
    if (piece === EMPTY || colourOf(piece) !== pos.sideToMove) continue;
    const own = typeOf(piece) === PAWN
      ? pawnMoves(pos, sq) : pieceMoves(pos, sq);
    for (const move of own) moves.push(move);
  }
  return moves;
}
