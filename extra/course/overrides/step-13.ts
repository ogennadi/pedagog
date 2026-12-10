
/* The position after `move`, legal or not (see makeMove()). `pos`
   itself is not changed. Step 14 adds castling. */
function playMove(pos: Position, move: Move): Position {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move), type = moveType(move);
  const us = pos.sideToMove, them = opponent(us);

  // Step 1. Copy.
  const scratch = new Scratch(pos);
  let epSquare = NO_SQUARE, capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  // Step 2. Move the pieces: capture, move and promote.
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

  // Step 3. The new position.
  return {
    ...pos,
    board: scratch.board, kingSq: scratch.kingSq,
    pieceCount: scratch.pieceCount, sideToMove: them,
    epSquare, halfmoveClock, gamePly: pos.gamePly + 1, capturedPiece,
    previous: pos,
  };
}

/* The pseudo-legal moves of pos for the side to move, as a new array.
   King safety is checked by makeMove(). Step 14 adds castling. */
function generateMoves(pos: Position): Move[] {
  const board = pos.board, moves: Move[] = [];
  const us = pos.sideToMove, them = opponent(us);
  const up = PAWN_STEP[us];
  const startRank = us === WHITE ? 1 : 6;
  const promoRank = us === WHITE ? 7 : 0;
  // A pawn move, or its four promotions on the last rank.
  function pawnMove(from: Square, to: Square, type: MoveType): void {
    if (rankOf(to) === promoRank) {
      for (let promo = QUEEN; promo >= KNIGHT; promo--)
        moves.push(encodeMove(from, to, promo, 0));
    } else moves.push(encodeMove(from, to, 0, type));
  }

  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY || colourOf(piece) !== us) continue;
    const pieceType = typeOf(piece);

    // Step 1. Pawns: pushes, captures, en passant, promotions.
    if (pieceType === PAWN) {
      const push = sq + up;
      if (board[push] === EMPTY) {
        pawnMove(sq, push, 0);
        if (rankOf(sq) === startRank && board[push + up] === EMPTY)
          pawnMove(sq, push + up, 0);
      }
      for (const offset of PAWN_CAPTURE_OFFSETS[us]) {
        const to = sq + offset;
        if (!onBoard(to)) continue;
        const occupant = board[to];
        if (occupant !== EMPTY && colourOf(occupant) === them)
          pawnMove(sq, to, 0);
        else if (to === pos.epSquare) pawnMove(sq, to, FLAG_EP);
      }
      continue;
    }

    // Step 2. Pieces: a step or a slide along each ray.
    const slides = isSlider(pieceType);
    for (const offset of PIECE_OFFSETS[pieceType]) {
      for (let to = sq + offset; onBoard(to); to += offset) {
        const occupant = board[to];
        if (occupant === EMPTY) moves.push(encodeMove(sq, to, 0, 0));
        else {
          if (colourOf(occupant) === them) moves.push(encodeMove(sq, to, 0, 0));
          break;
        }
        if (!slides) break;
      }
    }
  }
  return moves;
}
