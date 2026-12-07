/*
================================================================
                      P E D A G O G
================================================================
================================================================

   TABLE OF CONTENTS
   -----------------
   S1  Search              Constants, search, skill levels, evaluation
   S2  Chess Rules         Squares, moves, draws, attacks, perft, Rules
   S3  UCI                 Sessions, options, time, bench, I/O
================================================================
*/

/* ================================================================
   S1  SEARCH
   ================================================================

   Calls within this section, in alphabetical order:

     skillFor()  <- newSession(), setOption(), bench()
     |-- checkShare()
     `-- mix32()

     start-up
     `-- pieceSquareTables()
         `-- psqBonus()

     think()  <- go(), bench()
     |-- mateOrRandomMove()
     |   |-- mix32()  (above)
     |   `-- positionKey()
     |       `-- mix32()  (above)
     |-- overlookedRootMoves()
     |   `-- seesMove()
     |       |-- mix32()  (above)
     |       `-- positionKey()  (above)
     |-- new Search()
     `-- Search.root()
         `-- Search.search()
             |-- Search.countNodeAndCheckStop()
             |   `-- Search.limitReached()
             |-- evaluate()
             |-- orderMoves()
             |-- Search.overlooks()
             |   `-- seesMove()  (above)
             `-- Search.search()  (recursive)
*/

/* ---- Constants --------------------------------------------------- */

"use strict";

/** A packed move (see above). No move encodes as 0: NO_MOVE. */
type Move = number;
/** How a move is made: normal, FLAG_EP or FLAG_CASTLE. */
type MoveType = number;
/** A 0x88 square (0..127), or NO_SQUARE. */
type Square = number;
/** A square from 0 (a1) to 63 (h8), whatever the board layout. */
type Index64 = number;
/** A square's file or rank, 0..7: file a is 0, rank 1 is 0.
    file: a column; a letter; a to h; the x coordinate; first, the
          "e" of e4; the run; soldiers in single file, one behind
          the other.
    rank: a row; a number; 1 to 8; the y coordinate; second, the
          "4" of e4; the rise; soldiers in the ranks, shoulder to
          shoulder.
    makeSquare(file, rank) takes them in that order, x then y. */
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

// ---- The board layout.
const BOARD_SIZE = 128;
/** The 64 squares, a1, b1, ... h8: the order every board walk uses. */
const SQUARES: readonly Square[] = Array.from({ length: 64 },
  (_, i) => makeSquare(i % 8, Math.floor(i / 8)));
/** One square forward for a pawn of each colour. */
const PAWN_STEP: readonly [number, number] = [16, -16];

/* ---- Search ------------------------------------------------------ */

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
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      bestMove: NO_MOVE, depth: 0, score: 0, nodes: 0, elapsed: 0,
      pv: NO_LINE,
    };

  // Step 2. Level 1 moves at random.
  if (skill.level === 1) {
    const move = mateOrRandomMove(pos, skill, rootMoves);
    const result = {
      bestMove: move, depth: 1, score: 0,
      nodes: rootMoves.length, elapsed: 0, pv: [move],
    };
    io.onInfo(result);
    return result;
  }

  // Step 3. The root moves this skill overlooks, and its depth.
  const unseen = overlookedRootMoves(pos, skill, rootMoves);
  const maxDepth = Math.min(limits.depth, skill.depth);
  const search = new Search(limits, skill, io, unseen, startTime);
  let best: Result = {
    bestMove: rootMoves.find((move) => !unseen.includes(move)) ?? rootMoves[0],
    depth: 0, score: 0, nodes: 0, elapsed: 0, pv: NO_LINE,
  };

  // Step 4. Iterative deepening: depth 1, 2, ... until a limit.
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
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* A search with no nodes counted yet. */
  constructor(
    limits: Limits, skill: Skill, io: SearchIo,
    unseen: Pv, startTime: Millis,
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
     bound outside it. The position's Rules decide the game: their
     makeMove() returns null for an illegal move (in chess, one that
     leaves our king in check). The skill may overlook a move
     (overlooks()). */
  search(
    pos: Position, alpha: Score, beta: Score,
    draft: number, ply: number,
  ): Line {
    const { rules } = pos;
    // Step 1. Count the node; stop if a limit is reached.
    if (this.countNodeAndCheckStop()) return STOPPED;
    // Step 2. Below the root, a game already over scores its result:
    // a variant's win or loss (endScore()), or a draw.
    if (ply > 0) {
      const end = rules.endScore(pos, ply);
      if (end !== null) return { score: end, pv: NO_LINE };
      if (rules.isDraw(pos)) return { score: DRAW, pv: NO_LINE };
    }
    // Step 3. A leaf scores its static evaluation.
    const atLeaf = draft === 0 || ply >= MAX_PLY - 1;
    if (atLeaf) return { score: rules.evaluate(pos), pv: NO_LINE };

    // Step 4. Search each legal, noticed move, captures first.
    let bestScore = -INF, pv = NO_LINE;
    let raisedAlpha = alpha; // alpha, raised as better moves are found
    let legalMoveCount = 0;
    for (const move of orderMoves(pos, rules.generateMoves(pos))) {
      const next = rules.makeMove(pos, move);
      if (next === null) continue;
      legalMoveCount++;
      if (this.overlooks(next, move, ply)) continue;
      const child = this.search(next, -beta, -raisedAlpha,
        draft - 1, ply + 1);
      if (this.stopped) return STOPPED;

      // Step 5. Keep the best line; raise alpha; cut off at beta.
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

    // Step 6. No legal move: the rules score it (in chess, mate or
    // stalemate). None noticed: evaluate.
    if (legalMoveCount === 0)
      return { score: rules.noLegalMoveScore(pos, ply), pv: NO_LINE };
    const overlookedAll = bestScore === -INF;
    if (overlookedAll)
      return { score: rules.evaluate(pos), pv: NO_LINE };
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

/* ---- Move ordering ----------------------------------------------- */
/* Captures (and promotions) first, then the quiet moves, each group
   in the order it was generated. Returns a new array. */
function orderMoves(pos: Position, moves: Pv): Move[] {
  return [
    ...moves.filter((move) => isCapture(pos, move)),
    ...moves.filter((move) => !isCapture(pos, move)),
  ];
}

/* ---- Skill levels ------------------------------------------------ */

const SKILL_MAX = 10;

/* A check's vision, as a share of the level's: 0.53 at level 2
   rising to 0.85 at level 10. */
function checkShare(level: number): number {
  return 0.45 + 0.04 * level;
}

/* Hashing constants: two multipliers and a seed. */
const GOLDEN = 0x9E3779B9;          // 2^32 / golden ratio (Fibonacci hashing)
const MIX_MULTIPLIER = 0x45d9f3b;   // from a well-known 32-bit integer hash
const BUILT_IN_SEED = 0x9E3779B9;   // stands in for Skill_Seed 0

/* Each level's depth, in plies, and vision, the chance out of 1024 of
   noticing a move, with its target and measured rating (Maia-1900 =
   1755). Level n is at index n - 1; level 1, the random mover,
   ignores its settings. */
const LEVEL_SETTINGS: readonly LevelSettings[] = [
  //                               level  target  measured
  { depth: 0, vision:    0 },     //  1
  { depth: 2, vision: 1024 },     //  2    945     949
  { depth: 3, vision:  795 },     //  3   1046    1067
  { depth: 3, vision:  842 },     //  4   1148    1134
  { depth: 3, vision:  940 },     //  5   1249    1236
  { depth: 3, vision:  998 },     //  6   1350    1338
  { depth: 4, vision:  965 },     //  7   1451    1444
  { depth: 5, vision:  942 },     //  8   1553    1548
  { depth: 5, vision: 1003 },     //  9   1654    1663
  { depth: 6, vision: 1024 },     // 10   1755    1735
];

/** A level's two knobs. */
interface LevelSettings {
  readonly depth: number;          // plies it looks ahead
  readonly vision: number;         // chance, out of 1024, of noticing a move
}

/** One seeded opponent: a level's settings. */
interface Skill extends LevelSettings {
  readonly level: number;
  readonly checkVision: number;    // chance, out of 1024, of noticing a check
  readonly seed: number;
  readonly seedKey: number;        // the seed, hashed
}

/* The skill for a Skill_Level (clamped to 1..SKILL_MAX) and a
   Skill_Seed: its level's settings. Seed 0 is the built-in opponent,
   BUILT_IN_SEED. */
function skillFor(level: number, seed: number): Skill {
  const clamped = Math.min(SKILL_MAX, Math.max(1, Math.trunc(level)));
  const { depth, vision } = LEVEL_SETTINGS[clamped - 1];
  return Object.freeze({
    level: clamped,
    depth,
    vision,
    checkVision: Math.round(vision * checkShare(clamped)),
    seed,
    seedKey: mix32(seed === 0 ? BUILT_IN_SEED : seed),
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
  const hash = mix32(
    positionKey(after) ^ Math.imul(move, GOLDEN) ^ skill.seedKey);
  const firstLook = (hash >>> 20) & 1023;
  const secondLook = (hash >>> 8) & 1023;
  const capture = after.capturedPiece !== EMPTY || moveType(move) === FLAG_EP;
  if (inCheck(after)) return firstLook < skill.checkVision;
  if (capture) return firstLook < skill.vision || secondLook < skill.vision;
  return firstLook < skill.vision;
}

/* The root moves the player overlooks; none if it would overlook
   them all. */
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
    moves[mix32(positionKey(pos) ^ skill.seedKey) % moves.length];
}

/* A 32-bit integer hash finaliser (two multiply-xorshift rounds).
   Returns an unsigned 32-bit number. */
function mix32(x: number): number {
  const a = Math.imul(x ^ (x >>> 16), MIX_MULTIPLIER);
  const b = Math.imul(a ^ (a >>> 16), MIX_MULTIPLIER);
  return (b ^ (b >>> 16)) >>> 0;
}

/* A 32-bit key for `pos`, the same however the position was reached:
   the side to move, castling rights and en passant square, then each
   rank as eight 4-bit pieces (file a in the low bits), folded in one
   at a time by mix32(). */
function positionKey(pos: Position): number {
  let key = mix32(
    pos.sideToMove | pos.castlingRights << 1 | (pos.epSquare + 1) << 5);
  for (let rank = 0; rank < 8; rank++) {
    let row = 0;
    for (let file = 0; file < 8; file++)
      row |= pos.board[makeSquare(file, rank)] << (4 * file);
    key = mix32(key ^ row);
  }
  return key;
}

/* ---- Evaluation -------------------------------------------------- */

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

/* ================================================================
   S2  CHESS RULES AND POSITION
   ================================================================

   Calls within this section, in alphabetical order:

     flipRank()  <- pieceSquareTables()
     |-- makeSquare()
     |-- fileOf()
     `-- rankOf()

     givesMate()  <- mateOrRandomMove()
     |-- makeLegalMove()
     |   `-- makeMove()
     |       |-- playMove()
     |       |   |-- fromSq()
     |       |   |-- toSq()
     |       |   |-- promoType()
     |       |   |-- moveType()
     |       |   |-- opponent()
     |       |   |-- new Scratch()
     |       |   |-- castlingRight()
     |       |   |-- Scratch.lift()
     |       |   |   |-- typeOf()
     |       |   |   `-- colourOf()
     |       |   |-- Scratch.put()
     |       |   |   |-- typeOf()  (above)
     |       |   |   `-- colourOf()  (above)
     |       |   |-- makePiece()
     |       |   |-- typeOf()  (above)
     |       |   `-- rankOf()  (above)
     |       `-- isSquareAttacked()
     |           |-- makePiece()  (above)
     |           `-- onBoard()
     `-- legalMoves()
         |-- generateMoves()
         |   |-- isSquareAttacked()  (above)
         |   |-- opponent()  (above)
         |   |-- rankOf()  (above)
         |   |-- encodeMove()
         |   |-- colourOf()  (above)
         |   |-- typeOf()  (above)
         |   |-- onBoard()  (above)
         |   |-- isSlider()
         |   |-- castlingRight()  (above)
         |   `-- hasRight()
         `-- makeMove()  (above)

     index64()  <- pieceSquareTables(), evaluate()
     |-- rankOf()  (above)
     `-- fileOf()  (above)

     isCapture()  <- orderMoves()
     |-- moveType()  (above)
     |-- toSq()  (above)
     `-- promoType()  (above)

     parseMove()  <- parsePosition()
     |-- legalMoves()  (above)
     |-- moveToUci()
     |   |-- fromSq()  (above)
     |   |-- rankOf()  (above)
     |   |-- moveType()  (above)
     |   |-- castlingRight()  (above)
     |   |-- toSq()  (above)
     |   |-- promoType()  (above)
     |   |-- makePiece()  (above)
     |   `-- squareName()
     |       |-- fileOf()  (above)
     |       `-- rankOf()  (above)
     `-- moveType()  (above)

     perftDivide()  <- uciCommand()
     |-- legalMoves()  (above)
     |-- perft()
     |   |-- generateMoves()  (above)
     |   |-- makeMove()  (above)
     |   `-- perft()  (recursive)
     |-- makeLegalMove()  (above)
     `-- moveToUci()  (above)

     start-up
     |-- makeSquare()  (above)
     |-- parseFen()
     |   |-- makeSquare()  (above)
     |   |-- typeOf()  (above)
     |   |-- colourOf()  (above)
     |   |-- castlingFromFen()
     |   |   |-- makeSquare()  (above)
     |   |   |-- makePiece()  (above)
     |   |   |-- fileOf()  (above)
     |   |   `-- castlingRight()  (above)
     |   `-- parseSquare()
     |       `-- makeSquare()  (above)
     |-- toFen()
     |   |-- makeSquare()  (above)
     |   |-- hasRight()  (above)
     |   |-- fileOf()  (above)
     |   |-- isKingside()
     |   `-- squareName()  (above)
     |-- moveToUci()  (above)
     |-- generateMoves()  (above)
     |-- makeMove()  (above)
     |-- inCheck()
     |   |-- isSquareAttacked()  (above)
     |   `-- opponent()  (above)
     `-- isDraw()
         |-- drawnByRule()
         |   `-- samePosition()
         `-- makePiece()  (above)
*/

/* ---- Pieces ------------------------------------------------------ */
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

/* ---- Squares ----------------------------------------------------- */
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
/* The index of `sq` from 0 (a1) to 63 (h8). */
function index64(sq: Square): Index64 {
  return rankOf(sq) * 8 + fileOf(sq);
}

/* ---- Moves ------------------------------------------------------- */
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
/* The four parts of a move packed into one number: `from` in bits
   0-6, `to` in 7-13, `promo` in 14-16, `type` in 17-18. */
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

/* Does `move` take a piece or promote? Castling ("king takes own
   rook") does not count. */
function isCapture(pos: Position, move: Move): boolean {
  return moveType(move) !== FLAG_CASTLE &&
    (pos.board[toSq(move)] !== EMPTY || moveType(move) === FLAG_EP ||
      promoType(move) !== 0);
}

/* ---- Position ---------------------------------------------------- */
/** A Piece per Square, BOARD_SIZE entries. */
type Board = Int8Array;
/** How many of each Piece, 16 entries. */
type PieceCounts = Int8Array;
type KingSquares = readonly [Square, Square];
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
  readonly rules: Rules;           // chess or a variant, for the game
  readonly epSquare: Square;
  readonly halfmoveClock: number;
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

/* The scratch copy of a position that playMove() turns into the next
   one. Its board, piece counts and king squares change together:
   lift() and put() keep them in step. */
class Scratch {
  readonly board: Board;
  readonly pieceCount: PieceCounts;
  readonly kingSq: [Square, Square];

  /* A copy of `pos`: its board, piece counts and king squares. */
  constructor(pos: Position) {
    this.board = pos.board.slice();
    this.pieceCount = pos.pieceCount.slice();
    this.kingSq = [pos.kingSq[0], pos.kingSq[1]];
  }

  /* Take the piece off square `sq` and return its value. */
  lift(sq: Square): Piece {
    const piece = this.board[sq];
    this.board[sq] = EMPTY;
    this.pieceCount[piece]--;
    if (typeOf(piece) === KING) this.kingSq[colourOf(piece)] = NO_SQUARE;
    return piece;
  }

  /* Put `piece` on the empty square `sq`. */
  put(sq: Square, piece: Piece): void {
    this.board[sq] = piece;
    this.pieceCount[piece]++;
    if (typeOf(piece) === KING) this.kingSq[colourOf(piece)] = sq;
  }
}

/* The position after `move`, legal or not: chess's moves, with no
   test of king safety (makeMove() adds it). `pos` itself is not
   changed, and anything a variant adds to it is carried over.
   Movement rules are the generator's responsibility, not validated
   here. */
function playMove(pos: Position, move: Move): Position {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move), type = moveType(move);
  const us = pos.sideToMove, them = opponent(us);

  // Step 1. Copy.
  const scratch = new Scratch(pos);
  let epSquare = NO_SQUARE, capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  // Step 2. Move the pieces: castle, or capture, move and promote.
  if (type === FLAG_CASTLE) {
    const right = castlingRight(us, to > from);
    const king = scratch.lift(from), rook = scratch.lift(to);
    scratch.put(CASTLE_KING_TO[right], king);
    scratch.put(CASTLE_ROOK_TO[right], rook);
  } else {
    if (scratch.board[to] !== EMPTY) {
      capturedPiece = scratch.lift(to);
      halfmoveClock = 0;
    }
    const piece = scratch.lift(from);
    scratch.put(to, promotion !== 0 ? makePiece(promotion, us) : piece);
    if (typeOf(piece) === PAWN) {
      halfmoveClock = 0;
      if (type === FLAG_EP) scratch.lift(to - PAWN_STEP[us]);
      else if (Math.abs(rankOf(to) - rankOf(from)) === 2) {
        epSquare = from + PAWN_STEP[us];
      }
    }
  }

  // Step 3. Castling rights, then the new position.
  const mask = pos.castle.castlingRightsMask;
  const castlingRights = pos.castlingRights & mask[from] & mask[to];
  return {
    ...pos,
    board: scratch.board, kingSq: scratch.kingSq,
    pieceCount: scratch.pieceCount, sideToMove: them, castlingRights,
    epSquare, halfmoveClock, gamePly: pos.gamePly + 1, capturedPiece,
    previous: pos,
  };
}

/* The position after `move`, or null if the move leaves our king in
   check. A side with no king (as in horde) is never in check. */
function makeMove(pos: Position, move: Move): Position | null {
  const next = playMove(pos, move);
  const king = next.kingSq[pos.sideToMove];
  const attacked = king !== NO_SQUARE &&
    isSquareAttacked(next.board, king, next.sideToMove);
  return attacked ? null : next;
}

/* makeMove() for a move the caller already knows is legal, by the
   position's rules. */
function makeLegalMove(pos: Position, move: Move): Position {
  const next = pos.rules.makeMove(pos, move);
  if (next === null) throw new Error("illegal move " + move);
  return next;
}

/* Is the side to move in check? Not if it has no king. */
function inCheck(pos: Position): boolean {
  const us = pos.sideToMove, king = pos.kingSq[us];
  return king !== NO_SQUARE && isSquareAttacked(pos.board, king, opponent(us));
}

/* Does the legal `move` win at once: checkmate, or a variant's win? */
function givesMate(pos: Position, move: Move): boolean {
  const after = makeLegalMove(pos, move), { rules } = after;
  const end = rules.endScore(after, 1);
  if (end !== null) return end < 0;
  return legalMoves(after).length === 0 &&
    rules.noLegalMoveScore(after, 1) < 0;
}

/* Whether `a` and `b` are the same position for repetition: the same
   pieces on the same squares, castling rights and en passant square.
   (isDraw() only compares positions with the same side to move.) */
function samePosition(a: Position, b: Position): boolean {
  if (a.castlingRights !== b.castlingRights) return false;
  if (a.epSquare !== b.epSquare) return false;
  for (let sq = 0; sq < BOARD_SIZE; sq++) {
    if (a.board[sq] !== b.board[sq]) return false;
  }
  return true;
}

/* Draw by the fifty-move rule or by repetition (once is enough inside
   the search), the draws every variant keeps. Repetitions are looked
   for among earlier positions with the same side to move, 2, 4, 6...
   plies back, but not past the last capture or pawn move, nor past
   the first position (gamePly plies back). */
function drawnByRule(pos: Position): boolean {
  if (pos.halfmoveClock >= 100) return true;
  const reach = Math.min(pos.halfmoveClock, pos.gamePly);
  for (let back = 2, earlier = pos; back <= reach; back += 2) {
    earlier = earlier.previous!.previous!;
    if (samePosition(earlier, pos)) return true;
  }
  return false;
}

/* A draw in chess: by rule (drawnByRule()), or by insufficient
   material (bare kings, or a single minor piece). */
function isDraw(pos: Position): boolean {
  if (drawnByRule(pos)) return true;
  const n = pos.pieceCount;
  /* How many pieces of `pieceType` both sides have. */
  function count(pieceType: PieceType): number {
    return n[makePiece(pieceType, WHITE)] + n[makePiece(pieceType, BLACK)];
  }
  const minors = count(KNIGHT) + count(BISHOP);
  return count(PAWN) + count(ROOK) + count(QUEEN) === 0 && minors <= 1;
}

/* ---- Move notation ----------------------------------------------- */
/* UCI moves are "e2e4", "e7e8q". Castling is "e1g1" in standard chess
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
  const { rules } = pos;
  for (const move of legalMoves(pos)) {
    if (rules.moveToUci(move, chess960) === str) return move;
    const castles = moveType(move) === FLAG_CASTLE;
    if (castles && rules.moveToUci(move, !chess960) === str) return move;
  }
  return NO_MOVE;
}

/* The legal moves of pos by its rules, as a new array: none once the
   game is over. */
function legalMoves(pos: Position): Move[] {
  const { rules } = pos;
  if (rules.endScore(pos, 0) !== null) return [];
  return rules.generateMoves(pos)
    .filter((move) => rules.makeMove(pos, move) !== null);
}

/* ---- Move generation --------------------------------------------- */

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
  return pieceType === BISHOP || pieceType === ROOK || pieceType === QUEEN;
}

/* The pseudo-legal moves of pos for the side to move, as a new array.
   King safety is checked by makeMove(). A variant may say which
   squares count as attacked on the king's castling path. */
function generateMoves(
  pos: Position, pathAttacked = isSquareAttacked,
): Move[] {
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

    // Step 1. Pawns: pushes, captures, en passant, promotions.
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

    // Step 2. Pieces: a step or a slide along each ray.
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

  // Step 3. Castling: the squares between empty, the king's path safe.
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
      if (pathAttacked(board, sq, them)) ok = false;
    }
    if (ok) moves.push(encodeMove(kFrom, rFrom, 0, FLAG_CASTLE));
  }
  return moves;
}

/* ---- Attacks ----------------------------------------------------- */
/* Is square `sq` of `board` attacked by colour `by`? Looks outward
   from it: a pawn, knight or king of that colour at the right
   offset, or, along each ray, a slider that moves this way (or a
   queen) as the first piece met. */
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

/* ---- Perft ------------------------------------------------------- */
/* The number of leaf nodes of `pos` to `depth`, by its rules. */
function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const { rules } = pos;
  if (rules.endScore(pos, 0) !== null) return 0;
  let count = 0;
  for (const move of rules.generateMoves(pos)) {
    const next = rules.makeMove(pos, move);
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
    io.out(`${pos.rules.moveToUci(move, chess960)}: ${count}`);
  }
  const ms = Math.max(1, Math.round(io.now() - t0));
  const nps = Math.floor(total * 1000 / ms);
  io.out(`perft ${depth} nodes ${total} time ${ms} nps ${nps}`);
}

/* ---- FEN --------------------------------------------------------- */

/* UCI's "position startpos" means the start of the game's rules (for
   chess, this standard position), even with UCI_Chess960 on: a GUI
   sends a Chess960 start as "position fen ...". */
const STANDARD_START_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/* A new position from a FEN string, with no earlier positions, played
   by `rules`. A side may have no king. */
function parseFen(fen: string, rules: Rules = CHESS): Position {
  const parts = words(fen);
  const board = new Int8Array(BOARD_SIZE), pieceCount = new Int8Array(16);
  const kingSq: [Square, Square] = [NO_SQUARE, NO_SQUARE];
  let rank = 7, file = 0;
  for (const ch of parts[0]) {
    if (ch === "/") {
      rank--;
      file = 0;
    } else if ("12345678".includes(ch)) {
      file += Number(ch);
    } else {
      const sq = makeSquare(file, rank), piece = PIECE_CHARS.indexOf(ch);
      board[sq] = piece;
      pieceCount[piece]++;
      if (typeOf(piece) === KING) kingSq[colourOf(piece)] = sq;
      file++;
    }
  }
  const sideToMove = parts[1] === "b" ? BLACK : WHITE;
  const { castlingRights, castle } =
    castlingFromFen(board, kingSq, parts[2] ?? "-");
  const epField = parts[3] ?? "-";
  const epSquare = epField !== "-" ? parseSquare(epField) : NO_SQUARE;
  return {
    board, kingSq, pieceCount, sideToMove, castlingRights, castle, rules,
    epSquare, halfmoveClock: toInteger(parts[4], 0),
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
    if (kingSq[colour] === NO_SQUARE) continue;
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

/* ---- Rules ------------------------------------------------------- */

/** The rules of a game: chess, or a variant of it. Each Position
    carries its game's Rules, so search, perft and UCI need no other
    word of which game is played. A variant (see the variants folder)
    reuses chess's functions and replaces only what it changes. */
interface Rules {
  readonly name: string;           // for UCI_Variant
  readonly startFen: string;
  parseFen(fen: string): Position;
  toFen(pos: Position, chess960: boolean): string;
  moveToUci(move: Move, chess960: boolean): string;
  generateMoves(pos: Position): Move[];        // pseudo-legal
  makeMove(pos: Position, move: Move): Position | null;  // null: illegal
  endScore(pos: Position, ply: number): Score | null;    // null: play on
  noLegalMoveScore(pos: Position, ply: number): Score;
  isDraw(pos: Position): boolean;
  evaluate(pos: Position): Score;
}

/* Chess: a game ends only when the side to move has no legal move. */
const CHESS: Rules = {
  name: "chess", startFen: STANDARD_START_FEN,
  parseFen: (fen) => parseFen(fen, CHESS), toFen, moveToUci,
  generateMoves, makeMove,
  endScore: () => null,
  noLegalMoveScore: (pos, ply) => inCheck(pos) ? -MATE + ply : DRAW,
  isDraw, evaluate,
};

/* ================================================================
   S3  UCI
   ================================================================

   Calls within this section, in alphabetical order:

     addVariants()

     start-up
     |-- now()
     |-- uciCommand()
     |   |-- words()
     |   |-- identify()
     |   |-- setOption()
     |   |   `-- toInteger()
     |   |-- parsePosition()
     |   |   `-- words()  (above)
     |   |-- go()
     |   |   |-- limitsFor()
     |   |   |-- parseGo()
     |   |   |   |-- toInteger()  (above)
     |   |   |   `-- isGoNumber()
     |   |   `-- infoLine()
     |   |       `-- isMateScore()
     |   |-- bench()
     |   |   `-- limitsFor()  (above)
     |   |-- toInteger()  (above)
     |   `-- printBoard()
     |-- newSession()
     `-- words()  (above)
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

/* The words of a line, split at runs of whitespace. */
function words(line: string): string[] {
  return line.trim().split(/\s+/);
}

/* `text` as a whole decimal integer, or `fallback` if it is not one. */
function toInteger(text: string | undefined, fallback: number): number {
  return text !== undefined && /^[+-]?\d+$/.test(text)
    ? Number(text) : fallback;
}

/* The games UCI_Variant can choose: chess, and any variants a
   program built on this one adds (addVariants()) before start-up
   hands it a command. */
let VARIANTS: readonly Rules[] = [CHESS];
function addVariants(more: readonly Rules[]): void {
  VARIANTS = [...VARIANTS, ...more];
}

/* The session a fresh engine starts in: the starting position, at
   SKILL_MAX, not Chess960. */
function newSession(): Session {
  return {
    pos: parseFen(STANDARD_START_FEN),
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
      return { ...session, pos: pos.rules.parseFen(pos.rules.startFen) };
    case "position": {
      const args = tokens.slice(1).join(" ");
      return { ...session, pos: parsePosition(args, pos.rules, chess960) };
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
      io.out(`eval ${pos.rules.evaluate(pos)} (side to move)`);
      return session;
    default:
      return session;
  }
}

/* Answer "uci": the engine's name and author, then its options:
     Hash          accepted, no effect: there is no transposition table
     Threads       accepted for OpenBench; always single-threaded
     UCI_Chess960  castling is written king-takes-rook
     UCI_Variant   chess, or a variant added by addVariants()
     Skill_Level   1 = random mover, SKILL_MAX = strongest
     Skill_Seed    which deterministic opponent; 0 = built-in */
function identify(io: Io): void {
  io.out("id name Pedagog");
  io.out("id author Oge Nnadi");
  io.out("option name Hash type spin default 16 min 1 max 1024");
  io.out("option name Threads type spin default 1 min 1 max 1");
  io.out("option name UCI_Chess960 type check default false");
  const names = VARIANTS.map((rules) => " var " + rules.name).join("");
  io.out("option name UCI_Variant type combo default chess" + names);
  io.out("option name Skill_Level type spin" +
    ` default ${SKILL_MAX} min 1 max ${SKILL_MAX}`);
  io.out("option name Skill_Seed type spin default 0 min 0 max 2147483647");
  io.out("uciok");
}

/* The session after "setoption name <name> value <value>". Hash,
   Threads and unknown options leave it as it is. A new UCI_Variant
   starts its game from its start position. */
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
  if (name === "uci_variant") {
    const rules = VARIANTS.find((r) => r.name === value.toLowerCase());
    return rules ? { ...session, pos: rules.parseFen(rules.startFen) }
      : session;
  }
  if (name === "skill_level") {
    const level = toInteger(value, SKILL_MAX);
    return { ...session, skill: skillFor(level, skill.seed) };
  }
  if (name === "skill_seed") {
    const seed = toInteger(value, 0);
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
    onInfo: (info) => io.out(infoLine(info, pos.rules, chess960)),
  });
  const best = result.bestMove !== NO_MOVE
    ? pos.rules.moveToUci(result.bestMove, chess960) : "0000";
  io.out("bestmove " + best);
}

/* A new position from the arguments of a UCI "position" command:
   "startpos" or "fen <FEN>", optionally followed by "moves ...",
   played by `rules`. An unknown move is skipped. */
function parsePosition(
  spec: string, rules: Rules, chess960: boolean,
): Position {
  const tokens = words(spec);
  const movesAt = tokens.indexOf("moves");
  const end = movesAt >= 0 ? movesAt : tokens.length;
  const fen = tokens[0] === "fen"
    ? tokens.slice(1, end).join(" ") : rules.startFen;
  const moves = tokens.slice(end + 1);
  return moves.reduce((pos, str) => {
    const move = parseMove(pos, str, chess960);
    return move !== NO_MOVE ? makeLegalMove(pos, move) : pos;
  }, rules.parseFen(fen));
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

/* Is `score` a mate score rather than an evaluation? */
function isMateScore(score: Score): boolean {
  return Math.abs(score) >= MATE_IN_MAX_PLY;
}

/* The UCI "info" line for one finished depth of think(). */
function infoLine(
  result: Result, rules: Rules, chess960: boolean,
): string {
  const { depth, score, nodes, elapsed, pv } = result;
  const nps = elapsed > 0 ? Math.floor(nodes * 1000 / elapsed) : 0;
  const scoreText = isMateScore(score)
    ? "mate " + (score > 0 ? (MATE - score + 1) >> 1 : -((MATE + score) >> 1))
    : "cp " + score;
  const line = pv.map((move) => " " + rules.moveToUci(move, chess960))
    .join("");
  return `info depth ${depth} multipv 1 score ${scoreText} nodes ${nodes} ` +
    `nps ${nps} time ${elapsed} pv${line}`;
}

/* ---- Time management --------------------------------------------- */
/* Two time budgets: a soft one (start no depth after it) and a hard
   one (abort the search). Below SKILL_MAX the clock is ignored. */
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

/* ---- Bench ------------------------------------------------------- */
/* A fixed set of positions to a fixed depth, at the top
   level. OpenBench reads the final "N nodes M nps" line and uses
   the node count as a signature of the search. */
const BENCH_DEPTH = 5;
const BENCH_FENS: readonly string[] = [
  STANDARD_START_FEN,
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
  out(`fen ${pos.rules.toFen(pos, chess960)}`);
  out(`key ${(positionKey(pos) >>> 0).toString(16).padStart(8, "0")}`);
  out(`eval ${pos.rules.evaluate(pos)} (side to move)`);
}

/* ---- Start-up and I/O -------------------------------------------- */

// Just enough of the hosts' APIs for the type checker: Bun, a worker
// and the page. (Declarations only; they vanish with the types.)
declare const Bun: { readonly isMainThread: boolean; readonly main: string };
declare const process: {
  readonly argv: readonly string[];
  exit(code: number): never;
};
declare const console: { log(line: string): void } & AsyncIterable<string>;
declare const performance: { now(): number };

/* Milliseconds from a high-resolution clock. */
function now(): Millis {
  return performance.now();
}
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
declare var Pedagog: {
  uci(line: string): void;
  setOutput(fn: (line: string) => void): void;
};

const isBun = typeof Bun !== "undefined";
const inWorker = isBun ? !Bun.isMainThread
  : typeof WorkerGlobalScope !== "undefined" &&
    self instanceof WorkerGlobalScope;

/* Start-up, in one of three hosts:
   - Bun's main thread. `bun engine.ts bench [depth]` runs the bench.
     Otherwise it reads stdin and passes commands to a worker, but
     answers "stop", "quit" and (while searching) "isready" itself.
     When stdin closes, the worker finishes its queue, then exits.
   - The worker, which runs uciCommand(), with a stop flag of its own
     until the main thread's shared one arrives.
   - Anything else (a browser page): drive it by hand through
     globalThis.Pedagog. */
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
  globalThis.Pedagog = {
    uci: (line) => { session = uciCommand(session, line, io); },
    setOutput: (fn) => { output = fn; },
  };
}
