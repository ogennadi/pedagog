// Run inside the engine's context (trace.js load(), after engine.ts), by trace.js: a tracer. Search's search(),
// overlooks() and root() are wrapped, so each call is written down as it happens, with the window it got, the
// Step it returned from, and what its parent did with the score (Step 5). The engine's own code runs unchanged;
// the wrappers only watch.
globalThis.TRACE = (() => {
  const NEVER = 2 ** 31 - 1;
  const SEES_ALL = Object.freeze({ ...skillFor(SKILL_MAX, 0), vision: 1024, checkVision: 1024 });
  /* ---- The tracer --------------------------------------------------- */

  const side = (pos) => ["White", "Black"][pos.sideToMove];
  const moveName = (pos, move) => pos.rules.moveToUci(move, false);
  const lineText = (pos, pv) => pv.length ? pv.map((m) => moveName(pos, m)).join(" ") : "(none)";
  function fmt(score) {
    if (score >= INF) return "+inf";
    if (score <= -INF) return "-inf";
    if (Math.abs(score) >= MATE_IN_MAX_PLY) return `${score} (${score > 0 ? "mates" : "mated"} at ply ${MATE - Math.abs(score)})`;
    return String(score);
  }

  // The nodes a plain minimax, same rules but no window, visits to `draft`.
  function minimaxNodes(pos, draft, ply) {
    const { rules } = pos;
    if (ply > 0 && (rules.endScore(pos, ply) !== null || rules.isDraw(pos))) return 1;
    if (draft === 0 || ply >= MAX_PLY - 1) return 1;
    return rules.generateMoves(pos).reduce((n, move) => {
      const next = rules.makeMove(pos, move);
      return next === null ? n : n + minimaxNodes(next, draft - 1, ply + 1);
    }, 1);
  }

  // Trace a search of `pos`: { lines: [{ indent, text }], nodes per root search, minimax nodes, and a record per
  // node (for pictures): its root search, path, side, window, the trace lines it starts and returns on, its score
  // (for the side to move) and whether that is exact, a lower or an upper bound; or that it was overlooked, or
  // skipped by a cutoff (`cut`, with `at` the line of the cutoff) }.
  function trace(pos, { depth, useThink, skill, maxLines }) {
    const lines = [];
    const records = [];
    const emit = (indent, text) => {
      if (lines.length >= maxLines) throw new Error(`over ${maxLines} lines: try a smaller depth or position`);
      lines.push({ indent, text });
    };
    const S = Search.prototype;
    const original = { search: S.search, overlooks: S.overlooks, root: S.root };
    const stack = [];
    const iterations = [];
    let pending = null;   // the move overlooks() was last asked about, and the position it leads to

    S.root = function (rootPos, rootDepth) {
      emit(0, `== Search.root(): depth ${rootDepth}, so search() with draft ${rootDepth} ==`);
      const before = this.nodes;
      const line = original.root.call(this, rootPos, rootDepth);
      iterations.push({ depth: rootDepth, nodes: this.nodes - before, minimax: minimaxNodes(rootPos, rootDepth, 0) });
      return line;
    };

    S.overlooks = function (next, move, ply) {
      const overlooked = original.overlooks.call(this, next, move, ply);
      pending = { next, move };
      const frame = stack[stack.length - 1];
      if (overlooked) {
        frame.overlooked.push(move);
        emit(stack.length, `${moveName(frame.pos, move)}: overlooked by the skill, not searched (Step 4)`);
        records.push({ iteration: iterations.length, path: [...frame.path, moveName(frame.pos, move)].join(" "),
          side: 1 - frame.pos.sideToMove, overlooked: true, at: lines.length });
      }
      return overlooked;
    };

    S.search = function (node, alpha, beta, draft, ply) {
      const parent = stack[stack.length - 1];
      const move = parent && pending && pending.next === node ? pending.move : NO_MOVE;
      pending = null;
      const path = parent ? [...parent.path, moveName(parent.pos, move)] : [];
      const here = path.join(" ") || "root";
      const from = parent ? ` (from -(${fmt(parent.beta)})..-max(${fmt(parent.alpha)}, ${fmt(parent.best)}))` : "";
      emit(stack.length, `${parent ? `${moveName(parent.pos, move)}: ` : ""}search(${here})  window ${fmt(alpha)}..${fmt(beta)}${from}`
        + `  draft ${draft}  ply ${ply}  ${side(node)} to move`);
      const frame = { pos: node, alpha, beta, path, best: -INF, pv: NO_LINE, searched: [], overlooked: [], cut: false };
      const record = { iteration: iterations.length, path: path.join(" "), side: node.sideToMove, alpha, beta, draft,
        at: lines.length };
      records.push(record);
      stack.push(frame);
      let line;
      try {
        line = original.search.call(this, node, alpha, beta, draft, ply);
      } finally {
        stack.pop();
      }
      const body = stack.length + 1;
      if (this.stopped) {
        emit(body, "stopped: returns STOPPED, which think() throws away");
        record.kind = "stopped";
      } else {
        const how = howItReturned(node, draft, ply, frame, line);
        emit(body, how.text);
        Object.assign(record, { kind: how.kind, score: line.score, end: lines.length });
        for (const m of how.skipped)
          records.push({ iteration: iterations.length, path: [...path, moveName(node, m)].join(" "),
            side: 1 - node.sideToMove, cut: true, at: lines.length });
        if (frame.searched.length && (frame.best !== line.score || lineText(node, frame.pv) !== lineText(node, line.pv)))
          emit(body, `!! the tracer expected ${fmt(frame.best)}, line ${lineText(node, frame.pv)}: it has misread the code`);
      }
      if (parent) parentTakes(parent, move, line, this.stopped);
      return line;
    };

    // Step 2, 3 or 6, or the end of the Step 4 loop, as { kind, text, skipped }: kind is "leaf", "exact", "lower"
    // (a cutoff: the true score is at least this) or "upper" (no move beat alpha: at most this); skipped, the
    // moves a cutoff left unsearched.
    function howItReturned(node, draft, ply, frame, line) {
      const { rules } = node;
      const result = `returns ${fmt(line.score)}`;
      const exact = (text) => ({ kind: "exact", text, skipped: [] });
      if (!frame.searched.length && !frame.overlooked.length) {
        if (ply > 0 && rules.endScore(node, ply) !== null) return exact(`Step 2, the game is over: ${result}`);
        if (ply > 0 && rules.isDraw(node)) return exact(`Step 2, a draw: ${result}`);
        if (draft === 0 || ply >= MAX_PLY - 1) return { kind: "leaf", text: `Step 3, a leaf: evaluate() ${result}`, skipped: [] };
        return exact(`Step 6, no legal move: noLegalMoveScore() ${result}`);
      }
      if (!frame.searched.length) return exact(`Step 6, every move overlooked: evaluate() ${result}`);
      const legal = orderMoves(node, rules.generateMoves(node)).filter((m) => rules.makeMove(node, m) !== null);
      const skipped = frame.cut ? legal.slice(legal.indexOf(frame.searched[frame.searched.length - 1]) + 1)
        .filter((m) => !frame.overlooked.includes(m)) : [];
      const low = !frame.cut && line.score <= frame.alpha;
      const bound = frame.cut
        ? `${side(node)} gets at least that: a cutoff, ${skipped.length ? `so ${skipped.map((m) => moveName(node, m)).join(" ")} not searched` : "though it was the last move anyway"}`
        : low ? `${side(node)} gets at most that: no move beat alpha ${fmt(frame.alpha)}`
          : "exact: inside the window";
      return { kind: frame.cut ? "lower" : low ? "upper" : "exact", skipped,
        text: `${frame.cut ? "Step 5, cut off" : "Step 6"}: ${result}, line ${lineText(node, line.pv)}; ${bound}` };
    }

    // Step 5 in the parent, for the child reached by `move`.
    function parentTakes(parent, move, child, stopped) {
      const name = moveName(parent.pos, move);
      parent.searched.push(move);
      if (stopped) return;
      const score = -child.score;
      const head = `${name}: score -(${fmt(child.score)}) = ${fmt(score)}`;
      if (score <= parent.best) {
        emit(stack.length, `${head}: not better than ${fmt(parent.best)}`);
        return;
      }
      parent.best = score;
      if (score <= parent.alpha) {
        emit(stack.length, `${head}: best so far, but not above alpha ${fmt(parent.alpha)}: no line`);
        return;
      }
      parent.pv = [move, ...child.pv];
      const cut = score >= parent.beta;
      parent.cut = cut;
      emit(stack.length, `${head}: best so far, above alpha ${fmt(parent.alpha)}: line ${lineText(parent.pos, parent.pv)}`
        + (cut ? `; at least beta ${fmt(parent.beta)}: CUT OFF` : ""));
    }

    try {
      if (useThink) {
        const limits = { depth, nodes: 0, softMs: NEVER, hardMs: NEVER };
        const io = {
          now: () => 0, shouldStop: () => false,
          onInfo: (r) => emit(0, `think() reports depth ${r.depth}: best move ${r.bestMove === NO_MOVE ? "none" : moveName(pos, r.bestMove)}, `
            + `score ${fmt(r.score)}, line ${lineText(pos, r.pv)}, ${r.nodes} nodes so far`),
        };
        emit(0, `think(): level ${skill.level}${skill === SEES_ALL ? " seeing every move" : `, seed ${skill.seed}`}, depth limit ${depth}`);
        const result = think(pos, limits, skill, io);
        emit(0, `think() returns: play ${result.bestMove === NO_MOVE ? "nothing" : moveName(pos, result.bestMove)} `
          + `(depth ${result.depth}, score ${fmt(result.score)}, ${result.nodes} nodes)`);
      } else {
        const unseen = overlookedRootMoves(pos, skill, legalMoves(pos));
        const search = new Search({ depth, nodes: 0, softMs: NEVER, hardMs: NEVER }, skill, { now: () => 0, shouldStop: () => false, onInfo: () => {} }, unseen, 0);
        const line = search.root(pos, depth);
        emit(0, `Result: score ${fmt(line.score)}, line ${lineText(pos, line.pv)}`);
      }
    } finally {
      Object.assign(S, original);
    }
    return { lines, iterations, records };
  }

  // The position `spec` names: a FEN, or a UCI position ("startpos moves e2e4", "fen ...").
  function positionOf(spec) {
    const uci = /^(fen|startpos)\b/.test(spec) ? spec : `fen ${spec}`;
    const pos = parsePosition(uci, CHESS, false);
    if (pos.kingSq.includes(NO_SQUARE)) throw new Error(`"${spec}" has no king for one side; is the FEN right?`);
    return pos;
  }

  // evaluate() taken apart: each piece's value and square bonus, middlegame and endgame (white minus black), the
  // phase that blends them, and the score. Built from the engine's own tables, and checked against evaluate().
  // `mirror` names the square of a piece's mirror image, the same type in the other colour on the same file and
  // mirrored rank, when there is one: the two cancel exactly.
  function evaluation(spec) {
    const pos = positionOf(spec);
    const pieces = SQUARES.filter((sq) => pos.board[sq] !== EMPTY).map((sq) => {
      const piece = pos.board[sq], type = typeOf(piece), white = colourOf(piece) === WHITE;
      const sign = white ? 1 : -1, at = piece * 64 + index64(sq);
      const mirrored = pos.board[flipRank(sq)] === makePiece(type, white ? BLACK : WHITE);
      return { name: white ? " PNBRQK"[type] : " pnbrqk"[type], square: squareName(sq), phase: PHASE_WEIGHT[type],
        mg: [sign * MG_VALUE[type], PSQ_MG[at]], eg: [sign * EG_VALUE[type], PSQ_EG[at]], white,
        mirror: mirrored ? squareName(flipRank(sq)) : null };
    }).sort((a, b) => b.white - a.white);
    const sum = (key) => pieces.reduce((s, p) => s + p[key][0] + p[key][1], 0);
    const mg = sum("mg"), eg = sum("eg"), phase = pieces.reduce((s, p) => s + p.phase, 0);
    const tapered = Math.min(phase, PHASE_MAX);
    const white = Math.trunc((mg * tapered + eg * (PHASE_MAX - tapered)) / PHASE_MAX);
    const score = pos.sideToMove === WHITE ? white : -white;
    if (score !== pos.rules.evaluate(pos)) throw new Error(`evaluation() disagrees with evaluate() on ${spec}`);
    return { fen: toFen(pos, false), pieces, mg, eg, phase, tapered, phaseMax: PHASE_MAX, white,
      whiteToMove: pos.sideToMove === WHITE, score };
  }

  // The position and depth an option set asks for, traced.
  function run({ spec, depth, useThink, level, seed, maxLines }) {
    const pos = positionOf(spec);
    const skill = level ? skillFor(level, seed) : SEES_ALL;
    const fullDepth = depth || 2;
    return { header: `Position ${spec}`, depth: fullDepth, inf: INF,
      ...trace(pos, { depth: fullDepth, useThink, skill, maxLines }) };
  }

  return { run, evaluation };
})();
