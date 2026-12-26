
/* The working state of one think() call. */
class Search {
  nodes = 0;

  /* The root searched to `depth`. */
  root(pos: Position, depth: number): Line {
    return this.search(pos, -INF, INF, depth, 0);
  }

  /* Find the score of `pos` for the side to move, and the line of
     best play behind it, by negamax with alpha-beta. `draft` is the
     depth left to search, in plies; `ply`, the distance from the
     root. The score is exact inside the window alpha..beta, a bound
     outside it. Requires -INF <= alpha < beta <= INF, ply < MAX_PLY.
     Ensures: a line, if any, starts with a legal move, and its score
     beats alpha. */
  search(
    pos: Position, alpha: Score, beta: Score, draft: number, ply: number,
  ): Line {
    // Step 1. Count the node.
    this.nodes++;
    // Step 2. Except at the root, a drawn position gets the score DRAW.
    if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    // Step 3. At a leaf, the score is the static evaluation.
    const atLeaf = draft === 0 || ply >= MAX_PLY - 1;
    if (atLeaf) return { score: evaluate(pos), pv: NO_LINE };

    // Step 4. Search each legal move, captures first.
    // Invariant: bestScore is the best score so far (-INF before any)
    // and is below beta; pv is its line if it beats alpha, else none.
    // So the window left for the next move is max(alpha, bestScore)
    // to beta.
    let bestScore = -INF, pv = NO_LINE;
    let legalMoveCount = 0;
    for (const move of orderMoves(pos, generateMoves(pos))) {
      const next = makeMove(pos, move);
      if (next === null) continue;
      legalMoveCount++;
      const child = this.search(next, -beta, -Math.max(alpha, bestScore),
        draft - 1, ply + 1);

      // Step 5. Keep the best score, and its line if it beats alpha;
      // cut off at beta.
      const score = -child.score;
      if (score > bestScore) {
        bestScore = score;
        if (score > alpha) {
          pv = [move, ...child.pv];
          if (score >= beta) break;
        }
      }
    }

    // Step 6. No legal move: checkmate, the sooner the worse, or
    // stalemate.
    if (legalMoveCount === 0)
      return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };
    return { score: bestScore, pv };
  }
}
