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

   HABITS VARIANT: engine.ts, the two-knob engine, playing like VBKN,
   GM Aman Hambleton's account in ChessBrah's "Building Habits"
   speedrun. A small repertoire (REPERTOIRE), played unless the
   search finds a move more than style.book better; a few root
   habits (kicking a minor off b4/g4 with the a/h pawn, capturing
   towards the centre); and habitsBonus(), the engine side's taste
   in castling, rooks, bishops, pawns and trades. See README.md
   beside this file for the analysis of his games and the
   measurements.

   Based on engine-simplehuman-2knob.ts (engine.ts since commit
   e081f27), itself based on the classic engine.ts at commit 6ff3255
   (2026-11-15, "Move code under src/; drop tsconfig.json").

   Runs in Bun, which runs TypeScript directly
   (`bun extra/variants/engine-habits/engine-habits.ts`),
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

   Without the skill (the calls to overlooks()), search() is the
   Chess Programming Wiki's fail-soft Alpha-Beta.

   Scores are always from the point of view of the side to move
   (negamax): +100 means "the side to move is a pawn up". A child's
   score is negated on the way back up, because what is good for
   one side is bad for the other.
*/

const NO_LINE: Pv = Object.freeze([]);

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

  const bookMove = repertoireMove(pos);
  const unseen = overlookedRootMoves(pos, skill, rootMoves)
    .filter((move) => move !== bookMove);
  const maxDepth = Math.min(limits.depth, skill.depth);
  const search = new Search(
    limits, skill, io, unseen, startTime, pos.sideToMove, bookMove);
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
  readonly side: Colour;           // the side the habits play for
  readonly bookMove: Move;         // the repertoire's move, or NO_MOVE
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* A search with no nodes counted yet. */
  constructor(
    limits: Limits, skill: Skill, io: SearchIo,
    unseen: Pv, startTime: Millis, side: Colour, bookMove: Move,
  ) {
    this.limits = limits;
    this.skill = skill;
    this.io = io;
    this.unseen = unseen;
    this.startTime = startTime;
    this.side = side;
    this.bookMove = bookMove;
  }

  /* A leaf's score: the evaluation plus the habits of the side the
     engine plays for. */
  judge(pos: Position): Score {
    return evaluate(pos) + habitsBonus(pos, this.skill.style, this.side);
  }

  /* What the habits add to the root move `move` from `pos`, on top
     of the score its line earns: style.book for the repertoire's
     move, and rootHabit()'s bonus. */
  rootBonus(pos: Position, move: Move): Score {
    const book = move === this.bookMove ? this.skill.style.book : 0;
    return book + rootHabit(pos, move, this.skill.style);
  }

  /* One iteration of think(): the root searched to `depth`. */
  root(pos: Position, depth: number): Line {
    this.rootDepth = depth;
    return this.search(pos, -INF, INF, depth, 0);
  }

  /* Negamax to a fixed depth: terminate, try moves, keep the best line
     (the best move, then its reply line), and stop at a beta cutoff,
     as the opponent would never allow that line. A leaf is judged as
     it stands. makeMove() returns null for a move that leaves our king
     in check. With no legal move, the position is checkmate or
     stalemate.

     The skill may overlook a move (overlooks()). If it overlooks
     every legal move, it judges the position as it stands.

     At the root each move's score also carries rootBonus(); its
     reply is searched with the window shifted by the same amount, so
     the cutoffs stay exact. */
  search(
    pos: Position, alpha: Score, beta: Score,
    depth: number, ply: number,
  ): Line {
    if (this.countNodeAndCheckStop()) return STOPPED;
    if (ply > 0 && isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    const atLeaf = depth === 0 || ply >= MAX_PLY - 1;
    if (atLeaf) return { score: this.judge(pos), pv: NO_LINE };

    let bestScore = -INF, pv = NO_LINE;
    let raisedAlpha = alpha; // alpha, raised as better moves are found
    let legalMoveCount = 0;
    for (const move of orderMoves(pos, generateMoves(pos))) {
      const next = makeMove(pos, move);
      if (next === null) continue;
      legalMoveCount++;
      if (this.overlooks(next, move, ply)) continue;
      const bonus = ply === 0 ? this.rootBonus(pos, move) : 0;
      const child = this.search(next, bonus - beta, bonus - raisedAlpha,
        depth - 1, ply + 1);
      if (this.stopped) return STOPPED;

      const score = bonus - child.score;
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
   so they get a second chance, and a piece that has just landed next
   to an enemy that can take it is always taken note of; checks, even
   mating ones, are easier to miss than other moves (checkShare() of the vision), as people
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
   arbitrary, but changing them changes which moves each skill level
   overlooks. */
const GOLDEN = 0x9E3779B9;          // 2^32 / golden ratio (Fibonacci hashing)
const MIX_MULTIPLIER = 0x45d9f3b;   // from a well-known 32-bit integer hash
const BUILT_IN_SEED = 0x9E3779B9;   // stands in for Skill_Seed 0
const ZOBRIST_SEED = 0x2545F491;    // seeds zobristKeys()

/* Each level's depth, in plies, and vision, the chance out of 1024 of
   noticing a move. engine.ts places its levels on the classic
   engine's targets (ratings on its scale, Maia-1900 = 1755). The
   habits make levels 2..9 stronger at engine.ts's vision, so each
   one's vision was lowered until it scored about 50 % against
   engine.ts at the same level ("score", over the last 200 games,
   about +-7 %; see README.md). Level 10 keeps engine.ts's settings:
   it scored 0 +- 51 Elo against engine.ts level 10.
   Level n is at index n - 1; level 1, the random mover, ignores its
   settings. */
const LEVEL_SETTINGS: readonly LevelSettings[] = [
  //                               level  target  engine.ts  score
  { depth: 0, vision: 0 },        //  1
  { depth: 2, vision: 985 },      //  2    945     1024     51 %
  { depth: 3, vision: 734 },      //  3   1046      795     49 %
  { depth: 3, vision: 816 },      //  4   1148      872     53 %
  { depth: 3, vision: 910 },      //  5   1249      940     52 %
  { depth: 3, vision: 977 },      //  6   1350      998     53 %
  { depth: 4, vision: 932 },      //  7   1451      965     50 %
  { depth: 5, vision: 904 },      //  8   1553      942     53 %
  { depth: 5, vision: 968 },      //  9   1654     1003     51 %
  { depth: 6, vision: 1024 },     // 10   1755
];

/** A level's two knobs. */
interface LevelSettings {
  readonly depth: number;          // plies it looks ahead
  readonly vision: number;         // chance, out of 1024, of noticing a move
}

/** One seeded opponent: a level's settings and its habits. */
interface Skill extends LevelSettings {
  readonly level: number;
  readonly checkVision: number;    // chance, out of 1024, of noticing a check
  readonly seed: number;
  readonly seedKey: number;        // the seed, hashed
  readonly style: Style;
}

/** VBKN's habits, in centipawns (see habitsBonus() and rootHabit()). */
interface Style {
  readonly book: number;           // root: the repertoire move's margin
  readonly kick: number;           // root: a/h pawn kicks a minor off b4/g4
  readonly centre: number;         // root: pawn capture towards the centre
  readonly castle: number;         // king castled short (middlegame)
  readonly luft: number;           // h3 in front of the castled king (mg)
  readonly fianchetto: number;     // charged per bishop on b2/g2 (mg)
  readonly earlyQueen: number;     // charged for a queen out before minors (mg)
  readonly bishopPost: number;     // per bishop on c4, b3 or e3 (mg)
  readonly rookFile: number;       // per rook on the d- or e-file (mg)
  readonly seventh: number;        // per rook on the seventh
  readonly behindPasser: number;   // per rook behind its own passed pawn
  readonly isolani: number;        // charged per isolated pawn
  readonly bishopPair: number;     // both bishops kept (he seldom plays BxN)
  readonly trade: number;          // trade down when ahead, not when behind
}

/* The habits at 1550+, the last stage of the speedrun (level 10). */
const DEFAULT_STYLE: Style = Object.freeze({
  book: 100, kick: 30, centre: 25,
  castle: 50, luft: 45, fianchetto: 25, earlyQueen: 30, bishopPost: 10,
  rookFile: 30, seventh: 15, behindPasser: 30, isolani: 25, bishopPair: 30,
  trade: 30,
});

/* The skill for a Skill_Level (clamped to 1..SKILL_MAX), a Skill_Seed
   and its habits: its level's settings. The seed picks which weakened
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
     contact  always seen: taking, from the next square, the piece
              that has just moved there (it landed right in front of
              the capturer; nobody misses that). Only on that move:
              a reply later on is an ordinary capture again
     check    one look, at the check vision (even if it also captures)
     capture  two looks at the vision: a second chance
     quiet    one look at the vision */
function seesMove(after: Position, skill: Skill, move: Move): boolean {
  if (isContactRecapture(after, move)) return true;
  const hash = mix32(after.key ^ Math.imul(move, GOLDEN) ^ skill.seedKey);
  const firstLook = (hash >>> 20) & 1023;
  const secondLook = (hash >>> 8) & 1023;
  const capture = after.capturedPiece !== EMPTY || moveType(move) === FLAG_EP;
  if (inCheck(after)) return firstLook < skill.checkVision;
  if (capture) return firstLook < skill.vision || secondLook < skill.vision;
  return firstLook < skill.vision;
}

/* Does `move` (which led to `after`) capture, from an adjacent
   square, the piece the opponent has just put on its target? The
   target square changed on the previous move if it held something
   else two plies before. */
function isContactRecapture(after: Position, move: Move): boolean {
  if (after.capturedPiece === EMPTY) return false;
  const from = fromSq(move), to = toSq(move);
  if (Math.max(Math.abs(fileOf(from) - fileOf(to)),
               Math.abs(rankOf(from) - rankOf(to))) !== 1) return false;
  const before = after.previous;
  const earlier = before === null ? null : before.previous;
  return before !== null && earlier !== null &&
    earlier.board[to] !== before.board[to];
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

/* ---- Habits ----------------------------------------------------
   VBKN's taste, for `side` only (the side the engine plays), in
   centipawns for the side to move. Counting only the engine's side
   keeps the search from expecting the opponent to share it. Square
   names are White's; Black's are mirrored.

   Middlegame terms, faded out with the phase: style.castle for a
   king castled short and style.luft more with its h-pawn on h3, but
   style.castle charged once it can no longer castle short (castled
   long, or walked); less style.fianchetto per bishop on b2 or g2; less
   style.earlyQueen while the queen is out with two minors still at
   home; style.bishopPost per bishop on c4, b3 or e3 (his Italian
   and Ruy bishops); style.rookFile per rook on the d- or e-file.

   Terms for every phase: style.seventh per rook on the seventh;
   style.behindPasser per rook with its own passed pawn the first
   piece ahead of it on its file; less style.isolani per isolated
   pawn; style.bishopPair with both bishops still on the board; and,
   at least a minor ahead (or behind), style.trade
   scaled by how much non-pawn material has left the board, so the
   side ahead likes trading and the side behind avoids it. */
function habitsBonus(pos: Position, style: Style, side: Colour): Score {
  const board = pos.board;
  const pawnsOnFile = new Int8Array(8);
  let mg = 0, all = 0, phase = 0, material = 0, minorsHome = 0, bishops = 0;
  let queenOut = false, castledShort = false;
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    const pieceType = typeOf(piece);
    phase += PHASE_WEIGHT[pieceType];
    if (colourOf(piece) !== side) {
      material -= MG_VALUE[pieceType];
      continue;
    }
    material += MG_VALUE[pieceType];
    const file = fileOf(sq), rank = side === WHITE ? rankOf(sq) : 7 - rankOf(sq);
    switch (pieceType) {
      case PAWN:
        pawnsOnFile[file]++;
        break;
      case KNIGHT:
        if (rank === 0) minorsHome++;
        break;
      case BISHOP:
        bishops++;
        if (rank === 0) minorsHome++;
        if (rank === 1 && (file === 1 || file === 6)) mg -= style.fianchetto;
        if ((rank === 3 && file === 2) ||
            (rank === 2 && (file === 1 || file === 4)))
          mg += style.bishopPost;
        break;
      case ROOK:
        if (file === 3 || file === 4) mg += style.rookFile;
        if (rank === 6) all += style.seventh;
        if (rookBehindPasser(board, sq, side)) all += style.behindPasser;
        break;
      case QUEEN:
        if (rank !== 0 || file !== 3) queenOut = true;
        break;
      case KING:
      default:
        if (rank === 0 && file >= 6) castledShort = true;
    }
  }
  if (castledShort) {
    const h3 = makeSquare(7, side === WHITE ? 2 : 5);
    mg += style.castle + (board[h3] === makePiece(PAWN, side) ? style.luft : 0);
  } else if (!hasRight(pos.castlingRights, castlingRight(side, true))) {
    mg -= style.castle;
  }
  if (queenOut && minorsHome >= 2) mg -= style.earlyQueen;
  if (bishops >= 2) all += style.bishopPair;
  for (let file = 0; file < 8; file++) {
    const isolated = (file === 0 || pawnsOnFile[file - 1] === 0) &&
      (file === 7 || pawnsOnFile[file + 1] === 0);
    if (isolated) all -= style.isolani * pawnsOnFile[file];
  }
  const tapered = Math.min(phase, PHASE_MAX);
  if (Math.abs(material) >= 300)
    all += Math.trunc(Math.sign(material) * style.trade *
      (PHASE_MAX - tapered) / PHASE_MAX);
  const bonus = Math.trunc(mg * tapered / PHASE_MAX) + all;
  return pos.sideToMove === side ? bonus : -bonus;
}

/* Is the first piece ahead of `side`'s rook on `sq`, up its file in
   the direction its pawns move, its own passed pawn? */
function rookBehindPasser(board: Board, sq: Square, side: Colour): boolean {
  for (let ahead = sq + PAWN_STEP[side]; onBoard(ahead);
       ahead += PAWN_STEP[side]) {
    if (board[ahead] === EMPTY) continue;
    return board[ahead] === makePiece(PAWN, side) &&
      isPassed(board, ahead, side);
  }
  return false;
}

/* Is the pawn of `side` on `sq` passed: no enemy pawn ahead of it on
   its own or a neighbouring file? */
function isPassed(board: Board, sq: Square, side: Colour): boolean {
  const enemyPawn = makePiece(PAWN, opponent(side));
  for (let ahead = sq + PAWN_STEP[side]; onBoard(ahead);
       ahead += PAWN_STEP[side])
    for (const beside of [ahead - 1, ahead, ahead + 1])
      if (onBoard(beside) && board[beside] === enemyPawn)
        return false;
  return true;
}

/* The root habits of the pawn move `move` from `pos`: style.kick for
   a3 or h3 (a6 or h6) hitting a knight or bishop on b4 or g4 (b5 or
   g5), and style.centre for a pawn capture towards the centre. */
function rootHabit(pos: Position, move: Move, style: Style): Score {
  const board = pos.board, from = fromSq(move), to = toSq(move);
  const piece = board[from];
  if (typeOf(piece) !== PAWN) return 0;
  const side = colourOf(piece);
  const file = fileOf(to), rank = side === WHITE ? rankOf(to) : 7 - rankOf(to);
  const fromFile = fileOf(from);
  if (fromFile === file && rank === 2 && (file === 0 || file === 7)) {
    const kicked = board[to + PAWN_STEP[side] + (file === 0 ? 1 : -1)];
    const minor = typeOf(kicked) === KNIGHT || typeOf(kicked) === BISHOP;
    return kicked !== EMPTY && colourOf(kicked) !== side && minor
      ? style.kick : 0;
  }
  const towardsCentre =
    Math.abs(2 * file - 7) < Math.abs(2 * fromFile - 7);
  return fromFile !== file && towardsCentre ? style.centre : 0;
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

/* ---- Repertoire --------------------------------------------------
   VBKN's openings at 1550+ in 5+0 games, as UCI lines from the
   starting position: the White lines give his moves at White's
   turns, the Black lines his moves at Black's. Each entry is keyed
   by its position's bookKey(); where lines transpose, the first
   wins. The search plays the repertoire's move unless another scores
   more than style.book better (Search.rootBonus()), and never
   overlooks it. */
const WHITE_LINES: readonly string[] = [
  "e2e4 c7c5 g1f3 b8c6 c2c3 e7e6 d2d4 c5d4 c3d4 d7d5 b1c3",
  "e2e4 c7c5 g1f3 d7d6 c2c3 b8c6 d2d4 c5d4 c3d4",
  "e2e4 c7c5 g1f3 d7d6 c2c3 g8f6 f1e2 b8c6 d2d4 c5d4 c3d4",
  "e2e4 c7c5 g1f3 e7e6 c2c3 b8c6 d2d4 c5d4 c3d4 d7d5 b1c3",
  "e2e4 c7c5 g1f3 g7g6 c2c3 f8g7 d2d4 c5d4 c3d4",
  "e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4",
  "e2e4 e7e5 g1f3 b8c6 f1b5 d7d6 e1g1 c8d7 c2c3 g8f6 f1e1",
  "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4",
  "e2e4 e7e5 g1f3 d7d6 d2d4 e5d4 f3d4",
  "e2e4 e7e6 d2d4 d7d5 b1d2 c7c5 c2c3 b8c6 g1f3 c5d4 c3d4",
  "e2e4 e7e6 d2d4 d7d5 b1d2 g8f6 f1d3",
  "e2e4 g7g6 d2d4 f8g7 g1f3 d7d6 b1c3 g8f6 f1c4 e8g8 e1g1",
  "e2e4 c7c6 g1f3 d7d5 b1c3",
  "e2e4 d7d6 d2d4",
];
const BLACK_LINES: readonly string[] = [
  "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d6 g1f3 b8d7",
  "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 c1g5 h7h6",
  "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 d1c2 e8g8",
  "d2d4 g8f6 b1c3 d7d5",
  "d2d4 g8f6 g1f3 e7e6",
  "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5",
  "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6",
  "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3 b4e7 d2d4 c6a5",
  "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6",
  "e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f1c4 g8f6 e4e5 d7d5",
  "e2e4 e7e5 g1f3 b8c6 b1c3 g8f6",
  "e2e4 e7e5 f1c4 b8c6 g1f3 f8c5",
  "e2e4 e7e5 b1c3 f8c5",
  "e2e4 e7e5 d2d4 e5d4",
  "e2e4 e7e5 f2f4 e5f4 g1f3 d7d5 e4d5 f8d6 f1e2 g8f6",
  "g1f3 d7d5",
  "c2c4 e7e5",
];

/* The repertoire as a map from position key to the UCI move played
   there, for `colour`'s turns along `lines`. */
function repertoireEntries(
  lines: readonly string[], colour: Colour,
): (readonly [Key, string])[] {
  return lines.flatMap((line) => {
    const moves = words(line);
    const positions = moves.reduce<Position[]>((seen, str) => {
      const pos = seen[seen.length - 1];
      return [...seen, makeLegalMove(pos, parseMove(pos, str, false))];
    }, [parseFen(START_FEN)]);
    return moves.flatMap((str, i) =>
      positions[i].sideToMove === colour
        ? [[bookKey(positions[i]), str] as const] : []);
  });
}

const REPERTOIRE: ReadonlyMap<Key, string> = new Map(
  [...repertoireEntries(WHITE_LINES, WHITE),
   ...repertoireEntries(BLACK_LINES, BLACK)].reverse());

/* `pos`'s key without its en passant square. makeMove() records one
   after every double step, but a FEN usually leaves it out when no
   capture is possible, so the same position would have two keys. No
   repertoire line turns on an en passant capture. */
function bookKey(pos: Position): Key {
  return pos.epSquare === NO_SQUARE
    ? pos.key : pos.key ^ zobEp[fileOf(pos.epSquare)];
}

/* The repertoire's move in `pos`, or NO_MOVE when it has none. */
function repertoireMove(pos: Position): Move {
  const str = REPERTOIRE.get(bookKey(pos));
  return str === undefined ? NO_MOVE : parseMove(pos, str, false);
}

/* Answer "uci": the engine's name and author, then its options:
     Hash          accepted, no effect: there is no transposition table
     Threads       accepted for OpenBench; always single-threaded
     UCI_Chess960  castling is written king-takes-rook
     Skill_Level   1 = random mover, SKILL_MAX = strongest
     Skill_Seed    which deterministic opponent; 0 = built-in
     Habits_*      the habits' weights (Style), for tuning */
function identify(io: Io): void {
  io.out("id name Pedagog Habits");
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

/* The UCI names of the habits' weights. */
const STYLE_OPTIONS: readonly (readonly [string, keyof Style])[] = [
  ["Habits_Book", "book"],
  ["Habits_Kick", "kick"],
  ["Habits_Centre", "centre"],
  ["Habits_Castle", "castle"],
  ["Habits_Luft", "luft"],
  ["Habits_Fianchetto", "fianchetto"],
  ["Habits_EarlyQueen", "earlyQueen"],
  ["Habits_BishopPost", "bishopPost"],
  ["Habits_RookFile", "rookFile"],
  ["Habits_Seventh", "seventh"],
  ["Habits_BehindPasser", "behindPasser"],
  ["Habits_Isolani", "isolani"],
  ["Habits_BishopPair", "bishopPair"],
  ["Habits_Trade", "trade"],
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
