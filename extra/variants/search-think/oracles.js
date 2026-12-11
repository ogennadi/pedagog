// The black-box tests of think() and Search, as one script run inside an engine's context (engine.ts, then King
// of the Hill, then this), so they can call the engine's functions. blackbox.js loads it into the real engine,
// to build the test positions and their expected answers, and into each mutant, to test it. Nothing here
// depends on think() or Search except the calls under test.

const BB = (() => {
  const NEVER = 2 ** 31 - 1;
  const untimed = (depth = MAX_PLY, nodes = 0) => ({ depth, nodes, softMs: NEVER, hardMs: NEVER });
  const quiet = () => ({ now: () => 0, shouldStop: () => false, onInfo: () => {} });
  // Level 10 that notices every move, checks included: search() with nothing overlooked.
  const SEES_ALL = Object.freeze({ ...skillFor(SKILL_MAX, 0), vision: 1024, checkVision: 1024 });
  const RULES = { chess: CHESS, kingofthehill: KING_OF_THE_HILL, duck: DUCK };
  const position = (e) => parsePosition(e.spec, RULES[e.variant], false);
  const uci = (pos, move) => pos.rules.moveToUci(move, false);

  /* The reference: negamax as the textbook has it, with no window, no move order and no limits, but the same
     rules: game over below the root, a leaf's evaluation, illegal moves skipped, the score of having no legal
     move. `sees(next, move, ply)`, if given, says whether a move is noticed; with none noticed, evaluate. */
  function minimax(pos, draft, ply, sees = null) {
    const { rules } = pos;
    if (ply > 0) {
      const end = rules.endScore(pos, ply);
      if (end !== null) return end;
      if (rules.isDraw(pos)) return DRAW;
    }
    if (draft === 0 || ply >= MAX_PLY - 1) return rules.evaluate(pos);
    let best = -INF, legal = 0;
    for (const move of rules.generateMoves(pos)) {
      const next = rules.makeMove(pos, move);
      if (next === null) continue;
      legal++;
      if (sees && !sees(next, move, ply)) continue;
      best = Math.max(best, -minimax(next, draft - 1, ply + 1, sees));
    }
    if (legal === 0) return rules.noLegalMoveScore(pos, ply);
    return best === -INF ? rules.evaluate(pos) : best;
  }

  // What a skill notices: the root moves chosen in advance, deeper ones by seesMove().
  function seer(pos, skill) {
    const unseen = overlookedRootMoves(pos, skill, legalMoves(pos));
    return { unseen, sees: (next, move, ply) => ply === 0 ? !unseen.includes(move) : seesMove(next, skill, move) };
  }

  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* The test positions: a dozen chosen for a rule or a limit, then random games (the fuzzing), each played
     a random number of random legal moves from the start or a bench position. Kept as UCI "position"
     arguments, so the history a repetition needs comes with them. */
  const CHOSEN = [
    ["start", "chess", "startpos"],
    ["kiwipete", "chess", "fen " + BENCH_FENS[1]],
    ["back-rank mate in 1", "chess", "fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"],
    ["checkmated", "chess", "fen 7k/6Q1/6K1/8/8/8/8/8 b - - 0 1"],
    ["stalemated", "chess", "fen 7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"],
    ["mate or stalemate", "chess", "fen 7k/8/6K1/5Q2/8/8/8/8 w - - 0 1"],
    ["repetition saves Black", "chess", "fen 4k3/8/8/8/8/8/8/Q3K2N w - - 0 1 moves h1g3 e8d8 g3h1"],
    ["root is a repetition", "chess", "fen 4k3/8/8/8/8/8/8/Q3K2N w - - 0 1 moves h1g3 e8d8 g3h1 d8e8"],
    ["fifty-move draw next", "chess", "fen 4k3/8/8/8/8/8/8/Q3K3 b - - 99 80"],
    ["capture to bare kings", "chess", "fen 8/8/8/4k3/8/8/3p4/4K3 w - - 0 1"],
    ["hill in one (KotH)", "kingofthehill", "fen 4k3/8/8/8/8/4K3/8/8 w - - 0 1"],
    ["Black reaches the hill (KotH)", "kingofthehill", "fen 8/8/8/8/2k5/8/8/4K3 w - - 0 1"],
    // Few moves, so a weak player may overlook every one: at the root (one legal move), or a ply down (checks
    // with one reply).
    ["only move", "chess", "fen 7k/8/8/8/8/8/6q1/7K w - - 0 1", "forced"],
    ["checks with one reply", "chess", "fen k7/8/1K6/8/8/8/8/7R w - - 0 1", "forced"],
  ];

  function corpus(randomChess = 60, randomHill = 12) {
    const r = rng(20261209);
    const random = (variant, base, plies) => {
      let pos = parsePosition(base, RULES[variant], false);
      const moves = [];
      for (let i = 0; i < plies; i++) {
        const legal = legalMoves(pos);
        if (legal.length === 0) break;
        const move = legal[Math.floor(r() * legal.length)];
        moves.push(uci(pos, move));
        pos = makeLegalMove(pos, move);
      }
      return moves.length ? `${base} moves ${moves.join(" ")}` : base;
    };
    const out = CHOSEN.map(([id, variant, spec, forced]) => ({ id, variant, spec, chosen: true, forced: !!forced }));
    for (let i = 0; i < randomChess; i++) {
      const base = i % 4 === 0 ? "startpos" : "fen " + BENCH_FENS[i % BENCH_FENS.length];
      out.push({ id: `random ${i + 1}`, variant: "chess", spec: random("chess", base, Math.floor(r() * 25)) });
    }
    for (let i = 0; i < randomHill; i++)
      out.push({ id: `random KotH ${i + 1}`, variant: "kingofthehill", spec: random("kingofthehill", "startpos", Math.floor(r() * 31)) });
    return out;
  }

  const SKILL_LEVELS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const SKILL_SEEDS = [0, 5];
  const FORCED_SEEDS = Array.from({ length: 40 }, (_, i) => i);
  // The expected answers, from minimax(): each position's score at depths 1..3, and for some, what each skill
  // should score at its depth (at most 3); the few-move positions with many seeds.
  function expect(entries) {
    return entries.map((e, i) => {
      const pos = position(e);
      const ref = { 1: minimax(pos, 1, 0), 2: minimax(pos, 2, 0), 3: minimax(pos, 3, 0) };
      const skilled = [];
      if ((e.forced || i % 6 === 0 || e.id.startsWith("repetition")) && legalMoves(pos).length > 0) {
        for (const level of SKILL_LEVELS) for (const seed of e.forced ? FORCED_SEEDS : SKILL_SEEDS) {
          const skill = skillFor(level, seed);
          const depth = Math.min(3, skill.depth);
          skilled.push({ level, seed, depth, score: minimax(pos, depth, 0, seer(pos, skill).sees) });
        }
      }
      return { ...e, ref, skilled };
    });
  }

  // A test's failures: each check() that fails adds a line; a throw is a failure too.
  function trial(body) {
    const fails = [];
    let checks = 0;
    const check = (ok, what) => { checks++; if (!ok) fails.push(what); };
    try { body(check); } catch (err) { fails.push(`threw ${err && err.message}`); }
    return { checks, failed: fails.length, fails: fails.slice(0, 4) };
  }

  const show = (pos, line) => line.map((m) => { const s = uci(pos, m); pos = makeLegalMove(pos, m); return s; }).join(" ");
  const NODE_CAP = 500000;

  const tests = {
    /* search() through root(), full window, nothing overlooked: the score must be minimax's, at depths 1-3,
       for every position. */
    minimax: (entries) => trial((check) => {
      for (const e of entries) {
        const pos = position(e);
        for (const d of [1, 2, 3]) {
          const s = new Search(untimed(MAX_PLY, NODE_CAP), SEES_ALL, quiet(), [], 0);
          const line = s.root(pos, d);
          check(!s.stopped && line.score === e.ref[d],
            `${e.id}, depth ${d}: ${s.stopped ? "ran past the node cap" : `scored ${line.score}`}, minimax ${e.ref[d]}`);
        }
      }
    }),

    /* search() called with a narrow window (alpha, beta), as it calls itself: inside the window the score is
       exact; below it, an upper bound (v <= score <= alpha); above it, a lower bound (beta <= score <= v).
       A line, if any, starts with a legal move and its score beats alpha. */
    window: (entries) => trial((check) => {
      for (const e of entries.slice(0, 40)) {
        const pos = position(e), v = e.ref[2], legal = legalMoves(pos);
        const windows = [[v - 50, v + 50], [v - 1, v + 1], [v, v + 40], [v + 1, v + 200], [v - 40, v], [v - 200, v - 1]]
          .map(([a, b]) => [Math.max(-INF, a), Math.min(INF, b)]).filter(([a, b]) => a < b);
        for (const [a, b] of windows) {
          const s = new Search(untimed(MAX_PLY, NODE_CAP), SEES_ALL, quiet(), [], 0);
          s.rootDepth = 2;
          const { score, pv } = s.search(pos, a, b, 2, 0);
          const where = `${e.id}, window ${a}..${b}, minimax ${v}: scored ${score}`;
          if (a < v && v < b) check(score === v, `${where}, not exact inside the window`);
          else if (v <= a) check(v <= score && score <= a, `${where}, not an upper bound in v..alpha`);
          else check(b <= score && score <= v, `${where}, not a lower bound in beta..v`);
          if (pv.length > 0) check(score > a && legal.includes(pv[0]), `${where}, line ${show(pos, pv.slice(0, 1))} not legal or not above alpha`);
          if (a < v && v < b && legal.length > 0) check(pv.length > 0, `${where}, exact but no line`);
        }
      }
    }),

    /* The line root() returns: legal moves, as long as the depth unless the game ends on it, and played out it
       keeps the score: at each move along it, minimax of the position (from the mover's side) is the root score,
       negated each ply. */
    line: (entries) => trial((check) => {
      for (const e of entries.slice(0, 45)) {
        const pos = position(e);
        if (legalMoves(pos).length === 0) continue;
        for (const d of [1, 2, 3]) {
          const s = new Search(untimed(MAX_PLY, NODE_CAP), SEES_ALL, quiet(), [], 0);
          const { score, pv } = s.root(pos, d);
          const where = `${e.id}, depth ${d}`;
          check(pv.length >= 1 && pv.length <= d, `${where}: line of ${pv.length} moves`);
          let p = pos, sign = 1, legal = true;
          for (let k = 0; k < pv.length && k < d; k++) {
            if (!legalMoves(p).includes(pv[k])) { check(false, `${where}: move ${k + 1} of the line is illegal`); legal = false; break; }
            if (k > 0) check(minimax(p, d - k, k) === sign * score, `${where}: the line leaves the best play at move ${k + 1} (${show(pos, pv)})`);
            p = makeLegalMove(p, pv[k]);
            sign = -sign;
          }
          const over = legalMoves(p).length === 0 || p.rules.isDraw(p);
          if (legal) check(pv.length === d || over, `${where}: a line of ${pv.length} moves stops before the game or the depth ends (${show(pos, pv)})`);
        }
      }
    }),

    /* think()'s contract, case by case. */
    think: (entries) => trial((check) => {
      const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
      const run = (e, limits, skill, io = {}) => {
        const infos = [];
        const result = think(position(e), limits, skill, { ...quiet(), ...io, onInfo: (r) => { infos.push(r); io.onInfo?.(r); } });
        return { result, infos };
      };
      const same = (a, b) => a && b && a.bestMove === b.bestMove && a.depth === b.depth && a.score === b.score
        && a.pv.length === b.pv.length && a.pv.every((m, i) => m === b.pv[i]);

      // No legal move: NO_MOVE at depth 0, at any level.
      for (const id of ["checkmated", "stalemated"]) for (const level of [1, 2, 10]) {
        const { result } = run(byId[id], untimed(3), skillFor(level, 0));
        check(result.bestMove === NO_MOVE && result.depth === 0 && result.pv.length === 0,
          `${id}, level ${level}: bestMove ${result.bestMove}, depth ${result.depth}`);
      }

      // Every level: a legal move; one report per depth, 1, 2, ... up to the level's depth (at most 3); the
      // result is the last report; level 1 reports once, at depth 1, having looked at each root move.
      const sample = entries.filter((e) => legalMoves(position(e)).length > 0).filter((e, i) => e.chosen || i % 5 === 0);
      for (const e of sample) for (let level = 1; level <= SKILL_MAX; level++) for (const seed of [0, 3]) {
        const pos = position(e), legal = legalMoves(pos), skill = skillFor(level, seed);
        const { result, infos } = run(e, untimed(3), skill);
        const where = `${e.id}, level ${level}, seed ${seed}`;
        check(legal.includes(result.bestMove), `${where}: bestMove ${result.bestMove} is not a legal move`);
        check(result.pv[0] === result.bestMove, `${where}: the line does not start with bestMove`);
        if (level === 1) {
          check(result.depth === 1 && infos.length === 1 && result.nodes === legal.length,
            `${where}: level 1 gave depth ${result.depth}, ${infos.length} reports, ${result.nodes} nodes`);
          continue;
        }
        const depth = Math.min(3, skill.depth);
        check(result.depth === depth, `${where}: depth ${result.depth}, expected ${depth}`);
        check(infos.map((r) => r.depth).join() === Array.from({ length: depth }, (_, i) => i + 1).join(),
          `${where}: reported depths ${infos.map((r) => r.depth).join(",")}`);
        check(same(result, infos.at(-1)) && result.nodes === infos.at(-1).nodes,
          `${where}: the result is not the last report`);
      }

      // Each depth's report has minimax's score at that depth (nothing overlooked).
      for (const e of entries) {
        if (legalMoves(position(e)).length === 0) continue;
        const { infos } = run(e, untimed(3), SEES_ALL);
        for (const r of infos)
          check(r.score === e.ref[r.depth], `${e.id}: depth ${r.depth} reported ${r.score}, minimax ${e.ref[r.depth]}`);
      }

      // Level 1 takes a mate in one.
      const mate = byId["back-rank mate in 1"], matePos = position(mate);
      for (const seed of [0, 1, 2, 3]) {
        const { result } = run(mate, untimed(3), skillFor(1, seed));
        check(uci(matePos, result.bestMove) === "d1d8", `level 1, seed ${seed}: played ${uci(matePos, result.bestMove)}, not the mate d1d8`);
      }

      // A stop asked for at once: depth 1 still finishes; the depth cut short is thrown away, but its nodes
      // are counted.
      const kiwi = byId.kiwipete, kiwiLegal = legalMoves(position(kiwi));
      {
        const { result, infos } = run(kiwi, untimed(6), skillFor(SKILL_MAX, 0), { shouldStop: () => true });
        check(result.depth >= 1 && result.depth < 6 && kiwiLegal.includes(result.bestMove),
          `stop at once: depth ${result.depth}, move ${result.bestMove}`);
        check(same(result, infos.at(-1)), "stop at once: the result is not the last report");
        check(infos.length > 0 && result.nodes > infos.at(-1).nodes, "stop at once: the nodes of the depth cut short are not counted");
      }
      // A node limit: stops within 1024 nodes of it.
      {
        const { result, infos } = run(kiwi, untimed(6, 3000), skillFor(SKILL_MAX, 0));
        check(result.depth >= 1 && result.depth < 6 && kiwiLegal.includes(result.bestMove), `node limit: depth ${result.depth}`);
        check(result.nodes >= 3000 && result.nodes < 3000 + 1024, `node limit 3000: searched ${result.nodes} nodes`);
        check(same(result, infos.at(-1)), "node limit: the result is not the last report");
      }
      // Depth 1 always finishes, whatever the limits; the first check (node 1024) then stops.
      {
        const { result } = run(kiwi, untimed(6, 1), skillFor(SKILL_MAX, 0), { shouldStop: () => true });
        check(result.depth >= 1 && kiwiLegal.includes(result.bestMove), `node limit 1 and stop: depth ${result.depth}, move ${result.bestMove}`);
        check(result.nodes <= 1024, `node limit 1 and stop: searched ${result.nodes} nodes, past the first check`);
      }
      // In Duck chess, depth 1 alone is over 1024 nodes (each move times each duck square): it must still
      // finish, so no limit is checked until depth 2.
      {
        const duck = { id: "kiwipete (Duck)", variant: "duck", spec: "fen " + BENCH_FENS[1] };
        const duckLegal = legalMoves(position(duck));
        const { result } = run(duck, untimed(3, 1), skillFor(SKILL_MAX, 0), { shouldStop: () => true });
        check(duckLegal.length > 1024 && result.depth === 1 && duckLegal.includes(result.bestMove),
          `Duck chess, ${duckLegal.length} root moves, stop at once: depth ${result.depth}, move ${result.bestMove}`);
      }
      // The soft limit: a clock that moves 100 ms per finished depth, softMs 200. Depths finish at 0, 100,
      // 200 and 300 ms; depth 4 still starts (200 is not past 200), depth 5 does not.
      {
        let t = 0;
        const { result, infos } = run(byId.start, { depth: 6, nodes: 0, softMs: 200, hardMs: NEVER }, skillFor(SKILL_MAX, 0),
          { now: () => t, onInfo: () => { t += 100; } });
        check(result.depth === 4 && infos.map((r) => r.elapsed).join() === "0,100,200,300",
          `soft limit 200 ms: stopped at depth ${result.depth}, reports at ${infos.map((r) => r.elapsed).join(",")} ms`);
      }
      // The hard limit: a clock that moves 1000 ms per finished depth, hardMs 1500: depth 3 is cut off.
      {
        let t = 0;
        const { result } = run(kiwi, { depth: 6, nodes: 0, softMs: NEVER, hardMs: 1500 }, skillFor(SKILL_MAX, 0),
          { now: () => t, onInfo: () => { t += 1000; } });
        check(result.depth === 2, `hard limit 1500 ms: result from depth ${result.depth}, expected 2`);
      }
    }),

    /* The skill: think() at each level must score what minimax scores when it skips the same overlooked moves,
       and must not play a root move it overlooks. */
    skill: (entries) => trial((check) => {
      for (const e of entries) for (const { level, seed, depth, score } of e.skilled) {
        const pos = position(e), skill = skillFor(level, seed);
        const result = think(pos, untimed(depth), skill, quiet());
        const { unseen } = seer(pos, skill);
        const where = `${e.id}, level ${level}, seed ${seed}`;
        check(result.score === score, `${where}: scored ${result.score}, minimax with the same blind spots ${score}`);
        check(!unseen.includes(result.bestMove), `${where}: played ${uci(pos, result.bestMove)}, which it overlooks`);
      }
    }),
  };

  // The work: nodes for depth 4 on six bench positions, nothing overlooked; null past the cap.
  function cost(cap = 400000) {
    let total = 0;
    for (const fen of BENCH_FENS.slice(0, 6)) {
      const s = new Search(untimed(MAX_PLY, cap), SEES_ALL, quiet(), [], 0);
      s.root(parseFen(fen), 4);
      if (s.stopped) return null;
      total += s.nodes;
    }
    return total;
  }

  return { corpus, expect, tests, cost, minimax };
})();
