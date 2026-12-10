
/* Choose a move for `pos`: for now, the one that leaves the best
   evaluation for us, one move ahead (`limits` waits for step 22). `io`
   supplies the clock and `onInfo(result)`, called with the result.
   Ensures: bestMove is NO_MOVE when there is no legal move, else a
   legal move. */
function think(pos: Position, limits: Limits, io: SearchIo): Result {
  const startTime = io.now();
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      bestMove: NO_MOVE, depth: 0, score: 0, nodes: 0, elapsed: 0,
      pv: NO_LINE,
    };

  // Step 2. A move scores minus the evaluation after it, which is the
  // opponent's. Keep the best; the first of equals.
  let bestScore = -INF, bestMove = NO_MOVE;
  for (const move of rootMoves) {
    const score = -evaluate(makeLegalMove(pos, move));
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  const result = {
    bestMove, depth: 1, score: bestScore, nodes: rootMoves.length,
    elapsed: Math.round(io.now() - startTime), pv: [bestMove],
  };
  io.onInfo(result);
  return result;
}

/* Answer "go ...": search the session's position to the depth the
   command gives (3 if none; step 27 brings the clock), report, then
   the best move ("0000" when there is no legal move). */
function go(session: Session, tokens: readonly string[], io: Io): void {
  const { pos, chess960 } = session;
  const { depth, nodes } = parseGo(tokens);
  const limits: Limits = {
    depth: depth || 3, nodes: nodes ?? 0,
    softMs: NO_TIME_LIMIT, hardMs: NO_TIME_LIMIT,
  };
  const result = think(pos, limits, {
    now: io.now,
    shouldStop: io.shouldStop,
    onInfo: (info) => io.out(infoLine(info, chess960)),
  });
  const best = result.bestMove !== NO_MOVE
    ? moveToUci(result.bestMove, chess960) : "0000";
  io.out("bestmove " + best);
}

/* The UCI "info" line for one finished depth of think(). */
function infoLine(result: Result, chess960: boolean): string {
  const { depth, score, nodes, elapsed, pv } = result;
  const nps = elapsed > 0 ? Math.floor(nodes * 1000 / elapsed) : 0;
  const scoreText = isMateScore(score)
    ? "mate " + (score > 0 ? (MATE - score + 1) >> 1 : -((MATE + score) >> 1))
    : "cp " + score;
  const line = pv.map((move) => " " + moveToUci(move, chess960)).join("");
  return `info depth ${depth} multipv 1 score ${scoreText} nodes ${nodes} ` +
    `nps ${nps} time ${elapsed} pv${line}`;
}
