
/* Returns the UCI text of `move`, such as "e2e4" or "e7e8q". (Step 11
   writes castling.) */
function moveToUci(move: Move, chess960: boolean): string {
  const promo = promoType(move);
  const promotion = promo !== 0 ? PIECE_CHARS[makePiece(promo, BLACK)] : "";
  return squareName(fromSq(move)) + squareName(toSq(move)) + promotion;
}
