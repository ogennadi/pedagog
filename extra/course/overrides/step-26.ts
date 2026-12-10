
/* Choose a move for `pos`: search it 1, 2, ... `limits.depth` plies
   deep. `io` supplies the clock and `onInfo(result)`, called after
   every depth. Returns the last depth's Result. Ensures: bestMove is
   NO_MOVE when there is no legal move, else a legal move. */
function think(pos: Position, limits: Limits, io: SearchIo): Result {
  const startTime = io.now();
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      bestMove: NO_MOVE, depth: 0, score: 0, nodes: 0, elapsed: 0,
      pv: NO_LINE,
    };

  // Step 2. How a finished depth is reported.
  const search = new Search();
  const report = (depth: number, { score, pv }: Line): Result => {
    const result = {
      bestMove: pv[0], depth, score, nodes: search.nodes,
      elapsed: Math.round(io.now() - startTime), pv,
    };
    io.onInfo(result);
    return result;
  };

  // Step 3. Iterative deepening: depth 1, 2, ... up to the limit.
  let best = report(1, search.root(pos, 1));
  for (let depth = 2; depth <= limits.depth; depth++)
    best = report(depth, search.root(pos, depth));
  return { ...best, nodes: search.nodes };
}
