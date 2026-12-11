/*
================================================================
                      P E D A G O G
================================================================
   A single-file UCI chess engine in TypeScript, written to be
   read from top to bottom like a short book on chess programming.
   The most interesting part, the search, comes first; the
   plumbing that makes it a program comes last.

   engine.ts here means the engine before Pencil, kept as
   extra/variants/engine-two-knob/engine-two-knob.ts.

   CONSTRICTOR VARIANT: engine.ts, the two-knob engine, with a
   constricting style and a quiescence search. It takes away the
   enemy pieces' safe squares, rolls safe pawns up the board, wedged
   and storming the enemy king's wing, and is charged half of any
   material it is behind (constrictorBonus(), S3). Only the engine's
   own side is judged in the style (oneSided), so it never breaks its
   own bind. At a leaf up to QSEARCH_PLIES captures are played out
   (Search.qsearch()). Levels 2..9 have engine.ts's depths, with
   vision set to match engine.ts's strength; level 10 is its own
   (LEVEL_SETTINGS).

   HISTORY. Until it was rebased onto the two-knob engine (after
   e081f27), this file was engine.ts as it stood at 160be98 (with the
   Aggressive style, its quiescence search and its ladder) plus a
   third style, Constrictor, on by default and overriding Aggressive;
   its levels were the aggressive ladder's, never calibrated. Its
   tuning against Maia-1900 at level 10 is in CONSTRICTOR-TUNING.md
   (last baseline: guard 500, 54.5%).
   - 6073ea6: the Constrictor variant.
   - eff3f7d: moved into its own directory, with its style tools.
   - a711496: starts without SharedArrayBuffer.
   - Rebased onto the two-knob engine: the style and the quiescence
     search kept; the plain and aggressive styles, the Aggressive and
     Constrictor options, the PV move and MVV-LVA in the main search,
     and the old ladder's blunders and deeper lines dropped. The
     weights' UCI range is 0..500 (was 0..1000). Only level 10 was
     re-tuned.

   Runs in Bun, which runs TypeScript directly
   (`bun extra/variants/engine-constrictor/engine-constrictor.ts`),
   or in a browser Web Worker once its types are removed
   (extra/tools/engine-js.js).
================================================================

   TABLE OF CONTENTS
   -----------------
   S0  Constants           Pieces, squares, board layout, moves
   S1  Search              Iterative deepening, alpha-beta, ordering
   S2  Skill Levels        Depth and vision: how far, and what, it sees
   S3  Evaluation          A naive piece-square evaluation
   S4  Chess Rules         Position, copy/make, draws, moves, attacks
   S5  Zobrist Hashing     Position keys for repetition detection
   S6  UCI                 Sessions, options, bench, perft, I/O
================================================================
*/

"use strict";

/* ================================================================
   S0  CONSTANTS
   ================================================================

   Colours are 0 and 1. Piece types are 1..6. A piece on the board
   is  makePiece(pieceType, colour) = pieceType | colour << 3,  so
   white pieces are 1..6, black 9..14; typeOf() and colourOf() take
   them apart again.

   Squares use the 0x88 layout: square = rank * 16 + file. Only
   the low nibble (file) and bits 4..6 (rank) are meaningful, so a
   square is off the board exactly when  (sq & 0x88) !== 0.  This
   makes "is this square on the board?" (onBoard) a single AND, and
   it stays true for a square reached by stepping off any edge.

     8 | 112 113 114 115 116 117 118 119
     7 |  96  97  98  99 100 101 102 103
     6 |  80  81  82  83  84  85  86  87
     5 |  64  65  66  67  68  69  70  71
     4 |  48  49  50  51  52  53  54  55
     3 |  32  33  34  35  36  37  38  39
     2 |  16  17  18  19  20  21  22  23
     1 |   0   1   2   3   4   5   6   7
       +--------------------------------
           a   b   c   d   e   f   g   h

   Everything that depends on the layout is in the helpers below.
   Tables that should not depend on it (Zobrist keys, piece-square
   tables, king distances) are indexed by index64(sq): 0 = a1 ...
   63 = h8.

   A move is one integer:

     bits  0.. 6   from square
     bits  7..13   to square (for castling: the rook's square)
     bits 14..16   promotion piece type (0 = none)
     bits 17..18   move type: 0 = normal, 1 = en passant, 2 = castling

   Castling is encoded as "king captures own rook", which is the
   only representation that works for both standard chess and
   Chess960. It is converted to e1g1 notation on output when
   UCI_Chess960 is off.
*/

/** A packed move (see above). No move encodes as 0: NO_MOVE. */
type Move = number;
/** How a move is made: normal, FLAG_EP or FLAG_CASTLE. */
type MoveType = number;
/** A 0x88 square (0..127), or NO_SQUARE. */
type Square = number;
/** A square from 0 (a1) to 63 (h8), whatever the board layout. */
type Index64 = number;
/** A square's file (a = 0) or rank (1 = 0), 0..7. */
type File = number;
type Rank = number;
/** Pawn (PAWN 1) to king (KING 6). */
type PieceType = number;
/** A piece type plus colour << 3, or EMPTY. */
type Piece = number;
type Colour = typeof WHITE | typeof BLACK;
/** Centipawns, for the side to move. */
type Score = number;
/** Milliseconds. */
type Millis = number;
/** A line of moves, best play first. */
type Pv = readonly Move[];


const WHITE = 0, BLACK = 1;
const EMPTY = 0, PAWN = 1, KNIGHT = 2, BISHOP = 3;
const ROOK = 4, QUEEN = 5, KING = 6;
const PIECE_CHARS = ".PNBRQK..pnbrqk";
const FILE_NAMES = "abcdefgh";
const RANK_NAMES = "12345678";

const MAX_PLY = 100;              // longest line the search will follow
const INF = 32500;
const MATE = 32000;               // mate in N plies scores MATE - N
const MATE_IN_MAX_PLY = MATE - MAX_PLY;
const DRAW = 0;

const NO_MOVE: Move = 0;
const NO_SQUARE: Square = -1;
const FLAG_EP: MoveType = 1, FLAG_CASTLE: MoveType = 2;

/* The other colour. */
function opponent(colour: Colour): Colour {
  return colour === WHITE ? BLACK : WHITE;
}
/* The type of `piece`, PAWN to KING (EMPTY for an empty square). */
function typeOf(piece: Piece): PieceType {
  return piece & 7;
}
/* The colour of `piece`, which must not be EMPTY. */
function colourOf(piece: Piece): Colour {
  return (piece >> 3) as Colour;
}
/* The piece of `pieceType` and `colour`, packed: type | colour << 3. */
function makePiece(pieceType: PieceType, colour: Colour): Piece {
  return pieceType | (colour << 3);
}

// ---- The board layout: the only code that knows squares are 0x88.
const BOARD_SIZE = 128;
/* The file of `sq`, 0 (a) to 7 (h). */
function fileOf(sq: Square): File {
  return sq & 7;
}
/* The rank of `sq`, 0 (rank 1) to 7 (rank 8). */
function rankOf(sq: Square): Rank {
  return sq >> 4;
}
/* The square on `file` and `rank`. */
function makeSquare(file: File, rank: Rank): Square {
  return rank * 16 + file;
}
/* Is `sq` on the board? Off-board 0x88 squares have bit 3 or 7 set. */
function onBoard(sq: Square): boolean {
  return (sq & 0x88) === 0;
}
/* The same square seen from black's side: a1 <-> a8. */
function flipRank(sq: Square): Square {
  return makeSquare(fileOf(sq), 7 - rankOf(sq));
}
/* The index of `sq` from 0 (a1) to 63 (h8), used by the Zobrist keys
   and the piece-square tables so they work with any board layout. */
function index64(sq: Square): Index64 {
  return rankOf(sq) * 8 + fileOf(sq);
}
/** The 64 squares, a1, b1, ... h8: the order every board walk uses. */
const SQUARES: readonly Square[] = Array.from({ length: 64 },
  (_, i) => makeSquare(i % 8, Math.floor(i / 8)));
/** One square forward for a pawn of each colour. */
const PAWN_STEP: readonly [number, number] = [16, -16];

/* The square `move` starts from. */
function fromSq(move: Move): Square {
  return move & 127;
}
/* The square `move` goes to. For castling, the rook's square. */
function toSq(move: Move): Square {
  return (move >> 7) & 127;
}
/* The piece type `move` promotes to, or 0. */
function promoType(move: Move): PieceType {
  return (move >> 14) & 7;
}
/* The kind of `move`: 0 (normal), FLAG_EP or FLAG_CASTLE. */
function moveType(move: Move): MoveType {
  return (move >> 17) & 3;
}
/* The four parts of a move packed into one number: from in bits
   0-6, to in 7-13, promo in 14-16, type in 17-18. */
function encodeMove(
  from: Square, to: Square, promo: PieceType, type: MoveType,
): Move {
  return from | (to << 7) | (promo << 14) | (type << 17);
}

/* The algebraic name of `sq`, such as "e4". */
function squareName(sq: Square): string {
  return FILE_NAMES[fileOf(sq)] + RANK_NAMES[rankOf(sq)];
}
/* The square named by `str`, such as "e4". */
function parseSquare(str: string): Square {
  return makeSquare(FILE_NAMES.indexOf(str[0]), RANK_NAMES.indexOf(str[1]));
}

/* Milliseconds from a high-resolution clock. */
function now(): Millis {
  return performance.now();
}

/* ================================================================
   S1  SEARCH
   ================================================================

   The search answers one question: which move is best? It looks
   ahead a fixed number of plies with negamax alpha-beta, trying
   captures first, and asks the static evaluation about the
   positions at the leaves. That is the whole search: there is no
   quiescence search, no hash table and no pruning beyond alpha-beta
   itself.

   think(pos, limits, skill, io)
               iterative deepening: depth 1, 2, 3, ... until a limit
               is reached. Returns the result of the last finished
               depth, so there is always a complete answer.
   Search.search(pos, alpha, beta, depth, ply)
               negamax alpha-beta. Alpha is the best score the side
               to move is already assured of, beta the best the
               opponent will allow. A move scoring >= beta is "too
               good": the opponent would never let us get here, so
               the remaining moves need not be looked at (a cutoff).
               Returns { score, pv }: the score and the line of best
               play (principal variation) that produces it.

   One Search object is made per think() call. It holds what the
   search reads besides its arguments (the limits, the skill, the
   overlooked root moves) and the only things it changes: the node
   count, the stop flag and the depth being searched.

   Without the skill (the calls to overlooks()),
   search() is the Chess Programming Wiki's fail-soft Alpha-Beta and
   qsearch() its Quiescence Search, with judge() in place of
   Evaluate.

   Scores are always from the point of view of the side to move
   (negamax): +100 means "the side to move is a pawn up". A child's
   score is negated on the way back up, because what is good for
   one side is bad for the other.
*/

const NO_LINE: Pv = Object.freeze([]);
const QSEARCH_PLIES = 4; // captures followed past a leaf

/** How far and how long to search. After softMs no new depth
    starts; at hardMs the search is cut off. */
interface Limits {
  readonly depth: number;
  readonly nodes: number;          // 0 = no limit
  readonly softMs: Millis;
  readonly hardMs: Millis;
}

/** One finished depth: the move to play, its score and the line behind it. */
interface Result {
  readonly bestMove: Move;
  readonly depth: number;
  readonly score: Score;
  readonly nodes: number;
  readonly elapsed: Millis;
  readonly pv: Pv;
}

/** A score and the line of best play that produces it. */
interface Line {
  readonly score: Score;
  readonly pv: Pv;
}

/** What think() needs from the world: a clock, a stop request and
    a place to report each depth. */
interface SearchIo {
  now(): Millis;
  shouldStop(): boolean;
  onInfo(result: Result): void;
}

const STOPPED: Line = Object.freeze({ score: 0, pv: NO_LINE });

/* Choose a move for `pos` within `limits` (from limitsFor()), playing
   as `skill` (from skillFor()). `io` supplies the clock, `now()`; a
   stop request, `shouldStop()`; and `onInfo(result)`, called after
   every finished depth. Returns the last finished depth's Result (a
   depth cut short by a stop is thrown away); bestMove is NO_MOVE when
   there is no legal move. */
function think(
  pos: Position, limits: Limits, skill: Skill, io: SearchIo,
): Result {
  const startTime = io.now();
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      bestMove: NO_MOVE, depth: 0, score: 0, nodes: 0, elapsed: 0,
      pv: NO_LINE,
    };

  if (skill.level === 1) {
    const move = mateOrRandomMove(pos, skill, rootMoves);
    const result = {
      bestMove: move, depth: 1, score: 0,
      nodes: rootMoves.length, elapsed: 0, pv: [move],
    };
    io.onInfo(result);
    return result;
  }

  const unseen = overlookedRootMoves(pos, skill, rootMoves);
  const maxDepth = Math.min(limits.depth, skill.depth);
  const search =
    new Search(limits, skill, io, unseen, startTime, pos.sideToMove);
  let best: Result = {
    bestMove: rootMoves.find((move) => !unseen.includes(move)) ?? rootMoves[0],
    depth: 0, score: 0, nodes: 0, elapsed: 0, pv: NO_LINE,
  };

  for (let depth = 1; depth <= maxDepth; depth++) {
    const { score, pv } = search.root(pos, depth);
    if (search.stopped) break;
    best = {
      bestMove: pv[0], depth, score, nodes: search.nodes,
      elapsed: Math.round(io.now() - startTime), pv,
    };
    io.onInfo(best);
    if (best.elapsed > limits.softMs) break;
  }
  return { ...best, nodes: search.nodes };
}

/* The working state of one think() call. */
class Search {
  readonly limits: Limits;
  readonly skill: Skill;
  readonly io: SearchIo;
  readonly unseen: Pv;             // root moves the skill overlooks
  readonly startTime: Millis;
  readonly side: Colour;           // the side the style plays for
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* A search with no nodes counted yet. */
  constructor(
    limits: Limits, skill: Skill, io: SearchIo,
    unseen: Pv, startTime: Millis, side: Colour,
  ) {
    this.limits = limits;
    this.skill = skill;
    this.io = io;
    this.unseen = unseen;
    this.startTime = startTime;
    this.side = side;
  }

  /* A leaf's score as it stands: the evaluation plus the
     style, for the side the engine plays (Style.oneSided). */
  judge(pos: Position): Score {
    return evaluate(pos) +
      constrictorBonus(pos, this.skill.style, this.side);
  }

  /* One iteration of think(): the root searched to `depth`. */
  root(pos: Position, depth: number): Line {
    this.rootDepth = depth;
    return this.search(pos, -INF, INF, depth, 0);
  }

  /* Negamax to a fixed depth: terminate, try moves, keep the best line
     (the best move, then its reply line), and stop at a beta cutoff,
     as the opponent would never allow that line. At a leaf the
     captures are played out (qsearch()). makeMove() returns null for
     a move that leaves our king in check. With no legal move, the
     position is checkmate or stalemate.

     The skill may overlook a move (overlooks()). If it overlooks
     every legal move, it judges the position as it stands. */
  search(
    pos: Position, alpha: Score, beta: Score,
    depth: number, ply: number,
  ): Line {
    if (this.countNodeAndCheckStop()) return STOPPED;
    if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    const atLeaf = depth === 0 || ply >= MAX_PLY - 1;
    if (atLeaf)
      return {
        score: this.qsearch(pos, alpha, beta, ply, QSEARCH_PLIES),
        pv: NO_LINE,
      };

    let bestScore = -INF, pv = NO_LINE;
    let raisedAlpha = alpha; // alpha, raised as better moves are found
    let legalMoveCount = 0;
    for (const move of orderMoves(pos, generateMoves(pos))) {
      const next = makeMove(pos, move);
      if (next === null) continue;
      legalMoveCount++;
      if (this.overlooks(next, move, ply)) continue;
      const child = this.search(next, -beta, -raisedAlpha,
        depth - 1, ply + 1);
      if (this.stopped) return STOPPED;

      const score = -child.score;
      if (score > bestScore) {
        bestScore = score;
        if (score > raisedAlpha) {
          raisedAlpha = score;
          pv = [move, ...child.pv];
          if (raisedAlpha >= beta) break;
        }
      }
    }

    if (legalMoveCount === 0)
      return { score: inCheck(pos) ? -MATE + ply : DRAW, pv: NO_LINE };
    const overlookedAll = bestScore === -INF;
    if (overlookedAll)
      return { score: this.judge(pos), pv: NO_LINE };
    return { score: bestScore, pv };
  }

  /* Quiescence: at a leaf, keep trying captures (and promotions) until
     the position is quiet, so a leaf is not judged in the middle of an
     exchange. The side to move may always "stand pat" instead: decline
     every capture and take the leaf's own judgement. Only `pliesLeft`
     more captures are followed, as long sequences cost much and change
     little. The skill never overlooks a capture here. Returns a score. */
  qsearch(
    pos: Position, alpha: Score, beta: Score,
    ply: number, pliesLeft: number,
  ): Score {
    if (this.countNodeAndCheckStop()) return 0;
    const standPat = this.judge(pos);
    if (standPat >= beta || pliesLeft === 0 || ply >= MAX_PLY - 1)
      return standPat;
    let bestScore = standPat, raisedAlpha = Math.max(alpha, standPat);
    for (const move of capturesByValue(pos, generateMoves(pos))) {
      const next = makeMove(pos, move);
      if (next === null) continue;
      const score =
        -this.qsearch(next, -beta, -raisedAlpha, ply + 1, pliesLeft - 1);
      if (this.stopped) return 0;
      if (score > bestScore) {
        bestScore = score;
        if (score > raisedAlpha) {
          raisedAlpha = score;
          if (raisedAlpha >= beta) break;
        }
      }
    }
    return bestScore;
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
     every 1024 nodes from depth 2 on: the first depth always
     finishes, so there is always a move to play. */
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

/* Is `score` a mate score rather than an evaluation? */
function isMateScore(score: Score): boolean {
  return Math.abs(score) >= MATE_IN_MAX_PLY;
}

/* ---- Move ordering --------------------------------------------
   Alpha-beta prunes most when a good move is tried first, and the
   simplest guess at a good move is a capture. So: captures (and
   promotions) first, then the quiet moves, each group in the order
   it was generated. Returns a new array. */
function orderMoves(pos: Position, moves: Pv): Move[] {
  return [
    ...moves.filter((move) => isCapture(pos, move)),
    ...moves.filter((move) => !isCapture(pos, move)),
  ];
}

/* Does `move` take a piece or promote? Castling ("king takes own
   rook") does not count. */
function isCapture(pos: Position, move: Move): boolean {
  return moveType(move) !== FLAG_CASTLE &&
    (pos.board[toSq(move)] !== EMPTY || moveType(move) === FLAG_EP ||
      promoType(move) !== 0);
}

/* The captures (and promotions) among `moves`, as a new array, by
   captureScore(), highest first; equal scores keep the order of
   `moves`. */
function capturesByValue(pos: Position, moves: Pv): Move[] {
  const captures = moves.filter((move) => isCapture(pos, move));
  const scores = captures.map((move) => captureScore(pos, move));
  const order = captures.map((_, i) => i)
    .sort((a, b) => scores[b] - scores[a] || a - b);
  return order.map((i) => captures[i]);
}

/* MVV-LVA (most valuable victim, least valuable attacker): ten
   times the victim's value, plus the value of a promotion, minus the
   attacker's value. */
function captureScore(pos: Position, move: Move): number {
  const victim = moveType(move) === FLAG_EP
    ? PAWN : typeOf(pos.board[toSq(move)]);
  return 10 * MG_VALUE[victim] + MG_VALUE[promoType(move)] -
    MG_VALUE[typeOf(pos.board[fromSq(move)])];
}

/* ---- Time management -------------------------------------------
   Turn the numbers of a UCI "go" command into search limits for the
   side to move. Two time budgets: a soft one (do not start another
   depth after it) and a hard one (abort the search). The first
   second of the clock is a reserve that is never planned for: the
   GUI's clock also counts delays the search cannot see (passing
   messages, other programs, garbage collection), and a player that
   lives on its increment loses on time to the first such hiccup.
   Below the reserve only part of the increment is spent, so the
   clock climbs back. Every level is a depth, never a time budget, so
   it plays the same on any machine; below SKILL_MAX the clock is
   ignored altogether, and at SKILL_MAX it only cuts a search short
   so that a fast game is never lost on time. */
const NO_TIME_LIMIT: Millis = 2 ** 31 - 1; // about 25 days
const MOVE_OVERHEAD: Millis = 20;
const TIME_RESERVE: Millis = 1000;   // the first second is never spent

/* The search limits for a "go" command `go`, with `side` to move,
   playing at `level`. */
function limitsFor(go: Go, side: Colour, level: number): Limits {
  const untimed: Limits = {
    depth: go.depth || MAX_PLY, nodes: go.nodes ?? 0,
    softMs: NO_TIME_LIMIT, hardMs: NO_TIME_LIMIT,
  };
  if (level < SKILL_MAX) return untimed;
  if (go.movetime !== undefined) {
    const ms = Math.max(1, go.movetime - MOVE_OVERHEAD);
    return { ...untimed, softMs: ms, hardMs: ms };
  }
  const time = side === WHITE ? go.wtime : go.btime;
  if (time === undefined) return untimed;
  const inc = (side === WHITE ? go.winc : go.binc) ?? 0;
  const movesToGo = go.movestogo || 30;
  const usable = Math.max(0, time - TIME_RESERVE);
  const incShare = Math.floor(3 * inc / 4);
  const softMs = Math.max(1,
    Math.floor(usable / movesToGo) + incShare - MOVE_OVERHEAD);
  const budget = Math.floor(usable / 4) + incShare - MOVE_OVERHEAD;
  const hardMs = Math.max(1, Math.min(2 * softMs, budget));
  return { ...untimed, softMs, hardMs };
}

/* ================================================================
   S2  SKILL LEVELS
   ================================================================

   Deliberately weakened play, for opponents meant to be beatable.
   A level turns two knobs: how deep it searches, and its vision, the
   chance that it so much as notices a move. A move it fails to
   notice is simply not tried, at the root or deeper in its own
   calculation, and for either side. So the weak levels leave pieces
   hanging, miss threats against them and miss mates in one, and the
   evaluation itself is never distorted. Captures are hard to miss,
   so they get a second chance; checks, even mating ones, are easier
   to miss than other moves (checkShare() of the vision), as people
   both miss their own mates and walk into the opponent's.

   (The classic engine, extra/variants/engine-classic, turns five
   settings per level: depth, a share of deeper searches, the size
   and frequency of misjudged positions, and vision, which also fades
   with distance from the root. Here only depth and vision are left;
   see extra/variants/engine-simplehuman/README.md.)

   Every choice is drawn from the position's key, the move and the
   Skill_Seed, never from the clock or a random generator, so a level
   overlooks the same move in the same position every time: stable
   blind spots, not a tremor. Level 1 is apart: it plays a random
   legal move, but always mates in one when it can. Levels
   2..SKILL_MAX come from LEVEL_SETTINGS below.

   A skill is a frozen value made by skillFor(level, seed); the
   functions below take it as an argument.
*/

const SKILL_MAX = 10;

/* A check's vision, as a share of the level's: 0.53 at level 2
   rising to 0.85 at level 10. Weaker players miss more mates in one
   (theirs and the opponent's); a single share left the lower levels
   finding them far more often than people at their rating do. */
function checkShare(level: number): number {
  return 0.45 + 0.04 * level;
}

/* Hashing constants, here and in zobristKeys(). The two multipliers
   were chosen for how well they scramble bits. The seeds are
   arbitrary (any distinct nonzero values would do), but changing
   them changes which moves each skill level overlooks. */
const GOLDEN = 0x9E3779B9;          // 2^32 / golden ratio (Fibonacci hashing)
const MIX_MULTIPLIER = 0x45d9f3b;   // from a well-known 32-bit integer hash
const BUILT_IN_SEED = 0x9E3779B9;   // stands in for Skill_Seed 0
const ZOBRIST_SEED = 0x2545F491;    // seeds zobristKeys()

/* Each level's depth, in plies, and vision, the chance out of 1024 of
   noticing a move. engine.ts places its levels on the classic
   engine's targets (ratings on its scale, Maia-1900 = 1755). At
   engine.ts's vision this style scored 80 to 95 % against engine.ts
   at the same level, so each level's vision was lowered until it
   scored about 50 % against engine.ts at that level ("score", over
   the last 200 games, about +-7 %; see CONSTRICTOR-TUNING.md).
   Level 10 was measured against Maia-1900 over 200 games
   (extra/tools/match.js, tag con2k-d5-v1024): +104 -68 =28,
   +63 +/- 45 Elo, so about 1818. A middlegame move takes some 4 s.
   Level n is at index n - 1; level 1, the random mover, ignores its
   settings. */
const LEVEL_SETTINGS: readonly LevelSettings[] = [
  //                               level  target  engine.ts  score
  { depth: 0, vision: 0 },        //  1
  { depth: 2, vision: 815 },      //  2    945     1024     49 %
  { depth: 3, vision: 680 },      //  3   1046      795     53 %
  { depth: 3, vision: 734 },      //  4   1148      872     52 %
  { depth: 3, vision: 758 },      //  5   1249      940     49 %
  { depth: 3, vision: 791 },      //  6   1350      998     49 %
  { depth: 4, vision: 908 },      //  7   1451      965     54 %
  { depth: 5, vision: 878 },      //  8   1553      942     53 %
  { depth: 5, vision: 905 },      //  9   1654     1003     51 %
  { depth: 5, vision: 1024 },     // 10   1755    measured 1818
];

/** A level's two knobs. */
interface LevelSettings {
  readonly depth: number;          // plies it looks ahead
  readonly vision: number;         // chance, out of 1024, of noticing a move
}

/** One seeded opponent: a level's settings and its style. */
interface Skill extends LevelSettings {
  readonly level: number;
  readonly checkVision: number;    // chance, out of 1024, of noticing a check
  readonly seed: number;
  readonly seedKey: number;        // the seed, hashed
  readonly style: Style;
}

/* The constrictor style's weights, all middlegame terms:
     space        per square in the enemy half that we attack and no
                  enemy pawn covers (style-constrictor.py's measure);
     pawnAdvance  per rank each c- to f-pawn has advanced past its
                  second;
     wedge        per pawn in the enemy half that another pawn
                  defends: a lasting outpost of space;
     restrict     per move the enemy knights, bishops, rooks and queens
                  have to an empty or capturable square that none of
                  our pawns attacks: their pieces are short of room;
     lock         per pawn in the enemy half blocked head-on by an
                  enemy pawn: a closed centre, where space lasts;
     oneSided     when 1, the terms count only for the side the
                  engine plays: it craves its own space without fearing
                  the opponent's, so it never breaks its own bind;
     storm        per rank each pawn on the enemy king's wing (files
                  a-c or f-h) has advanced, halved when our own king
                  is on that wing too: a pawn storm;
     outpost      per knight or bishop in the enemy half that a pawn
                  defends and no enemy pawn can ever attack;
     guard        permille of the material it is behind, charged again:
                  it does not give pawns away for the terms above;
     trapped      per enemy knight, bishop or queen off its first rank
                  with at most one safe move;
     worstPiece   per safe move the least mobile such enemy piece has
                  short of four: it smothers one piece outright;
     pawnThreat   per enemy knight, bishop, rook or queen our pawns
                  attack: pawns rolling forward kick pieces about;
     kingZone     per square around the enemy king we attack stably
                  and no enemy pawn covers.
   pawnAdvance, wedge, lock and storm count only safe pawns (defended
   by a pawn, or attacked by no enemy pawn and by no more enemy men
   than defend them), so the style does not give pawns away. */
interface Style {
  readonly space: number;
  readonly pawnAdvance: number;
  readonly wedge: number;
  readonly restrict: number;
  readonly lock: number;
  readonly oneSided: number;
  readonly storm: number;
  readonly outpost: number;
  readonly guard: number;
  readonly trapped: number;
  readonly worstPiece: number;
  readonly pawnThreat: number;
  readonly kingZone: number;
}


/* The CONSTRICTOR style, tuned against Maia-1900 at Skill_Level 10;
   deliberately extreme (see CONSTRICTOR-TUNING.md beside this file). */
const DEFAULT_STYLE: Style = Object.freeze({
  space: 40, pawnAdvance: 60, wedge: 150, restrict: 40, lock: 100,
  oneSided: 1, storm: 100, outpost: 0, guard: 500, trapped: 0,
  worstPiece: 0, pawnThreat: 0, kingZone: 0,
});

/* The skill for a Skill_Level (clamped to 1..SKILL_MAX), a Skill_Seed
   and a style: its level's settings. The seed picks which weakened
   opponent a level is; 0 means the built-in one, so an engine nobody
   configures still plays the same game twice. */
function skillFor(
  level: number, seed: number, style: Style = DEFAULT_STYLE,
): Skill {
  const clamped = Math.min(SKILL_MAX, Math.max(1, Math.trunc(level)));
  const { depth, vision } = LEVEL_SETTINGS[clamped - 1];
  return Object.freeze({
    level: clamped,
    depth,
    vision,
    checkVision: Math.round(vision * checkShare(clamped)),
    seed,
    seedKey: mix32(seed === 0 ? BUILT_IN_SEED : seed),
    style,
  });
}

/* Does the player notice `move`? `after` is the position the move
   leads to, so its key, whether it gives check and what it captured
   are known. Two independent 10-bit draws come from one hash, and
   each kind of move gets its own number of looks:
     check    one look, at the check vision (even if it also captures)
     capture  two looks at the vision: a second chance
     quiet    one look at the vision */
function seesMove(after: Position, skill: Skill, move: Move): boolean {
  const hash = mix32(after.key ^ Math.imul(move, GOLDEN) ^ skill.seedKey);
  const firstLook = (hash >>> 20) & 1023;
  const secondLook = (hash >>> 8) & 1023;
  const capture = after.capturedPiece !== EMPTY || moveType(move) === FLAG_EP;
  if (inCheck(after)) return firstLook < skill.checkVision;
  if (capture) return firstLook < skill.vision || secondLook < skill.vision;
  return firstLook < skill.vision;
}

/* The root moves the player overlooks. If it would overlook them all,
   it sees them all: a move has to be played. */
function overlookedRootMoves(
  pos: Position, skill: Skill, rootMoves: Pv,
): Move[] {
  const unseen = rootMoves.filter((move) =>
    !seesMove(makeLegalMove(pos, move), skill, move));
  return unseen.length === rootMoves.length ? [] : unseen;
}

/* Level 1: a random legal move from `moves`, unless one mates on the
   spot. */
function mateOrRandomMove(pos: Position, skill: Skill, moves: Pv): Move {
  return moves.find((move) => givesMate(pos, move)) ??
    moves[mix32(pos.key ^ skill.seedKey) % moves.length];
}

/* Does the legal `move` checkmate? */
function givesMate(pos: Position, move: Move): boolean {
  const after = makeLegalMove(pos, move);
  return legalMoves(after).length === 0 && inCheck(after);
}

/* A 32-bit integer hash finaliser (two multiply-xorshift rounds).
   Returns an unsigned 32-bit number. */
function mix32(x: number): number {
  const a = Math.imul(x ^ (x >>> 16), MIX_MULTIPLIER);
  const b = Math.imul(a ^ (a >>> 16), MIX_MULTIPLIER);
  return (b ^ (b >>> 16)) >>> 0;
}

/* ================================================================
   S3  EVALUATION
   ================================================================

   A deliberately naive evaluation: material plus piece-square
   tables, tapered between a middlegame and an endgame set by the
   amount of material left. The tables are not hand-tuned numbers
   but small formulas that say what every beginner is taught:
   knights and bishops like the centre, pawns like to advance,
   rooks like the seventh rank, the king hides in the middlegame
   and comes out in the endgame.

   evaluate(pos) simply walks the board and adds up material and
   placement. (Real engines keep these sums up to date as each move
   is made, which is faster but spreads the evaluation over more
   than one function.) The skill level never touches it.
*/

/** Piece-square bonuses, by piece * 64 + index64(sq). */
type PsqTable = Int16Array;

const MG_VALUE: readonly number[] = [0, 100, 320, 330, 500, 900, 0];
const EG_VALUE: readonly number[] = [0, 120, 320, 330, 520, 920, 0];
/* Each piece type's share of the game phase. Summed over the board:
   24 (PHASE_MAX) at the start, 0 when only kings and pawns remain. */
const PHASE_WEIGHT: readonly number[] = [0, 0, 1, 1, 2, 4, 0];
const PHASE_MAX = 24;

/* Bonus for a white piece of `pieceType` on file f, rank r (0 = rank
   1), as [middlegame, endgame]. `centre` runs from 0 on the rim to 3
   on the four centre squares. */
function psqBonus(
  pieceType: PieceType, f: File, r: Rank,
): readonly [mg: Score, eg: Score] {
  const fromCentre = Math.max(Math.abs(2 * f - 7), Math.abs(2 * r - 7));
  const centre = 3 - Math.floor((fromCentre - 1) / 2);
  const undeveloped = r === 0 ? -10 : 0;
  switch (pieceType) {
    case PAWN: {
      const centrePawn = (f === 3 || f === 4) && (r === 3 || r === 4);
      return [(r - 1) * 3 + (centrePawn ? 15 : 0), (r - 1) * 12];
    }
    case KNIGHT: return [centre * 12 - 24 + undeveloped, centre * 12 - 24];
    case BISHOP: return [centre * 6 - 12 + undeveloped, centre * 6 - 12];
    case ROOK: {
      const seventh = r === 6 ? 15 : 0;
      return [(f === 3 || f === 4 ? 5 : 0) + seventh, seventh];
    }
    case QUEEN: return [centre * 3 - 6, centre * 5 - 10];
    case KING:
    default: {
      const shelter = f <= 2 || f >= 5 ? 20 : -10;
      return [-Math.min(r, 3) * 25 + shelter, centre * 15 - 30];
    }
  }
}

/* psqBonus() for every piece and square, looked up as
   [piece * 64 + index64(sq)] and signed by colour: white as is,
   black mirrored and negated. */
function pieceSquareTables(): readonly [mg: PsqTable, eg: PsqTable] {
  const mgTable = new Int16Array(16 * 64), egTable = new Int16Array(16 * 64);
  for (let pieceType = PAWN; pieceType <= KING; pieceType++) {
    for (const sq of SQUARES) {
      const [mg, eg] = psqBonus(pieceType, fileOf(sq), rankOf(sq));
      const white = makePiece(pieceType, WHITE) * 64 + index64(sq);
      const black = makePiece(pieceType, BLACK) * 64 + index64(flipRank(sq));
      mgTable[white] = mg;
      egTable[white] = eg;
      mgTable[black] = -mg;
      egTable[black] = -eg;
    }
  }
  return [mgTable, egTable];
}

const [PSQ_MG, PSQ_EG] = pieceSquareTables();

/* Static evaluation of `pos`, in centipawns for the side to move:
   material and placement, tapered from the middlegame sum to the
   endgame sum as material (the phase) leaves the board. */
function evaluate(pos: Position): Score {
  const board = pos.board;
  let mg = 0, eg = 0, phase = 0; // mg and eg are white minus black
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    const pieceType = typeOf(piece), sign = colourOf(piece) === WHITE ? 1 : -1;
    const at = piece * 64 + index64(sq);
    mg += sign * MG_VALUE[pieceType] + PSQ_MG[at];
    eg += sign * EG_VALUE[pieceType] + PSQ_EG[at];
    phase += PHASE_WEIGHT[pieceType];
  }
  const tapered = Math.min(phase, PHASE_MAX);
  const score =
    Math.trunc((mg * tapered + eg * (PHASE_MAX - tapered)) / PHASE_MAX);
  return pos.sideToMove === WHITE ? score : -score;
}

/** constrictorBonus()'s `side` when the style counts for both colours. */
const BOTH = 2;
const COLOURS = [WHITE, BLACK] as const;

const constricts = (style: Style): boolean =>
  style.space !== 0 || style.restrict !== 0 || style.pawnAdvance !== 0 ||
  style.wedge !== 0 || style.lock !== 0 || style.storm !== 0 ||
  style.outpost !== 0 || style.trapped !== 0 || style.worstPiece !== 0 ||
  style.pawnThreat !== 0 || style.kingZone !== 0;

/* What the style adds to evaluate(), in centipawns for the side to
   move: the pawn, outpost and grip terms and the guard, for both
   colours or, when style.oneSided is 1, for `engineSide` only. They
   taper with the phase, as evaluate()'s middlegame sum does. */
function constrictorBonus(
  pos: Position, style: Style, engineSide: Colour,
): Score {
  const side = style.oneSided === 0 ? BOTH : engineSide;
  const board = pos.board;
  // gripOf() fills the scratch attack maps that pawnSafe() reads below.
  const grip = constricts(style) ? gripOf(board, pos.kingSq) : null;
  let mg = 0, phase = 0;         // mg is white minus black
  const material = [0, 0];       // each colour's middlegame material
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    const pieceType = typeOf(piece), colour = colourOf(piece);
    const sign = colour === WHITE ? 1 : -1;
    const styled = side === BOTH || colour === side;
    material[colour] += MG_VALUE[pieceType];
    phase += PHASE_WEIGHT[pieceType];
    if (pieceType === PAWN && grip !== null && styled) {
      mg += sign * pawnStyle(pos, sq, colour, style);
    }
    if ((pieceType === KNIGHT || pieceType === BISHOP) && grip !== null &&
        styled && isOutpost(board, sq, colour)) {
      mg += sign * style.outpost;
    }
  }
  if (grip !== null) mg += constriction(grip, style, side);
  for (const colour of COLOURS) {
    const behind = material[opponent(colour)] - material[colour];
    const styled = side === BOTH || colour === side;
    if (style.guard !== 0 && behind > 0 && styled) {
      const sign = colour === WHITE ? 1 : -1;
      mg -= sign * Math.trunc(behind * style.guard / 1000);
    }
  }
  const tapered = Math.min(phase, PHASE_MAX);
  const score = Math.trunc(mg * tapered / PHASE_MAX);
  return pos.sideToMove === WHITE ? score : -score;
}

/* ---- Constriction ------------------------------------------------ */

/* Scratch maps for gripOf(), cleared on every call: the squares each
   colour's pawns attack, and those its pawns, knights, bishops and
   rooks attack (stable: not the queen or king, which are easily
   chased). They live at module level so that the evaluation, run at
   every leaf, allocates nothing; nothing outside gripOf() and the
   callers reading its result straight away looks at them. */
const PAWN_ATTACKS = [new Uint8Array(BOARD_SIZE), new Uint8Array(BOARD_SIZE)];
const STABLE_ATTACKS =
  [new Uint8Array(BOARD_SIZE), new Uint8Array(BOARD_SIZE)];
// How many of each colour's men (king and queen too) attack each square.
const ATTACK_COUNTS = [new Uint8Array(BOARD_SIZE), new Uint8Array(BOARD_SIZE)];
const PIECE_SQUARES = new Int16Array(32);

/** What the constrictor style measures on a board, indexed by colour. */
interface Grip {
  /** squares in the enemy half attacked stably and covered by no enemy
      pawn: style-constrictor.py's measure without queen and king */
  readonly space: readonly number[];
  /** knight, bishop, rook and queen moves to empty or enemy squares
      that no enemy pawn attacks */
  readonly safeMoves: readonly number[];
  /** knights, bishops and queens off their first rank with at most
      one safe move */
  readonly trapped: readonly number[];
  /** fewest safe moves of any such piece (NOT_SMOTHERED if none) */
  readonly fewest: readonly number[];
  /** enemy knights, bishops, rooks and queens this colour's pawns
      attack */
  readonly pawnThreats: readonly number[];
  /** squares around the enemy king this colour attacks stably, no
      enemy pawn covering */
  readonly kingZone: readonly number[];
}

/** Grip.fewest when no piece is in reach of the worstPiece term. */
const NOT_SMOTHERED = 4;

/* The grip each side has on `board`, in two passes: pawns first (their
   attacks decide which squares are safe), then one walk along each
   piece's moves that marks its attacks and counts its safe moves. */
function gripOf(board: Board, kingSq: KingSquares): Grip {
  for (const map of PAWN_ATTACKS) map.fill(0);
  for (const map of STABLE_ATTACKS) map.fill(0);
  for (const map of ATTACK_COUNTS) map.fill(0);
  let count = 0;
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    if (typeOf(piece) !== PAWN) { PIECE_SQUARES[count++] = sq; continue; }
    const colour = colourOf(piece);
    for (const offset of PAWN_CAPTURE_OFFSETS[colour]) {
      const to = sq + offset;
      if (onBoard(to)) {
        PAWN_ATTACKS[colour][to] = 1;
        STABLE_ATTACKS[colour][to] = 1;
        ATTACK_COUNTS[colour][to]++;
      }
    }
  }
  const safeMoves = [0, 0], trapped = [0, 0];
  const fewest = [NOT_SMOTHERED, NOT_SMOTHERED];
  const pawnThreats = [0, 0];
  for (let i = 0; i < count; i++) {
    const sq = PIECE_SQUARES[i], piece = board[sq];
    const pieceType = typeOf(piece), colour = colourOf(piece);
    const counts = ATTACK_COUNTS[colour];
    if (pieceType === KING) {
      for (const offset of PIECE_OFFSETS[KING])
        if (onBoard(sq + offset)) counts[sq + offset]++;
      continue;
    }
    const enemyPawns = PAWN_ATTACKS[opponent(colour)];
    const stable = STABLE_ATTACKS[colour];
    if (enemyPawns[sq] === 1) pawnThreats[opponent(colour)]++;
    const marks = pieceType !== QUEEN, slides = isSlider(pieceType);
    let mine = 0;
    for (const offset of PIECE_OFFSETS[pieceType]) {
      for (let to = sq + offset; onBoard(to); to += offset) {
        const occupant = board[to];
        if (marks) stable[to] = 1;
        counts[to]++;
        if (occupant !== EMPTY && colourOf(occupant) === colour) break;
        if (enemyPawns[to] === 0) mine++;
        if (occupant !== EMPTY || !slides) break;
      }
    }
    safeMoves[colour] += mine;
    const home = colour === WHITE ? 0 : 7;
    if (pieceType !== ROOK && rankOf(sq) !== home) {
      if (mine <= 1) trapped[colour]++;
      fewest[colour] = Math.min(fewest[colour], mine);
    }
  }
  const kingZone = [0, 0];
  for (const colour of COLOURS) {
    const them = opponent(colour), king = kingSq[them];
    for (const offset of PIECE_OFFSETS[KING]) {
      const to = king + offset;
      if (onBoard(to) && STABLE_ATTACKS[colour][to] === 1 &&
          PAWN_ATTACKS[them][to] === 0) {
        kingZone[colour]++;
      }
    }
  }
  let white = 0, black = 0;
  for (const sq of SQUARES) {
    if (rankOf(sq) >= 4) {
      if (STABLE_ATTACKS[WHITE][sq] === 1 && PAWN_ATTACKS[BLACK][sq] === 0)
        white++;
    } else if (STABLE_ATTACKS[BLACK][sq] === 1 &&
               PAWN_ATTACKS[WHITE][sq] === 0) {
      black++;
    }
  }
  return {
    space: [white, black], safeMoves, trapped, fewest, pawnThreats, kingZone,
  };
}

/* Is `colour`'s pawn on `sq` safe, by the maps gripOf() last filled:
   defended by a pawn, or attacked by no enemy pawn and by no more
   enemy men than defend it? */
function pawnSafe(sq: Square, colour: Colour): boolean {
  if (PAWN_ATTACKS[colour][sq] === 1) return true;
  const them = opponent(colour);
  return PAWN_ATTACKS[them][sq] === 0 &&
    ATTACK_COUNTS[them][sq] <= ATTACK_COUNTS[colour][sq];
}

/* Which wing `sq` is on: 0 for files a-c, 1 for f-h, NO_WING between. */
const NO_WING = -1;
const wingOf = (sq: Square): number =>
  fileOf(sq) <= 2 ? 0 : fileOf(sq) >= 5 ? 1 : NO_WING;

/* The style's middlegame bonus for `colour`'s pawn on `sq` (see Style:
   pawnAdvance, wedge, lock, storm), or nothing if the pawn is not
   safe, so pawns are never given away for it. Reads gripOf()'s maps. */
function pawnStyle(
  pos: Position, sq: Square, colour: Colour, style: Style,
): Score {
  if (!pawnSafe(sq, colour)) return 0;
  const them = opponent(colour);
  const advanced = colour === WHITE ? rankOf(sq) - 1 : 6 - rankOf(sq);
  const central = fileOf(sq) >= 2 && fileOf(sq) <= 5;
  const ahead = sq + (colour === WHITE ? 16 : -16);
  const wing = wingOf(pos.kingSq[them]);
  const storming =
    style.storm !== 0 && wing !== NO_WING && wingOf(sq) === wing;
  const ownKingThere = wingOf(pos.kingSq[colour]) === wing;
  return (central ? advanced * style.pawnAdvance : 0) +
    (advanced >= 3 && PAWN_ATTACKS[colour][sq] === 1 ? style.wedge : 0) +
    (advanced >= 3 && pos.board[ahead] === makePiece(PAWN, them)
      ? style.lock : 0) +
    (storming
      ? Math.trunc(advanced * style.storm / (ownKingThere ? 2 : 1)) : 0);
}

/* Is `colour`'s piece on `sq` an outpost: in the enemy half, defended
   by a pawn (by gripOf()'s maps), and on no square an enemy pawn on a
   neighbouring file could ever advance to attack? */
function isOutpost(board: Board, sq: Square, colour: Colour): boolean {
  const rank = rankOf(sq), file = fileOf(sq);
  if ((colour === WHITE ? rank < 4 : rank > 3) ||
      PAWN_ATTACKS[colour][sq] === 0) return false;
  const enemyPawn = makePiece(PAWN, opponent(colour));
  const step = colour === WHITE ? 1 : -1;
  for (let df = -1; df <= 1; df += 2) {
    const f = file + df;
    if (f < 0 || f > 7) continue;
    for (let r = rank + step; r >= 0 && r <= 7; r += step) {
      if (board[makeSquare(f, r)] === enemyPawn) return false;
    }
  }
  return true;
}

/* The constrictor style's middlegame piece terms, white minus black:
   space, the enemy pieces' safe moves (restrict), trapped and
   smothered enemy pieces, pawn threats and king-zone control. `grip`
   is gripOf() of the position, just computed. */
function constriction(
  grip: Grip, style: Style, side: Colour | typeof BOTH = BOTH,
): Score {
  // One-sided: reward only the engine's own grip, never fear the opponent's.
  if (side !== BOTH)
    return (side === WHITE ? 1 : -1) * gripScore(grip, style, side);
  return gripScore(grip, style, WHITE) - gripScore(grip, style, BLACK);
}

/* `colour`'s grip on the opponent, by the constrictor style's weights. */
function gripScore(grip: Grip, style: Style, colour: Colour): Score {
  const them = opponent(colour);
  return grip.space[colour] * style.space -
    grip.safeMoves[them] * style.restrict +
    grip.trapped[them] * style.trapped +
    (NOT_SMOTHERED - grip.fewest[them]) * style.worstPiece +
    grip.pawnThreats[colour] * style.pawnThreat +
    grip.kingZone[colour] * style.kingZone;
}

/* ================================================================
   S4  CHESS RULES AND POSITION
   ================================================================

   This section owns movement, king safety, castling, promotion,
   en passant and draw detection, with FEN and UCI move notation
   alongside the position they describe. Evaluation and search
   policy live outside it.

   A position is a value: once made, it never changes. makeMove()
   does not alter the position it is given; it returns a new one
   (copy/make rather than make/unmake), or null if the move would
   leave the mover's king in check. Each position links to the one
   before it (`previous`), which is all that repetition detection
   needs.

   Position contract (what search needs to know):
   - generateMoves(pos) returns a new array of packed pseudo-legal
     moves; legalMoves(pos) keeps the ones makeMove() accepts.
   - makeMove(pos, move) accepts one of those moves, not arbitrary
     packed input. It returns the position after the move, with the
     opponent to move, or null if our king would be left in check.

   Castling rights are four bits, one per Right: 0 = white kingside,
   1 = white queenside, 2 = black kingside, 3 = black queenside. For
   each right we remember the rook's square (Chess960 rooks can start
   on any file), and castlingRightsMask[sq] holds the rights that
   survive a piece moving from or to that square. Both are fixed for
   a whole game, so all of its positions share one `castle` object.

   The fields of a position:
     board           a Piece per Square (BOARD_SIZE entries)
     kingSq          [white king's square, black king's square]
     pieceCount      how many of each Piece (16 entries)
     sideToMove      the colour to move
     castlingRights  the castling rights still held, four bits
     castle          { castlingRookSquare, castlingRightsMask }
     epSquare        en passant target square, or NO_SQUARE
     halfmoveClock   plies since the last capture or pawn move
     key             Zobrist key (see zobristKeys)
     gamePly         plies played since the FEN was loaded
     capturedPiece   the piece the last move took from its destination
                     square (EMPTY if none, and for en passant)
     previous        the position before the last move, or null
*/

/** A Piece per Square, BOARD_SIZE entries. */
type Board = Int8Array;
/** How many of each Piece, 16 entries. */
type PieceCounts = Int8Array;
type KingSquares = readonly [Square, Square];
/** A 32-bit Zobrist key. */
type Key = number;
/** One castling right, 0..3, and a 4-bit set of them. */
type Right = number;
type Rights = number;

/** The castling geometry of one game, shared by all its positions. */
interface Castle {
  readonly castlingRookSquare: Int32Array;  // by Right
  readonly castlingRightsMask: Int8Array;   // Rights per Square
}

interface Position {
  readonly board: Board;
  readonly kingSq: KingSquares;
  readonly pieceCount: PieceCounts;
  readonly sideToMove: Colour;
  readonly castlingRights: Rights;
  readonly castle: Castle;
  readonly epSquare: Square;
  readonly halfmoveClock: number;
  readonly key: Key;
  readonly gamePly: number;
  readonly capturedPiece: Piece;
  readonly previous: Position | null;
}

/* The kingside or queenside castling Right of `colour`. */
function castlingRight(colour: Colour, kingside: boolean): Right {
  return colour * 2 + (kingside ? 0 : 1);
}
/* Is `right` among `rights`? */
function hasRight(rights: Rights, right: Right): boolean {
  return ((rights >> right) & 1) !== 0;
}
/* Is `right` a kingside right? */
function isKingside(right: Right): boolean {
  return right % 2 === 0;
}

// Where king and rook land, by Right: g1 c1 g8 c8, f1 d1 f8 d8.
const CASTLE_KING_TO: readonly Square[] =
  [makeSquare(6, 0), makeSquare(2, 0), makeSquare(6, 7), makeSquare(2, 7)];
const CASTLE_ROOK_TO: readonly Square[] =
  [makeSquare(5, 0), makeSquare(3, 0), makeSquare(5, 7), makeSquare(3, 7)];

/* The scratch copy of a position that makeMove() turns into the next
   one. Its board, piece counts, king squares and key change together:
   lift() and put() keep them in step. */
class Draft {
  readonly board: Board;
  readonly pieceCount: PieceCounts;
  readonly kingSq: [Square, Square];
  key: Key;

  /* A copy of `pos`: its board, piece counts, king squares and key. */
  constructor(pos: Position) {
    this.board = pos.board.slice();
    this.pieceCount = pos.pieceCount.slice();
    this.kingSq = [pos.kingSq[0], pos.kingSq[1]];
    this.key = pos.key;
  }

  /* Take the piece off square `sq` and return it. */
  lift(sq: Square): Piece {
    const piece = this.board[sq];
    this.board[sq] = EMPTY;
    this.pieceCount[piece]--;
    this.key ^= zobPiece[piece * 64 + index64(sq)];
    return piece;
  }

  /* Put `piece` on the empty square `sq`. */
  put(sq: Square, piece: Piece): void {
    this.board[sq] = piece;
    this.pieceCount[piece]++;
    this.key ^= zobPiece[piece * 64 + index64(sq)];
    if (typeOf(piece) === KING) this.kingSq[colourOf(piece)] = sq;
  }
}

/* The position after `move`, or null if the move leaves our king in
   check. `pos` itself is not changed. Movement rules are the
   generator's responsibility, not validated here. */
function makeMove(pos: Position, move: Move): Position | null {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move), type = moveType(move);
  const us = pos.sideToMove, them = opponent(us);

  const draft = new Draft(pos);
  draft.key ^= zobSide;
  if (pos.epSquare !== NO_SQUARE) draft.key ^= zobEp[fileOf(pos.epSquare)];
  let epSquare = NO_SQUARE, capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  if (type === FLAG_CASTLE) {
    const right = castlingRight(us, to > from);
    const king = draft.lift(from), rook = draft.lift(to);
    draft.put(CASTLE_KING_TO[right], king);
    draft.put(CASTLE_ROOK_TO[right], rook);
  } else {
    if (draft.board[to] !== EMPTY) {
      capturedPiece = draft.lift(to);
      halfmoveClock = 0;
    }
    const piece = draft.lift(from);
    draft.put(to, promotion !== 0 ? makePiece(promotion, us) : piece);
    if (typeOf(piece) === PAWN) {
      halfmoveClock = 0;
      if (type === FLAG_EP) draft.lift(to - PAWN_STEP[us]);
      else if (Math.abs(rankOf(to) - rankOf(from)) === 2) {
        epSquare = from + PAWN_STEP[us];
        draft.key ^= zobEp[fileOf(epSquare)];
      }
    }
  }

  if (isSquareAttacked(draft.board, draft.kingSq[us], them)) return null;

  const mask = pos.castle.castlingRightsMask;
  const castlingRights = pos.castlingRights & mask[from] & mask[to];
  draft.key ^= zobCastle[pos.castlingRights] ^ zobCastle[castlingRights];
  return {
    board: draft.board, kingSq: draft.kingSq, pieceCount: draft.pieceCount,
    sideToMove: them, castlingRights, castle: pos.castle, epSquare,
    halfmoveClock, key: draft.key, gamePly: pos.gamePly + 1, capturedPiece,
    previous: pos,
  };
}

/* makeMove() for a move the caller already knows is legal. */
function makeLegalMove(pos: Position, move: Move): Position {
  const next = makeMove(pos, move);
  if (next === null) throw new Error("illegal move " + move);
  return next;
}

/* Is the side to move in check? */
function inCheck(pos: Position): boolean {
  const us = pos.sideToMove;
  return isSquareAttacked(pos.board, pos.kingSq[us], opponent(us));
}

/* Draw by the fifty-move rule, by repetition (once is enough inside
   the search), or by insufficient material (bare kings, or a single
   minor piece). Repetitions are looked for among earlier positions
   with the same side to move, 2, 4, 6... plies back, but not past the
   last capture or pawn move, nor past the first position (gamePly
   plies back). */
function isDraw(pos: Position): boolean {
  if (pos.halfmoveClock >= 100) return true;
  const reach = Math.min(pos.halfmoveClock, pos.gamePly);
  for (let back = 2, earlier = pos; back <= reach; back += 2) {
    earlier = earlier.previous!.previous!;
    if (earlier.key === pos.key) return true;
  }
  const n = pos.pieceCount;
  /* How many pieces of `pieceType` both sides have. */
  function count(pieceType: PieceType): number {
    return n[makePiece(pieceType, WHITE)] + n[makePiece(pieceType, BLACK)];
  }
  const minors = count(KNIGHT) + count(BISHOP);
  return count(PAWN) + count(ROOK) + count(QUEEN) === 0 && minors <= 1;
}

/* ---- FEN ----------------------------------------------------------
   The castling field may be KQkq (standard), file letters as in
   Shredder-FEN (HAha), or a mixture (X-FEN). K/Q mean the outermost
   rook on that side of the king, which covers Chess960 too. */
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/* The words of a line, split at runs of whitespace. */
function words(line: string): string[] {
  return line.trim().split(/\s+/);
}

/* `text` as a whole decimal integer, or `fallback` if it is not one. */
function toInteger(text: string | undefined, fallback: number): number {
  return text !== undefined && /^[+-]?\d+$/.test(text)
    ? Number(text) : fallback;
}

/* A new position from a FEN string, with no earlier positions. */
function parseFen(fen: string): Position {
  const parts = words(fen);
  const board = new Int8Array(BOARD_SIZE), pieceCount = new Int8Array(16);
  const kingSq: [Square, Square] = [0, 0];
  let key = 0;
  let rank = 7, file = 0;
  for (const ch of parts[0]) {
    if (ch === "/") {
      rank--;
      file = 0;
    } else if (ch >= "1" && ch <= "8") {
      file += Number(ch);
    } else {
      const sq = makeSquare(file, rank), piece = PIECE_CHARS.indexOf(ch);
      board[sq] = piece;
      pieceCount[piece]++;
      key ^= zobPiece[piece * 64 + index64(sq)];
      if (typeOf(piece) === KING) kingSq[colourOf(piece)] = sq;
      file++;
    }
  }
  const sideToMove = parts[1] === "b" ? BLACK : WHITE;
  if (sideToMove === BLACK) key ^= zobSide;

  const { castlingRights, castle } =
    castlingFromFen(board, kingSq, parts[2] ?? "-");
  key ^= zobCastle[castlingRights];

  const epField = parts[3] ?? "-";
  const epSquare = epField !== "-" ? parseSquare(epField) : NO_SQUARE;
  if (epSquare !== NO_SQUARE) key ^= zobEp[fileOf(epSquare)];
  return {
    board, kingSq, pieceCount, sideToMove, castlingRights, castle,
    epSquare, halfmoveClock: toInteger(parts[4], 0), key,
    gamePly: 0, capturedPiece: EMPTY, previous: null,
  };
}

/* Interpret the FEN castling field for a loaded board and king
   squares. */
function castlingFromFen(board: Board, kingSq: KingSquares, field: string):
  { castlingRights: Rights; castle: Castle } {
  // The first file, walking from `edge` towards `kingFile`, that holds
  // `rook` on `rank`; -1 if there is none.
  const outermostRook = (
    rank: Rank, rook: Piece, edge: File, kingFile: File,
  ): File => {
    const step = edge < kingFile ? 1 : -1;
    for (let file = edge; file !== kingFile; file += step)
      if (board[makeSquare(file, rank)] === rook) return file;
    return -1;
  };

  let castlingRights = 0;
  const castlingRookSquare = new Int32Array(4).fill(NO_SQUARE);
  const castlingRightsMask = new Int8Array(BOARD_SIZE).fill(15);
  for (const ch of field) {
    if (ch === "-") continue;
    const letter = ch.toUpperCase();
    const colour = ch === letter ? WHITE : BLACK;
    const rank = colour === WHITE ? 0 : 7;
    const rook = makePiece(ROOK, colour);
    const kingFile = fileOf(kingSq[colour]);
    const rookFile = letter === "K" ? outermostRook(rank, rook, 7, kingFile)
      : letter === "Q" ? outermostRook(rank, rook, 0, kingFile)
      : FILE_NAMES.indexOf(letter.toLowerCase());
    if (rookFile < 0 || board[makeSquare(rookFile, rank)] !== rook) continue;
    const right = castlingRight(colour, rookFile > kingFile);
    castlingRights |= 1 << right;
    castlingRookSquare[right] = makeSquare(rookFile, rank);
    castlingRightsMask[makeSquare(rookFile, rank)] &= ~(1 << right);
    castlingRightsMask[kingSq[colour]] &= ~(3 << (colour * 2));
  }
  return { castlingRights, castle: { castlingRookSquare, castlingRightsMask } };
}

/* The FEN string for pos. Castling rights are written as file letters
   only for Chess960 rooks that are not in the corners. */
function toFen(pos: Position, chess960: boolean): string {
  let fen = "";
  for (let rank = 7; rank >= 0; rank--) {
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = pos.board[makeSquare(file, rank)];
      if (piece === EMPTY) empty++;
      else {
        if (empty > 0) fen += empty;
        empty = 0;
        fen += PIECE_CHARS[piece];
      }
    }
    if (empty > 0) fen += empty;
    if (rank > 0) fen += "/";
  }
  let rights = "";
  for (let right = 0; right < 4; right++) {
    if (!hasRight(pos.castlingRights, right)) continue;
    const file = fileOf(pos.castle.castlingRookSquare[right]);
    const standard = isKingside(right) ? file === 7 : file === 0;
    const ch = chess960 && !standard ? FILE_NAMES[file]
      : isKingside(right) ? "k" : "q";
    rights += right < 2 ? ch.toUpperCase() : ch;
  }
  return `${fen} ${pos.sideToMove === WHITE ? "w" : "b"} ${rights || "-"} ` +
    `${pos.epSquare !== NO_SQUARE ? squareName(pos.epSquare) : "-"} ` +
    `${pos.halfmoveClock} ${1 + Math.floor(pos.gamePly / 2)}`;
}

/* ---- Move notation -------------------------------------------------
   UCI moves are "e2e4", "e7e8q". Castling is "e1g1" in standard chess
   and king-takes-rook ("e1h1") in Chess960. */
function moveToUci(move: Move, chess960: boolean): string {
  const from = fromSq(move);
  const kingColour: Colour = rankOf(from) === 0 ? WHITE : BLACK;
  const to = moveType(move) === FLAG_CASTLE && !chess960
    ? CASTLE_KING_TO[castlingRight(kingColour, toSq(move) > from)]
    : toSq(move);
  const promo = promoType(move);
  const promotion = promo !== 0 ? PIECE_CHARS[makePiece(promo, BLACK)] : "";
  return squareName(from) + squareName(to) + promotion;
}

/* The legal move of pos written as `str`, or NO_MOVE. Castling is
   accepted in either notation. */
function parseMove(pos: Position, str: string, chess960: boolean): Move {
  for (const move of legalMoves(pos)) {
    if (moveToUci(move, chess960) === str) return move;
    const castles = moveType(move) === FLAG_CASTLE;
    if (castles && moveToUci(move, !chess960) === str) return move;
  }
  return NO_MOVE;
}

/* The legal moves of pos, as a new array. */
function legalMoves(pos: Position): Move[] {
  return generateMoves(pos).filter((move) => makeMove(pos, move) !== null);
}

/* ---- Move generation ---------------------------------------------

   Pseudo-legal generation: moves may leave the king in check, and
   makeMove() rejects those. Pieces move by adding an offset to a
   0x88 square; knights and kings step once, sliders keep stepping
   until they hit something or leave the board.
*/

const KNIGHT_OFFSETS: readonly number[] = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_OFFSETS: readonly number[] = [-17, -15, 15, 17];
const ROOK_OFFSETS: readonly number[] = [-16, -1, 1, 16];
const KING_OFFSETS: readonly number[] = [-17, -16, -15, -1, 1, 15, 16, 17];
/** By piece type; pawns are generated separately. */
const PIECE_OFFSETS: readonly (readonly number[])[] = [
  [], [], KNIGHT_OFFSETS, BISHOP_OFFSETS,
  ROOK_OFFSETS, KING_OFFSETS, KING_OFFSETS,
];
/** By colour: the two diagonal steps of a capturing pawn. */
const PAWN_CAPTURE_OFFSETS: readonly (readonly number[])[] =
  [[15, 17], [-17, -15]];
/** Each slider with the rays it moves along (a queen moves along both). */
const SLIDER_RAYS: readonly (readonly [PieceType, readonly number[]])[] =
  [[BISHOP, BISHOP_OFFSETS], [ROOK, ROOK_OFFSETS]];

/* Does `pieceType` keep stepping along its rays: bishop, rook or queen? */
function isSlider(pieceType: PieceType): boolean {
  return pieceType >= BISHOP && pieceType <= QUEEN;
}

/* The pseudo-legal moves of pos for the side to move, as a new array.
   King safety is checked by makeMove().

   Castling (standard and Chess960 alike): every square the king and
   rook pass over or land on must be empty, apart from the two of
   them, and the king may not start in, pass through or end in check.
   All four squares are on one rank, so the squares between them are
   consecutive numbers. */
function generateMoves(pos: Position): Move[] {
  const board = pos.board, moves: Move[] = [];
  const us = pos.sideToMove, them = opponent(us);
  const up = PAWN_STEP[us];
  const startRank = us === WHITE ? 1 : 6;
  const promoRank = us === WHITE ? 7 : 0;
  // A pawn move, or its four promotions on the last rank.
  function pawnMove(from: Square, to: Square, type: MoveType): void {
    if (rankOf(to) === promoRank) {
      for (let promo = QUEEN; promo >= KNIGHT; promo--)
        moves.push(encodeMove(from, to, promo, 0));
    } else moves.push(encodeMove(from, to, 0, type));
  }

  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY || colourOf(piece) !== us) continue;
    const pieceType = typeOf(piece);

    if (pieceType === PAWN) {
      const push = sq + up;
      if (board[push] === EMPTY) {
        pawnMove(sq, push, 0);
        if (rankOf(sq) === startRank && board[push + up] === EMPTY)
          pawnMove(sq, push + up, 0);
      }
      for (const offset of PAWN_CAPTURE_OFFSETS[us]) {
        const to = sq + offset;
        if (!onBoard(to)) continue;
        const occupant = board[to];
        if (occupant !== EMPTY && colourOf(occupant) === them)
          pawnMove(sq, to, 0);
        else if (to === pos.epSquare) pawnMove(sq, to, FLAG_EP);
      }
      continue;
    }

    const slides = isSlider(pieceType);
    for (const offset of PIECE_OFFSETS[pieceType]) {
      for (let to = sq + offset; onBoard(to); to += offset) {
        const occupant = board[to];
        if (occupant === EMPTY) moves.push(encodeMove(sq, to, 0, 0));
        else {
          if (colourOf(occupant) === them) moves.push(encodeMove(sq, to, 0, 0));
          break;
        }
        if (!slides) break;
      }
    }
  }

  for (const right of [castlingRight(us, true), castlingRight(us, false)]) {
    if (!hasRight(pos.castlingRights, right)) continue;
    const kFrom = pos.kingSq[us], rFrom = pos.castle.castlingRookSquare[right];
    const kTo = CASTLE_KING_TO[right], rTo = CASTLE_ROOK_TO[right];
    const lo = Math.min(kFrom, kTo, rFrom, rTo);
    const hi = Math.max(kFrom, kTo, rFrom, rTo);
    let ok = true;
    for (let sq = lo; sq <= hi && ok; sq++) {
      if (sq !== kFrom && sq !== rFrom && board[sq] !== EMPTY) ok = false;
    }
    const step = kTo > kFrom ? 1 : -1;
    for (let sq = kFrom; ok && sq !== kTo + step; sq += step) {
      if (isSquareAttacked(board, sq, them)) ok = false;
    }
    if (ok) moves.push(encodeMove(kFrom, rFrom, 0, FLAG_CASTLE));
  }
  return moves;
}

/* ---- Attacks -----------------------------------------------------

   Is square `sq` of `board` attacked by colour `by`? We look outward
   from it: is there a pawn/knight/king of that colour at the right
   offset, and along each ray, is the first piece we meet a slider
   that moves this way (or a queen)? Only the board matters, so
   makeMove() can ask before it has made a whole position.
*/
function isSquareAttacked(board: Board, sq: Square, by: Colour): boolean {
  const pawn = makePiece(PAWN, by), knight = makePiece(KNIGHT, by);
  const king = makePiece(KING, by), queen = makePiece(QUEEN, by);
  for (const offset of PAWN_CAPTURE_OFFSETS[by]) {
    const from = sq - offset;
    if (onBoard(from) && board[from] === pawn) return true;
  }
  for (const offset of KNIGHT_OFFSETS) {
    if (onBoard(sq + offset) && board[sq + offset] === knight) return true;
  }
  for (const offset of KING_OFFSETS) {
    if (onBoard(sq + offset) && board[sq + offset] === king) return true;
  }
  for (const [slider, offsets] of SLIDER_RAYS) {
    const attacker = makePiece(slider, by);
    for (const offset of offsets) {
      for (let from = sq + offset; onBoard(from); from += offset) {
        const piece = board[from];
        if (piece === EMPTY) continue;
        if (piece === attacker || piece === queen) return true;
        break;
      }
    }
  }
  return false;
}

/* ================================================================
   S5  ZOBRIST HASHING
   ================================================================

   Each (piece, square), each castling-rights set, each en passant
   file and the side to move gets a random 32-bit number. The
   position's key is the XOR of the numbers for everything in it, so
   it can be updated incrementally: XOR a piece's number in when it
   arrives on a square, and XOR it again (out) when it leaves. Two
   equal positions always have equal keys. The key is used to detect
   repetitions and to seed the skill levels' choices; a
   transposition table would be its third customer, and would want
   64 bits.

   The numbers come from a fixed-seed xorshift generator, so every
   machine gets the same keys (and so the same skill-level choices).
   They are drawn in a fixed order: 16 * 64 piece-square numbers (by
   piece * 64 + index64(sq)), 16 castling, 8 en passant, then the side.

   JavaScript's bitwise operators work on signed 32-bit integers, so
   a key is held as one (the same 32 bits as an unsigned key).
*/

/* The next state of a 32-bit xorshift generator. */
function xorshift32(x: number): number {
  const a = x ^ (x << 13);
  const b = a ^ (a >>> 17);
  return (b ^ (b << 5)) | 0;
}

/* The Zobrist numbers drawn from a xorshift32 generator started at
   `seed`, in the order described above. */
function zobristKeys(seed: number) {
  const draws = new Int32Array(16 * 64 + 16 + 8 + 1);
  for (let i = 0, state = seed; i < draws.length; i++) {
    state = xorshift32(state);
    draws[i] = state;
  }
  return {
    zobPiece: draws.subarray(0, 1024),
    zobCastle: draws.subarray(1024, 1040),
    zobEp: draws.subarray(1040, 1048),
    zobSide: draws[1048],
  };
}

const { zobPiece, zobCastle, zobEp, zobSide } = zobristKeys(ZOBRIST_SEED);

/* ================================================================
   S6  UCI
   ================================================================

   The Universal Chess Interface: a GUI (or a match manager such as
   cutechess or OpenBench) writes commands on one line each, and we
   answer in kind.

   Everything the engine remembers between commands is one session
   value: { pos, skill, chess960 }. uciCommand(session, line, io)
   handles one line and returns the session for the next one. `io`
   is how it talks to the world: { out(line), now(), shouldStop() }.
   The I/O code at the end of the file wires it to stdin/stdout in
   Bun or to postMessage in a browser Web Worker.
*/

/** Everything the engine remembers between UCI commands. */
interface Session {
  readonly pos: Position;
  readonly skill: Skill;
  readonly chess960: boolean;
}

/** How uciCommand talks to the world: output, a clock and a stop request. */
interface Io {
  out(line: string): void;
  now(): Millis;
  shouldStop(): boolean;
}

const GO_NUMBERS = [
  "wtime", "btime", "winc", "binc",
  "movestogo", "depth", "nodes", "movetime",
] as const;
type GoNumber = typeof GO_NUMBERS[number];
/** A parsed "go" command: whichever of the numbers it gave, plus infinite. */
type Go =
  { readonly [K in GoNumber]?: number } & { readonly infinite?: boolean };
/* Is `word` one of the numbered fields of a "go" command? */
function isGoNumber(word: string): word is GoNumber {
  return (GO_NUMBERS as readonly string[]).includes(word);
}

/* The session a fresh engine starts in: the starting position, at
   SKILL_MAX, not Chess960. */
function newSession(): Session {
  return {
    pos: parseFen(START_FEN),
    skill: skillFor(SKILL_MAX, 0),
    chess960: false,
  };
}

/* Carry out one UCI command, and return the session it leaves.
   "stop" is left to the I/O layer, which handles it while searching;
   "quit" is echoed back so the I/O layer knows the queue is drained.
   Unknown commands are ignored. */
function uciCommand(session: Session, line: string, io: Io): Session {
  const tokens = words(line);
  const { pos, chess960 } = session;
  switch (tokens[0]) {
    case "uci":
      identify(io);
      return session;
    case "setoption":
      return setOption(session, tokens);
    case "isready":
      io.out("readyok");
      return session;
    case "ucinewgame":
      return { ...session, pos: parseFen(START_FEN) };
    case "position": {
      const args = tokens.slice(1).join(" ");
      return { ...session, pos: parsePosition(args, chess960) };
    }
    case "go":
      go(session, tokens, io);
      return session;
    case "stop":
      return session;
    case "quit":
      io.out("quit");
      return session;
    case "bench":
      bench(toInteger(tokens[1], BENCH_DEPTH), io);
      return session;
    case "perft":
      perftDivide(pos, toInteger(tokens[1], 4), chess960, io);
      return session;
    case "d":
      printBoard(pos, chess960, io.out);
      return session;
    case "eval":
      io.out(`eval ${evaluate(pos)} (side to move)`);
      return session;
    default:
      return session;
  }
}

/* Answer "uci": the engine's name and author, then its options:
     Hash          accepted, no effect: there is no transposition table
     Threads       accepted for OpenBench; always single-threaded
     UCI_Chess960  castling is written king-takes-rook
     Skill_Level   1 = random mover, SKILL_MAX = strongest
     Skill_Seed    which deterministic opponent; 0 = built-in
     Constrictor_* the style's weights (Style), for tuning */
function identify(io: Io): void {
  io.out("id name Pedagog Constrictor");
  io.out("id author Oge Nnadi");
  io.out("option name Hash type spin default 16 min 1 max 1024");
  io.out("option name Threads type spin default 1 min 1 max 1");
  io.out("option name UCI_Chess960 type check default false");
  io.out("option name Skill_Level type spin" +
    ` default ${SKILL_MAX} min 1 max ${SKILL_MAX}`);
  io.out("option name Skill_Seed type spin default 0 min 0 max 2147483647");
  for (const [name, key] of STYLE_OPTIONS)
    io.out(`option name ${name} type spin` +
      ` default ${DEFAULT_STYLE[key]} min 0 max 500`);
  io.out("uciok");
}

/* The UCI names of the style's weights. */
const STYLE_OPTIONS: readonly (readonly [string, keyof Style])[] = [
  ["Constrictor_Space", "space"],
  ["Constrictor_PawnAdvance", "pawnAdvance"],
  ["Constrictor_Wedge", "wedge"],
  ["Constrictor_Restrict", "restrict"],
  ["Constrictor_Lock", "lock"],
  ["Constrictor_OneSided", "oneSided"],
  ["Constrictor_Storm", "storm"],
  ["Constrictor_Outpost", "outpost"],
  ["Constrictor_Guard", "guard"],
  ["Constrictor_Trapped", "trapped"],
  ["Constrictor_WorstPiece", "worstPiece"],
  ["Constrictor_PawnThreat", "pawnThreat"],
  ["Constrictor_KingZone", "kingZone"],
];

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
    return { ...session, skill: skillFor(level, skill.seed, skill.style) };
  }
  if (name === "skill_seed") {
    const seed = toInteger(value, 0);
    return { ...session, skill: skillFor(skill.level, seed, skill.style) };
  }
  const styleOption = STYLE_OPTIONS.find(([n]) => n.toLowerCase() === name);
  if (styleOption) {
    const key = styleOption[1];
    const style = Object.freeze({
      ...skill.style, [key]: toInteger(value, DEFAULT_STYLE[key]),
    });
    return { ...session, skill: skillFor(skill.level, skill.seed, style) };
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

/* A new position from the arguments of a UCI "position" command:
   "startpos" or "fen <FEN>", optionally followed by "moves ...".
   An unknown move is skipped. */
function parsePosition(spec: string, chess960: boolean): Position {
  const tokens = words(spec);
  const movesAt = tokens.indexOf("moves");
  const end = movesAt >= 0 ? movesAt : tokens.length;
  const fen = tokens[0] === "fen" ? tokens.slice(1, end).join(" ") : START_FEN;
  const moves = tokens.slice(end + 1);
  return moves.reduce((pos, str) => {
    const move = parseMove(pos, str, chess960);
    return move !== NO_MOVE ? makeLegalMove(pos, move) : pos;
  }, parseFen(fen));
}

/* The numbers of a "go" command, e.g. { wtime: 60000, winc: 1000 }.
   Unknown words are skipped. */
function parseGo(tokens: readonly string[]): Go {
  let go: Go = {};
  for (let i = 1; i < tokens.length; i++) {
    const word = tokens[i], value = toInteger(tokens[i + 1], NaN);
    if (word === "infinite") go = { ...go, infinite: true };
    else if (isGoNumber(word) && !Number.isNaN(value)) {
      go = { ...go, [word]: value };
      i++;
    }
  }
  return go;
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

/* ---- Perft: count leaf nodes to a depth; the standard way to test a
   move generator. */
function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  let count = 0;
  for (const move of generateMoves(pos)) {
    const next = makeMove(pos, move);
    if (next !== null) count += perft(next, depth - 1);
  }
  return count;
}

/* Print the perft count under each legal move of `pos` to `depth`,
   then the total, the time and the speed. */
function perftDivide(
  pos: Position, depth: number, chess960: boolean, io: Io,
): void {
  const t0 = io.now();
  let total = 0;
  for (const move of legalMoves(pos)) {
    const count = perft(makeLegalMove(pos, move), depth - 1);
    total += count;
    io.out(`${moveToUci(move, chess960)}: ${count}`);
  }
  const ms = Math.max(1, Math.round(io.now() - t0));
  const nps = Math.floor(total * 1000 / ms);
  io.out(`perft ${depth} nodes ${total} time ${ms} nps ${nps}`);
}

/* ---- Bench: a fixed set of positions to a fixed depth, at the top
   level. OpenBench reads the final "N nodes M nps" line and uses
   the node count as a signature of the search. */
const BENCH_DEPTH = 5;
const BENCH_FENS: readonly string[] = [
  START_FEN,
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
  "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
  "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
  "2rq1rk1/pp1bppbp/3p1np1/8/3NP3/1BN1BP2/PPPQ2PP/2KR3R w - - 0 12",
  "8/8/1p1k4/p1p2p2/P1P2P2/1P1K4/8/8 w - - 0 1",
  "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
  "r2q1rk1/ppp2ppp/2n1bn2/2bpp3/3PP3/2P2N2/PP1NBPPP/R1BQ1RK1 b - - 0 9",
  "1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1",
];

/* Search every BENCH_FENS position to `depth` at SKILL_MAX and print
   the node count of each, then the totals OpenBench reads. */
function bench(depth: number, io: Io): void {
  const skill = skillFor(SKILL_MAX, 0);
  let totalNodes = 0, totalMs = 0;
  for (const fen of BENCH_FENS) {
    const pos = parseFen(fen);
    const t0 = io.now();
    const limits = limitsFor({ depth }, pos.sideToMove, SKILL_MAX);
    const { nodes } = think(pos, limits, skill, {
      now: io.now, shouldStop: () => false, onInfo: () => {},
    });
    totalMs += io.now() - t0;
    totalNodes += nodes;
    io.out(`info string ${nodes} nodes  ${fen}`);
  }
  const nps = Math.floor(totalNodes * 1000 / Math.max(1, totalMs));
  io.out(`${totalNodes} nodes ${nps} nps`);
}

/* The "d" command: the board, its FEN, key and evaluation. */
function printBoard(
  pos: Position, chess960: boolean, out: (line: string) => void,
): void {
  for (let rank = 7; rank >= 0; rank--) {
    let row = `${rank + 1} `;
    for (let file = 0; file < 8; file++)
      row += " " + PIECE_CHARS[pos.board[makeSquare(file, rank)]];
    out(row);
  }
  out("   a b c d e f g h");
  out(`fen ${toFen(pos, chess960)}`);
  out(`key ${(pos.key >>> 0).toString(16).padStart(8, "0")}`);
  out(`eval ${evaluate(pos)} (side to move)`);
}

/* ---- Start-up and I/O ---------------------------------------------
   Search is single-threaded, but normal UCI operation uses two
   threads: the main thread reads input and the worker searches.
   In a browser, the page is the main thread (see extra/web/index.html).
   The direct Bun bench command below runs without a worker.

   Search is synchronous: the worker cannot process another message
   until think() returns. A posted "stop" message would therefore
   arrive too late. Instead, the main thread sets a stop flag in a
   SharedArrayBuffer and the worker's shouldStop() polls it during
   search. Atomics.store/load synchronize that shared flag across
   threads; they do not make the search parallel. Ordinary commands
   and results still travel through worker messages.

   Each host below keeps the current session in its own `let session`
   and replaces it with whatever uciCommand() returns. A port to a
   language with threads needs only the first host: a thread that
   searches, and a shared flag the input loop sets. */

// Just enough of the hosts' APIs for the type checker: Bun, a worker
// and the page. (Declarations only; they vanish with the types.)
declare const Bun: { readonly isMainThread: boolean; readonly main: string };
declare const process: {
  readonly argv: readonly string[];
  exit(code: number): never;
};
declare const console: { log(line: string): void } & AsyncIterable<string>;
declare const performance: { now(): number };
declare const WorkerGlobalScope: abstract new () => object;
declare const self: {
  postMessage(message: string): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
};
declare class Worker {
  constructor(url: string);
  postMessage(message: unknown): void;
  onmessage: ((event: { readonly data: string }) => void) | null;
}
declare var Engine: {
  uci(line: string): void;
  setOutput(fn: (line: string) => void): void;
};

const isBun = typeof Bun !== "undefined";
const inWorker = isBun ? !Bun.isMainThread
  : typeof WorkerGlobalScope !== "undefined" &&
    self instanceof WorkerGlobalScope;

/* Start-up, in one of three hosts:
   - Bun's main thread. `bun engine.ts bench [depth]` runs the bench,
     as OpenBench does. Otherwise it reads stdin and passes commands
     to a worker, but answers "stop", "quit" and (while searching)
     "isready" itself, so they work mid-search. When stdin closes,
     the worker finishes its queue, then exits.
   - The worker, which runs uciCommand(). Until the main thread's
     shared stop flag arrives, it uses one of its own that is never
     set, so not shared either: a page that is not cross-origin
     isolated (plain http other than localhost) has no
     SharedArrayBuffer, and the web app stops a search by ending
     the worker instead.
   - Anything else (a browser page): drive it by hand through
     globalThis.Engine. */
if (isBun && Bun.isMainThread) {
  if (process.argv[2] === "bench") {
    const io: Io = {
      out: (line) => console.log(line), now, shouldStop: () => false,
    };
    uciCommand(newSession(), "bench " + (process.argv[3] ?? ""), io);
    process.exit(0);
  }
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(Bun.main);
  worker.postMessage({ stopFlag: flag });
  let searching = false;
  worker.onmessage = (e) => {
    if (e.data === "quit") process.exit(0);
    if (e.data.startsWith("bestmove")) searching = false;
    console.log(e.data);
  };
  (async () => {
    for await (const line of console) {
      const cmd = words(line)[0];
      if (cmd === "quit") { Atomics.store(flag, 0, 1); process.exit(0); }
      else if (cmd === "stop") Atomics.store(flag, 0, 1);
      else if (cmd === "isready" && searching) console.log("readyok");
      else {
        if (cmd === "go") { Atomics.store(flag, 0, 0); searching = true; }
        worker.postMessage(line);
      }
    }
    worker.postMessage("quit");
  })();
} else if (inWorker) {
  let session = newSession();
  let stopFlag: Int32Array = new Int32Array(1);
  const io: Io = {
    out: (line) => self.postMessage(line),
    now,
    shouldStop: () => Atomics.load(stopFlag, 0) !== 0,
  };
  self.onmessage = (e) => {
    const data = e.data;
    if (typeof data === "string") session = uciCommand(session, data, io);
    else if (typeof data === "object" && data !== null && "stopFlag" in data)
      stopFlag = data.stopFlag as Int32Array;
  };
} else {
  let session = newSession(), output = (line: string) => console.log(line);
  const io: Io = { out: (line) => output(line), now, shouldStop: () => false };
  globalThis.Engine = {
    uci: (line) => { session = uciCommand(session, line, io); },
    setOutput: (fn) => { output = fn; },
  };
}
