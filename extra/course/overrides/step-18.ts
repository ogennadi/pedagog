
/* Returns the Result of a search of `pos`, `limits.depth` plies deep.
   `io` supplies the clock and `onInfo(result)`, called with the
   result.
   Ensures: pv is empty when there is no legal move, else starts with
   a legal move. */
function think(pos: Position, limits: Limits, io: SearchIo): Result {
  const startTime = io.now();
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      depth: 0, score: 0, nodes: 0, elapsed: 0, pv: NO_LINE,
    };

  // Step 2. Search to the depth.
  const search = new Search();
  const { score, pv } = search.root(pos, limits.depth);
  const result = {
    depth: limits.depth, score, nodes: search.nodes,
    elapsed: Math.round(io.now() - startTime), pv,
  };
  io.onInfo(result);
  return result;
}

/* The working state of one think() call. */
class Search {
  nodes = 0;

  /* The root searched to `depth`. */
  root(pos: Position, depth: number): Line {
    return this.search(pos, depth, 0);
  }

  /* Returns the score of `pos` for the side to move, and the line of
     best play behind it, by negamax. `draft` is the depth left to
     search, in plies; `ply`, the distance from the root. A move's score
     is minus the score of the position it leads to, for the opponent.
     Requires ply < MAX_PLY. */
  search(pos: Position, draft: number, ply: number): Line {
    // Step 1. Count the node.
    this.nodes++;
    // Step 2. Except at the root, a drawn position gets the score DRAW.
    if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    // Step 3. At a leaf, the score is the static evaluation.
    const atLeaf = draft === 0 || ply >= MAX_PLY - 1;
    if (atLeaf) return { score: evaluate(pos), pv: NO_LINE };

    // Step 4. Search each legal move; keep the best score and its line.
    let bestScore = -INF, pv = NO_LINE;
    let legalMoveCount = 0;
    for (const move of generateMoves(pos)) {
      const next = makeMove(pos, move);
      if (next === null) continue;
      legalMoveCount++;
      const child = this.search(next, draft - 1, ply + 1);
      const score = -child.score;
      if (score > bestScore) {
        bestScore = score;
        pv = [move, ...child.pv];
      }
    }

    // Step 5. No legal move: checkmate, the sooner the worse, or
    // stalemate.
    if (legalMoveCount === 0)
      return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };
    return { score: bestScore, pv };
  }
}
