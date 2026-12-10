
/* The working state of one think() call. */
class Search {
  readonly limits: Limits;
  readonly skill: Skill;
  readonly io: SearchIo;
  readonly unseen: readonly Move[]; // root moves the skill overlooks
  readonly startTime: Millis;
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* A search with no nodes counted yet. */
  constructor(
    limits: Limits, skill: Skill, io: SearchIo,
    unseen: readonly Move[], startTime: Millis,
  ) {
    this.limits = limits;
    this.skill = skill;
    this.io = io;
    this.unseen = unseen;
    this.startTime = startTime;
  }

  /* One iteration of think(): the root searched to `depth`. */
  root(pos: Position, depth: number): Line {
    this.rootDepth = depth;
    return this.search(pos, -INF, INF, depth, 0);
  }

  /* Negamax, `draft` plies deep, in the window alpha..beta (see the
     glossary): the score of `pos` for the side to move and the line
     of best play behind it. The score is exact inside the window, a
     bound outside it. The skill may overlook a move (overlooks()).
     Requires -INF <= alpha < beta <= INF and ply < MAX_PLY.
     Ensures: a line, if any, starts with a legal, noticed move, and
     its score beats alpha. Once stopped, STOPPED: throw it away. */
  search(
    pos: Position, alpha: Score, beta: Score, draft: number, ply: number,
  ): Line {
    // Step 1. Count the node; stop if a limit is reached.
    if (this.countNodeAndCheckStop()) return STOPPED;
    // Step 2. Below the root, a drawn position scores a draw.
    if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    // Step 3. A leaf scores its static evaluation.
    const atLeaf = draft === 0 || ply >= MAX_PLY - 1;
    if (atLeaf) return { score: evaluate(pos), pv: NO_LINE };

    // Step 4. Search each legal, noticed move, captures first.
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
      if (this.overlooks(next, move, ply)) continue;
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
    // stalemate. None noticed: evaluate.
    if (legalMoveCount === 0)
      return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };
    const overlookedAll = bestScore === -INF;
    if (overlookedAll)
      return { score: evaluate(pos), pv: NO_LINE };
    return { score: bestScore, pv };
  }

  /* Does the player fail to notice `move`, made at `ply` and leading
     to `next`? At the root the overlooked moves were chosen in
     advance; deeper, seesMove() decides. */
  overlooks(next: Position, move: Move, ply: number): boolean {
    return ply === 0
      ? this.unseen.includes(move)
      : !seesMove(next, this.skill, move);
  }

  /* Count a node and say whether to stop. The limits are checked
     every 1024 nodes from depth 2 on. */
  countNodeAndCheckStop(): boolean {
    this.nodes++;
    const checkNow = this.rootDepth > 1 && this.nodes % 1024 === 0;
    if (checkNow && this.limitReached()) this.stopped = true;
    return this.stopped;
  }

  /* Has the node limit or the hard time limit been reached, or a stop
     been asked for? */
  limitReached(): boolean {
    return (this.limits.nodes > 0 && this.nodes >= this.limits.nodes) ||
      this.io.now() - this.startTime >= this.limits.hardMs ||
      this.io.shouldStop();
  }
}

/* Does the legal `move` checkmate at once? */
function givesMate(pos: Position, move: Move): boolean {
  const after = makeLegalMove(pos, move);
  return legalMoves(after).length === 0 && inCheck(after);
}

/* Answer "uci": the engine's name and author, then its options:
     Hash          accepted, no effect: there is no transposition table
     Threads       accepted for OpenBench; always single-threaded
     UCI_Chess960  castling is written king-takes-rook
     Skill_Level   1 = random mover, SKILL_MAX = strongest
     Skill_Seed    which deterministic opponent, 1..SEED_MAX */
function identify(io: Io): void {
  io.out("id name Pedagog Pencil");
  io.out("id author Oge Nnadi");
  io.out("option name Hash type spin default 16 min 1 max 1024");
  io.out("option name Threads type spin default 1 min 1 max 1");
  io.out("option name UCI_Chess960 type check default false");
  io.out("option name Skill_Level type spin" +
    ` default ${SKILL_MAX} min 1 max ${SKILL_MAX}`);
  io.out("option name Skill_Seed type spin" +
    ` default ${DEFAULT_SEED} min 1 max ${SEED_MAX}`);
  io.out("uciok");
}

/* The session after "setoption name <name> value <value>". Hash,
   Threads and unknown options leave it as it is. */
function setOption(session: Session, tokens: readonly string[]): Session {
  const nameAt = tokens.indexOf("name"), valueAt = tokens.indexOf("value");
  const name = tokens
    .slice(nameAt + 1, valueAt > 0 ? valueAt : tokens.length)
    .join(" ")
    .toLowerCase();
  const value = valueAt > 0 ? tokens.slice(valueAt + 1).join(" ") : "";
  const { skill } = session;
  if (name === "uci_chess960")
    return { ...session, chess960: value.toLowerCase() === "true" };
  if (name === "skill_level") {
    const level = toInteger(value, SKILL_MAX);
    return { ...session, skill: skillFor(level, skill.seed) };
  }
  if (name === "skill_seed") {
    const seed = toInteger(value, DEFAULT_SEED);
    return { ...session, skill: skillFor(skill.level, seed) };
  }
  return session;
}

/* Answer "go ...": search the session's position within the limits
   the command gives, report each depth, then the best move ("0000"
   when there is no legal move). */
function go(session: Session, tokens: readonly string[], io: Io): void {
  const { pos, skill, chess960 } = session;
  const limits = limitsFor(parseGo(tokens), pos.sideToMove, skill.level);
  const result = think(pos, limits, skill, {
    now: io.now,
    shouldStop: io.shouldStop,
    onInfo: (info) => io.out(infoLine(info, chess960)),
  });
  const best = result.bestMove !== NO_MOVE
    ? moveToUci(result.bestMove, chess960) : "0000";
  io.out("bestmove " + best);
}
