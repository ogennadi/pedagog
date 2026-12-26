
/* Returns the Result of the last finished depth of a search of `pos`
   within `limits` (from limitsFor()). A depth cut short by a stop is
   thrown away. `io` supplies the clock, `now()`; a stop request,
   `shouldStop()`; and `onInfo(result)`, called after every finished
   depth. Ensures: pv is empty when there is no legal move, else starts
   with a legal move from depth 1 or more. */
function think(pos: Position, limits: Limits, io: SearchIo): Result {
  const startTime = io.now();
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      depth: 0, score: 0, nodes: 0, elapsed: 0, pv: NO_LINE,
    };

  // Step 2. How a finished depth is reported.
  const search = new Search(limits, io, startTime);
  const report = (depth: number, { score, pv }: Line): Result => {
    const result = {
      depth, score, nodes: search.nodes,
      elapsed: Math.round(io.now() - startTime), pv,
    };
    io.onInfo(result);
    return result;
  };

  // Step 3. Iterative deepening: depth 1, 2, ... until a limit.
  // Invariant: `bestDepth` is the last finished depth. Depth 1 always
  // finishes (no limit is checked before depth 2).
  let bestDepth = report(1, search.root(pos, 1));
  for (let depth = 2; depth <= limits.depth; depth++) {
    if (bestDepth.elapsed > limits.softMs) break;
    const line = search.root(pos, depth);
    if (search.stopped) break;
    bestDepth = report(depth, line);
  }
  return { ...bestDepth, nodes: search.nodes };
}

/* The working state of one think() call. */
class Search {
  readonly limits: Limits;
  readonly io: SearchIo;
  readonly startTime: Millis;
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* Makes a search with no nodes counted yet. */
  constructor(limits: Limits, io: SearchIo, startTime: Millis) {
    this.limits = limits;
    this.io = io;
    this.startTime = startTime;
  }

  /* Returns the best line from the root `pos`, searched to `depth`: one
     iteration of think(). */
  root(pos: Position, depth: number): Line {
    this.rootDepth = depth;
    return this.search(pos, -INF, INF, depth, 0);
  }

  /* Returns the score of `pos` for the side to move, and the line of
     best play behind it, by negamax with alpha-beta. `draft` is the
     depth left to search, in plies; `ply`, the distance from the root.
     The score is exact inside the window alpha..beta, a bound outside
     it. Requires -INF <= alpha < beta <= INF, ply < MAX_PLY. Ensures: a
     line, if any, starts with a legal move, and its score beats alpha.
     Once stopped, STOPPED: throw the line away. */
  search(
    pos: Position, alpha: Score, beta: Score, draft: number, ply: number,
  ): Line {
    // Step 1. Count the node; stop if a limit is reached.
    if (this.countNodeAndCheckStop()) return STOPPED;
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
      if (this.stopped) return STOPPED;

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

  /* Counts a node, then returns true if the search must stop. The
     limits are checked every 1024 nodes from depth 2 on. */
  countNodeAndCheckStop(): boolean {
    this.nodes++;
    const checkNow = this.rootDepth > 1 && this.nodes % 1024 === 0;
    if (checkNow && this.limitReached()) this.stopped = true;
    return this.stopped;
  }

  /* Returns true if the node limit or the hard time limit is reached,
     or if a stop is asked for. */
  limitReached(): boolean {
    return (this.limits.nodes > 0 && this.nodes >= this.limits.nodes) ||
      this.io.now() - this.startTime >= this.limits.hardMs ||
      this.io.shouldStop();
  }
}

/* Answers "go ...": searches the session's position within the limits
   the command gives, reports each depth, then the best move ("0000"
   when there is no legal move). */
function go(session: Session, tokens: readonly string[], io: Io): void {
  const { pos, chess960 } = session;
  const limits = limitsFor(parseGo(tokens), pos.sideToMove, SKILL_MAX);
  const result = think(pos, limits, {
    now: io.now,
    shouldStop: io.shouldStop,
    onInfo: (info) => io.out(infoLine(info, chess960)),
  });
  const best = result.pv.length > 0
    ? moveToUci(result.pv[0], chess960) : "0000";
  io.out("bestmove " + best);
}
