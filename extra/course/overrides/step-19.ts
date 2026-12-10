
/* Static evaluation of `pos`, in centipawns for the side to move:
   material plus the middlegame bonuses. Step 20 switches to the
   endgame ones as the pieces come off. */
function evaluate(pos: Position): Score {
  const board = pos.board;
  let score = 0; // white minus black
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    score += (colourOf(piece) === WHITE ? 1 : -1) * VALUE[typeOf(piece)];
    score += PSQ_MG[piece * 64 + index64(sq)];
  }
  return pos.sideToMove === WHITE ? score : -score;
}
