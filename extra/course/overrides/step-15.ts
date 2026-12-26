
/* Returns the static evaluation of `pos`, in centipawns for the side to
   move: material. Step 16 adds where the pieces stand. */
function evaluate(pos: Position): Score {
  const board = pos.board;
  let material = 0; // white minus black
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    material += (colourOf(piece) === WHITE ? 1 : -1) * VALUE[typeOf(piece)];
  }
  return pos.sideToMove === WHITE ? material : -material;
}
