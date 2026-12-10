
/* The pseudo-legal moves of pos for the side to move, as a new array:
   so far, knights and kings, one step each. Step 8 adds the sliders;
   step 9, pawns; step 13, en passant; step 14, castling. */
function generateMoves(pos: Position): Move[] {
  const board = pos.board, moves: Move[] = [];
  const us = pos.sideToMove, them = opponent(us);

  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY || colourOf(piece) !== us) continue;
    const pieceType = typeOf(piece);
    if (pieceType !== KNIGHT && pieceType !== KING) continue;

    // Step 1. Pieces: one step along each offset, to an empty square or
    // a capture.
    for (const offset of PIECE_OFFSETS[pieceType]) {
      const to = sq + offset;
      if (!onBoard(to)) continue;
      const occupant = board[to];
      if (occupant === EMPTY || colourOf(occupant) === them)
        moves.push(encodeMove(sq, to, 0, 0));
    }
  }
  return moves;
}
