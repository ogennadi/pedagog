// The manual's Part IV: sketches of popular engine features, each as a few [from, to] edits to
// engine-book.ts. They are shown, not run or measured; they become real libraries later.

export const EXTENSIONS = [
  {
    key: "mvvlva", title: "Captures by value: MVV-LVA",
    what: `Most valuable victim, least valuable attacker: of the captures, those that take the most try first, and
of those, the ones made by the least piece. A pawn taking a queen comes before a queen taking a pawn. Only the
order changes, so every score stays the same and the cut-offs come sooner.`,
    edits: [
      [`function orderMoves(pos: Position, moves: Pv): Move[] {
  return [
    ...moves.filter((move) => isCapture(pos, move)),`,
      `function orderMoves(pos: Position, moves: Pv): Move[] {
  const gain = (move: Move): number =>
    8 * typeOf(pos.board[toSq(move)]) - typeOf(pos.board[fromSq(move)]);
  return [
    ...moves.filter((move) => isCapture(pos, move))
      .sort((a, b) => gain(b) - gain(a)),`],
    ],
  },
  {
    key: "killers", title: "Killer moves",
    what: `A quiet move that cut off the search at some ply will often cut off its sibling positions too.
Each ply remembers its last such move, the killer, and tries it right after the captures.`,
    edits: [
      ["  stopped = false;\n  rootDepth = 0;\n",
        "  stopped = false;\n  rootDepth = 0;\n  killers: Move[] = [];   // by ply: the last quiet move to cut off\n"],
      ["for (const move of orderMoves(pos, rules.generateMoves(pos))) {",
        "for (const move of orderMoves(pos, rules.generateMoves(pos), this.killers[ply])) {"],
      ["          if (raisedAlpha >= beta) break;",
        "          if (raisedAlpha >= beta) {\n            if (!isCapture(pos, move)) this.killers[ply] = move;\n            break;\n          }"],
      [`function orderMoves(pos: Position, moves: Pv): Move[] {
  return [
    ...moves.filter((move) => isCapture(pos, move)),
    ...moves.filter((move) => !isCapture(pos, move)),`,
      `function orderMoves(pos: Position, moves: Pv, killer: Move = 0): Move[] {
  const quiet = moves.filter((move) => !isCapture(pos, move));
  return [
    ...moves.filter((move) => isCapture(pos, move)),
    ...quiet.filter((move) => move === killer),
    ...quiet.filter((move) => move !== killer),`],
    ],
  },
  {
    key: "quiesce", title: "Quiescence search",
    what: `A leaf scored in the middle of an exchange is scored wrongly: the queen just taken is about to be
taken back. Quiescence search goes on from each leaf with captures only, until none is worth making. The side
to move may also &ldquo;stand pat&rdquo;, keeping the static evaluation, so it never has to capture.`,
    edits: [
      ["    if (atLeaf) return { score: rules.evaluate(pos), pv: NO_LINE };",
        "    if (atLeaf) return { score: this.quiesce(pos, alpha, beta, ply), pv: NO_LINE };"],
      ["  /* Does the player fail to notice `move`,",
        `  /* Captures only, from a leaf until the position is quiet; the side
     to move may stand pat on the static evaluation instead. */
  quiesce(pos: Position, alpha: Score, beta: Score, ply: number): Score {
    if (this.countNodeAndCheckStop()) return 0;
    const { rules } = pos;
    const standPat = rules.evaluate(pos);
    if (standPat >= beta || ply >= MAX_PLY - 1) return standPat;
    let best = standPat, raised = Math.max(alpha, standPat);
    for (const move of orderMoves(pos, rules.generateMoves(pos))) {
      if (!isCapture(pos, move)) break; // captures come first
      const next = rules.makeMove(pos, move);
      if (next === null) continue;
      const score = -this.quiesce(next, -beta, -raised, ply + 1);
      if (this.stopped) return 0;
      best = Math.max(best, score);
      raised = Math.max(raised, score);
      if (raised >= beta) break;
    }
    return best;
  }

  /* Does the player fail to notice \`move\`,`],
    ],
  },
  {
    key: "checkext", title: "Check extension",
    what: `A move that gives check is searched one ply deeper than its siblings, so a line of checks is
followed to its end (a mate, or the king escaping) instead of being cut off at the horizon.`,
    edits: [
      ["      const child = this.search(next, -beta, -raisedAlpha,\n        draft - 1, ply + 1);",
        "      const extend = inCheck(next) ? 1 : 0;\n      const child = this.search(next, -beta, -raisedAlpha,\n        draft - 1 + extend, ply + 1);"],
    ],
  },
  {
    key: "bishops", title: "An evaluation term: the bishop pair",
    what: `Two bishops cover both colours of square and are worth more together than apart, especially in the
endgame. evaluate() adds a bonus for the pair, in middlegame and endgame parts like every other term, so it
tapers with the phase.`,
    edits: [
      ["  const tapered = Math.min(phase, PHASE_MAX);",
        `  const pair = (colour: Colour): number =>
    pos.pieceCount[makePiece(BISHOP, colour)] >= 2 ? 1 : 0;
  const pairs = pair(WHITE) - pair(BLACK);
  mg += 30 * pairs;
  eg += 50 * pairs;
  const tapered = Math.min(phase, PHASE_MAX);`],
    ],
  },
];
