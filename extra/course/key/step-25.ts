/*

   CONTENTS
   S1  Search              Constants, search, skill levels, evaluation
   S2  Chess Rules         Squares, moves, draws, attacks, perft
   S3  UCI                 Sessions, options, time, bench, I/O
*/

/* ================================================================
   S1  SEARCH
*/

/* ---- Constants --------------------------------------------------- */

"use strict";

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
/** A move packed into one number by encodeMove(), by bits:
      0-6    from   the square it starts from
      7-13   to     the square it goes to
      14-16  promo  the piece type it promotes to, or 0
      17-18  type   a MoveType */
type Move = number;
const NO_MOVE: Move = 0;
/** How a move is made: 0 normal, en passant, or castling. */
type MoveType = number;
const FLAG_EP: MoveType = 1, FLAG_CASTLE: MoveType = 2;
/** A 0x88 square, rank * 16 + file: a1 0, b1 1 .. h1 7, a2 16 ..
    h8 119; or NO_SQUARE. */
type Square = number;
const NO_SQUARE: Square = -1;
/** A square from 0 (a1) to 63 (h8), rank * 8 + file, whatever the
    board layout. */
type Index64 = number;
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
type PieceType = number;
const EMPTY = 0;
/** A piece type plus colour << 3: white 1..6, black 9..14 (PAWN + 8
    is a black pawn); or EMPTY. */
type Piece = number;
const WHITE = 0, BLACK = 1;
type Colour = typeof WHITE | typeof BLACK;
/** Centipawns, for the side to move: -INF..INF. Mate in N plies
    has the score MATE - N, beyond plus or minus (MATE - MAX_PLY). */
type Score = number;
const INF = 32500;
const MATE = 32000;
const DRAW = 0;
/** Milliseconds, 0 or more. */
type Millis = number;
/** A principal variation (PV): the moves both sides make from here if
    each plays its best, first move first. A chess line, not a text line. */
type Pv = readonly Move[];

const PIECE_CHARS = ".PNBRQK..pnbrqk";
const FILE_NAMES = "abcdefgh";
const RANK_NAMES = "12345678";

const MAX_PLY = 100;              // longest line the search will follow

// ---- The board layout.
const BOARD_SIZE = 128;
/** The 64 squares, a1, b1, ... h8: the order every board walk uses. */
const SQUARES: readonly Square[] = Array.from({ length: 64 },
  (_, i) => makeSquare(i % 8, Math.floor(i / 8)));
/** One square forward for a pawn of each colour. */
const PAWN_STEP: readonly [number, number] = [16, -16];

/* ---- Search ------------------------------------------------------ */

const NO_LINE: Pv = [];

/** How far and how long to search. After softMs no new depth
    starts; at hardMs the search is cut off. 1 <= softMs <= hardMs. */
interface Limits {
  readonly depth: number;
  readonly nodes: number;          // 0 = no limit
  readonly softMs: Millis;
  readonly hardMs: Millis;
}

/** A score and the moves of best play that produce it. */
interface Line {
  readonly score: Score;
  readonly pv: Pv;
}

/** One finished depth: its Line, plus the nodes and time it took. The
    first move of pv is the one to play. */
interface Result extends Line {
  readonly depth: number;
  readonly nodes: number;
  readonly elapsed: Millis;
}

/** What think() needs from the world: a clock, a stop request, and
    a place to report each depth. */
interface SearchIo {
  now(): Millis;
  shouldStop(): boolean;
  onInfo(result: Result): void;
}

const STOPPED: Line = { score: 0, pv: NO_LINE };

/* Returns the Result of the last finished depth of a search of `pos`
   within `limits` (from limitsFor()), played as `skill` (from
   skillFor()). A depth cut short by a stop is thrown away. `io`
   supplies the clock, `now()`; a stop request, `shouldStop()`; and
   `onInfo(result)`, called after every finished depth. Ensures: pv is
   empty when there is no legal move, else starts with a legal move from
   depth 1 or more; that move is the one to play. */
function think(
  pos: Position, limits: Limits, skill: Skill, io: SearchIo,
): Result {
  const startTime = io.now();
  // Step 1. No legal move: nothing to search.
  const rootMoves = legalMoves(pos);
  if (rootMoves.length === 0)
    return {
      depth: 0, score: 0, nodes: 0, elapsed: 0, pv: NO_LINE,
    };

  // Step 2. Level 1 moves at random.
  if (skill.level === 1) {
    const move = mateOrRandomMove(pos, skill, rootMoves);
    const result = {
      depth: 1, score: 0, nodes: rootMoves.length, elapsed: 0, pv: [move],
    };
    io.onInfo(result);
    return result;
  }

  // Step 3. The root moves this skill overlooks, its depth, and how a
  // finished depth is reported.
  const unseen = overlookedRootMoves(pos, skill, rootMoves);
  const maxDepth = Math.min(limits.depth, skill.depth);
  const search = new Search(limits, skill, io, unseen, startTime);
  const report = (depth: number, { score, pv }: Line): Result => {
    const result = {
      depth, score, nodes: search.nodes,
      elapsed: Math.round(io.now() - startTime), pv,
    };
    io.onInfo(result);
    return result;
  };

  // Step 4. Iterative deepening: depth 1, 2, ... until a limit.
  // Invariant: `bestDepth` is the last finished depth. Depth 1 always
  // finishes (no limit is checked before depth 2) and, as a root move
  // is always noticed, its line has a first move.
  let bestDepth = report(1, search.root(pos, 1));
  for (let depth = 2; depth <= maxDepth; depth++) {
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
  readonly skill: Skill;
  readonly io: SearchIo;
  readonly unseen: readonly Move[];
  readonly startTime: Millis;
  nodes = 0;
  stopped = false;
  rootDepth = 0;

  /* Makes a search with no nodes counted yet. */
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
     line, if any, starts with a legal, noticed move, and its score
     beats alpha. Once stopped, STOPPED: throw the line away. */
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

  /* Returns true if the player fails to notice `move`, made at `ply`
     and leading to `next`. At the root, think() chose the overlooked
     moves in advance; at any other ply, seesMove() decides. */
  overlooks(next: Position, move: Move, ply: number): boolean {
    return ply === 0
      ? this.unseen.includes(move)
      : !seesMove(next, this.skill, move);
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

/* ---- Move ordering ----------------------------------------------- */
/* Returns the moves as a new array: captures (and promotions) first,
   then the quiet moves. Each group goes by the square moved from, a1,
   b1 ... h8, then the square moved to, the same way, then queen, rook,
   bishop, knight promotions: an order that can be followed by hand,
   which matters as the first of equal moves is kept. Castling goes to
   its rook's square. */
function orderMoves(pos: Position, moves: readonly Move[]): Move[] {
  const byBoard = (a: Move, b: Move) =>
    index64(fromSq(a)) - index64(fromSq(b)) ||
    index64(toSq(a)) - index64(toSq(b)) ||
    promoType(b) - promoType(a);
  return [
    ...moves.filter((move) => isCapture(pos, move)).sort(byBoard),
    ...moves.filter((move) => !isCapture(pos, move)).sort(byBoard),
  ];
}

/* ---- Skill levels ------------------------------------------------ */

const SKILL_MAX = 10;

/* Looks are worked out mod 97, a prime: every move changes the key,
   and every seed 1-96 sends the 97 keys to 97 different looks. */
const LOOK_MOD = 97;
const SEED_MAX = LOOK_MOD - 1;
const DEFAULT_SEED = 1;              // Skill_Seed's default: look = key

/* Each level's depth, in plies, and its visions, out of 97: a move
   whose look (0..96) is below the vision is noticed, so 97 notices
   everything. A check has its own vision. The visions are tuned by
   engine-pencil/TUNING.md toward each level's target rating. Level n
   is at index n - 1; level 1, the random mover, ignores its settings. */
const LEVEL_SETTINGS: readonly LevelSettings[] = [
  //                                        level  target
  { depth: 0, vision:  0, checkVision:  0 },  //  1
  { depth: 3, vision: 76, checkVision: 65 },  //  2    945
  { depth: 3, vision: 82, checkVision: 73 },  //  3   1046
  { depth: 3, vision: 87, checkVision: 81 },  //  4   1148
  { depth: 3, vision: 92, checkVision: 88 },  //  5   1249
  { depth: 4, vision: 89, checkVision: 83 },  //  6   1350
  { depth: 4, vision: 95, checkVision: 90 },  //  7   1451
  { depth: 5, vision: 90, checkVision: 85 },  //  8   1553
  { depth: 5, vision: 95, checkVision: 85 },  //  9   1654
  { depth: 6, vision: 97, checkVision: 86 },  // 10   1755
];

/** A level's three knobs. */
interface LevelSettings {
  readonly depth: number;          // plies it looks ahead
  readonly vision: number;         // chance, out of 97, of noticing a move
  readonly checkVision: number;    // chance, out of 97, of noticing a check
}

/** One seeded opponent: a level's settings. */
interface Skill extends LevelSettings {
  readonly level: number;
  readonly captureVision: number;  // chance, out of 97, of noticing a capture
  readonly seed: number;           // 1..SEED_MAX
}

/* Returns the skill for a Skill_Level (clamped to 1..SKILL_MAX) and a
   Skill_Seed (wrapped into 1..SEED_MAX, so any whole number is a seed):
   its level's settings. A capture is noticed as often as with two looks
   at the vision, a second chance: v x (2 - v / 97). */
function skillFor(level: number, seed: number): Skill {
  const clamped = Math.min(SKILL_MAX, Math.max(1, Math.trunc(level)));
  const settings = LEVEL_SETTINGS[clamped - 1];
  const { vision } = settings;
  return Object.freeze({
    ...settings,
    level: clamped,
    captureVision: Math.round(vision * (2 * LOOK_MOD - vision) / LOOK_MOD),
    seed: ((Math.trunc(seed) - 1) % SEED_MAX + SEED_MAX) % SEED_MAX + 1,
  });
}

/* Returns true if the player notices `move`. `after` is the position
   the move leads to, so its key, whether it gives check and what it
   captured are known. The move gets one look, 0..96: the key after it
   plus the square of its from-square's number (a1 = 1 ... h8 = 64),
   glanced at. Moves that change the key alike (every one-step pawn
   push) still look different, and squaring keeps neighbouring squares'
   looks apart for every seed. Each kind of move has its own vision:
     check    the check vision (even if it also captures)
     capture  the capture vision
     quiet    the vision */
function seesMove(after: Position, skill: Skill, move: Move): boolean {
  const from = index64(fromSq(move)) + 1;
  const look = glance(handKey(after) + from * from, skill.seed);
  const capture = after.capturedPiece !== EMPTY || moveType(move) === FLAG_EP;
  if (inCheck(after)) return look < skill.checkVision;
  if (capture) return look < skill.captureVision;
  return look < skill.vision;
}

/* Returns the root moves the player overlooks; none if it would
   overlook them all. */
function overlookedRootMoves(
  pos: Position, skill: Skill, rootMoves: readonly Move[],
): Move[] {
  const unseen = rootMoves.filter((move) =>
    !seesMove(makeLegalMove(pos, move), skill, move));
  return unseen.length === rootMoves.length ? [] : unseen;
}

/* Returns the level 1 move: a random legal move from `moves`, unless
   one mates on the spot. The random move is the one at the look,
   counting round the moves in orderMoves() order from 0. */
function mateOrRandomMove(
  pos: Position, skill: Skill, moves: readonly Move[],
): Move {
  const ordered = orderMoves(pos, moves);
  return ordered.find((move) => givesMate(pos, move)) ??
    ordered[glance(handKey(pos), skill.seed) % ordered.length];
}

/* Returns a look, 0..96: `key` times the seed, mod 97. By hand, mod 97
   is easy because 100 = 97 + 3: abcd becomes 3 x ab + cd, until under
   97 (2209 -> 3 x 22 + 9 = 75). */
function glance(key: number, seed: number): number {
  return (key * seed) % LOOK_MOD;
}

/* Returns a key for `pos` that can be worked out by hand: each piece's
   code (P = 1 ... K = 6, p = 9 ... k = 14) times its square's number
   (a1 = 1 ... h8 = 64), summed, mod 97. A move changes it by code
   x (to - from), less a captured piece's code x its square. */
function handKey(pos: Position): number {
  let key = 0;
  for (const sq of SQUARES) key += pos.board[sq] * (index64(sq) + 1);
  return key % LOOK_MOD;
}

/* ---- Evaluation -------------------------------------------------- */

/** Piece-square bonuses, by piece * 64 + index64(sq). */
type PsqTable = Int16Array;

/* Pencil: every number a multiple of 10, so evaluate() can be done
   by hand. Material is the same in the middlegame and the endgame. */
const VALUE: readonly number[] = [0, 100, 300, 300, 500, 900, 0];
/* With the knights, bishops, rooks, and queens of both sides worth
   ENDGAME_MATERIAL or less (6200 at the start), the endgame bonuses
   apply; above it, the middlegame ones. A hard switch: no blend. */
const ENDGAME_MATERIAL = 2200;

/* Returns the bonus for a white piece of `pieceType` on file f, rank r
   (0 = rank 1), as [middlegame, endgame]. `c` runs from -2 on the rim
   to +1 on the four centre squares. */
function psqBonus(
  pieceType: PieceType, f: File, r: Rank,
): readonly [mg: Score, eg: Score] {
  const fromCentre = Math.max(Math.abs(2 * f - 7), Math.abs(2 * r - 7));
  const c = 1 - Math.floor((fromCentre - 1) / 2);
  const undeveloped = r === 0 ? -10 : 0;
  switch (pieceType) {
    case PAWN: {
      const centrePawn = (f === 3 || f === 4) && (r === 3 || r === 4);
      return [centrePawn ? 10 : 0, (r - 1) * 10];
    }
    case KNIGHT:
    case BISHOP: return [c * 10 + undeveloped, c * 10];
    case ROOK: return r === 6 ? [20, 20] : [0, 0];
    case QUEEN: return [0, c * 10];
    case KING:
    default: {
      const wing = f <= 2 || f >= 5 ? 20 : 0;
      return [wing - Math.min(r, 2) * 20, c * 20];
    }
  }
}

/* Returns psqBonus() for every piece and square, looked up as
   [piece * 64 + index64(sq)] and signed by colour: white as is, black
   mirrored and negated. */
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

/* Returns the static evaluation of `pos`, in centipawns for the side to
   move: material plus the middlegame or the endgame bonuses, by how
   much material other than pawns is left. */
function evaluate(pos: Position): Score {
  const board = pos.board;
  let material = 0, pieces = 0; // material: white minus black
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    const pieceType = typeOf(piece);
    material += (colourOf(piece) === WHITE ? 1 : -1) * VALUE[pieceType];
    if (pieceType !== PAWN) pieces += VALUE[pieceType];
  }
  const table = pieces <= ENDGAME_MATERIAL ? PSQ_EG : PSQ_MG;
  let score = material;
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece !== EMPTY) score += table[piece * 64 + index64(sq)];
  }
  return pos.sideToMove === WHITE ? score : -score;
}

/* ================================================================
   S2  CHESS RULES AND POSITION
*/

/* ---- Pieces ------------------------------------------------------ */
/* Returns the other colour. */
function opponent(colour: Colour): Colour {
  return colour === WHITE ? BLACK : WHITE;
}
/* Returns the type of `piece`, PAWN to KING (EMPTY for an empty square). */
function typeOf(piece: Piece): PieceType {
  return piece & 7;
}
/* Returns the colour of `piece`, which must not be EMPTY. */
function colourOf(piece: Piece): Colour {
  return (piece >> 3) as Colour;
}
/* Returns the piece of `pieceType` and `colour`, packed: type | colour << 3. */
function makePiece(pieceType: PieceType, colour: Colour): Piece {
  return pieceType | (colour << 3);
}

/* ---- Squares ----------------------------------------------------- */
/* Returns the file of `sq`, 0 (a) to 7 (h). */
function fileOf(sq: Square): File {
  return sq & 7;
}
/* Returns the rank of `sq`, 0 (rank 1) to 7 (rank 8). */
function rankOf(sq: Square): Rank {
  return sq >> 4;
}
/* Returns the square on `file` and `rank`. */
function makeSquare(file: File, rank: Rank): Square {
  return rank * 16 + file;
}
/* Returns true if `sq` is on the board. Off-board 0x88 squares have bit
   3 or 7 set. */
function onBoard(sq: Square): boolean {
  return (sq & 0x88) === 0;
}
/* Returns the same square seen from black's side: a1 <-> a8. */
function flipRank(sq: Square): Square {
  return makeSquare(fileOf(sq), 7 - rankOf(sq));
}
/* Returns the index of `sq` from 0 (a1) to 63 (h8). */
function index64(sq: Square): Index64 {
  return rankOf(sq) * 8 + fileOf(sq);
}

/* ---- Moves ------------------------------------------------------- */
/* Returns the square `move` starts from. */
function fromSq(move: Move): Square {
  return move & 127;
}
/* Returns the square `move` goes to. For castling, the rook's square. */
function toSq(move: Move): Square {
  return (move >> 7) & 127;
}
/* Returns the piece type `move` promotes to, or 0. */
function promoType(move: Move): PieceType {
  return (move >> 14) & 7;
}
/* Returns the kind of `move`: 0 (normal), FLAG_EP, or FLAG_CASTLE. */
function moveType(move: Move): MoveType {
  return (move >> 17) & 3;
}
/* Returns the four parts of a move packed into one number: `from` in
   bits 0-6, `to` in 7-13, `promo` in 14-16, `type` in 17-18. */
function encodeMove(
  from: Square, to: Square, promo: PieceType, type: MoveType,
): Move {
  return from | (to << 7) | (promo << 14) | (type << 17);
}

/* Returns the algebraic name of `sq`, such as "e4". */
function squareName(sq: Square): string {
  return FILE_NAMES[fileOf(sq)] + RANK_NAMES[rankOf(sq)];
}
/* Returns the square named by `str`, such as "e4". */
function parseSquare(str: string): Square {
  return makeSquare(FILE_NAMES.indexOf(str[0]), RANK_NAMES.indexOf(str[1]));
}

/* Returns true if `move` takes a piece or promotes. Castling ("king
   takes own rook") does not count. */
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
/** One castling right: 0 white kingside, 1 white queenside, 2 black
    kingside, 3 black queenside. Rights: a set of them, bit 1 << right,
    0..15. */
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
  readonly gamePly: number;
  readonly capturedPiece: Piece;
  readonly previous: Position | null;
}

/* Returns the kingside or queenside castling Right of `colour`. */
function castlingRight(colour: Colour, kingside: boolean): Right {
  return colour * 2 + (kingside ? 0 : 1);
}
/* Returns true if `right` is among `rights`. */
function hasRight(rights: Rights, right: Right): boolean {
  return ((rights >> right) & 1) !== 0;
}
/* Returns true if `right` is a kingside right. */
function isKingside(right: Right): boolean {
  return right % 2 === 0;
}

// Where king and rook land, by Right: g1 c1 g8 c8, f1 d1 f8 d8.
const CASTLE_KING_TO: readonly Square[] =
  [makeSquare(6, 0), makeSquare(2, 0), makeSquare(6, 7), makeSquare(2, 7)];
const CASTLE_ROOK_TO: readonly Square[] =
  [makeSquare(5, 0), makeSquare(3, 0), makeSquare(5, 7), makeSquare(3, 7)];

/* The scratch copy of a position that playMove() turns into the next
   one. Its board, piece counts, and king squares change together:
   lift() and put() keep them in step. */
class Scratch {
  readonly board: Board;
  readonly pieceCount: PieceCounts;
  readonly kingSq: [Square, Square];

  /* Copies `pos`: its board, piece counts, and king squares. */
  constructor(pos: Position) {
    this.board = pos.board.slice();
    this.pieceCount = pos.pieceCount.slice();
    this.kingSq = [pos.kingSq[0], pos.kingSq[1]];
  }

  /* Takes the piece off square `sq` and returns its value. */
  lift(sq: Square): Piece {
    const piece = this.board[sq];
    this.board[sq] = EMPTY;
    this.pieceCount[piece]--;
    if (typeOf(piece) === KING) this.kingSq[colourOf(piece)] = NO_SQUARE;
    return piece;
  }

  /* Puts `piece` on the empty square `sq`. */
  put(sq: Square, piece: Piece): void {
    this.board[sq] = piece;
    this.pieceCount[piece]++;
    if (typeOf(piece) === KING) this.kingSq[colourOf(piece)] = sq;
  }
}

/* Returns the position after `move`, legal or not: chess's moves, with
   no test of king safety (makeMove() adds it). `pos` itself is not
   changed. Movement rules are the generator's responsibility, not
   validated here. */
function playMove(pos: Position, move: Move): Position {
  const from = fromSq(move), to = toSq(move);
  const promotion = promoType(move), type = moveType(move);
  const us = pos.sideToMove, them = opponent(us);

  // Step 1. Copy.
  const scratch = new Scratch(pos);
  let epSquare = NO_SQUARE, capturedPiece = EMPTY;
  let halfmoveClock = pos.halfmoveClock + 1;

  // Step 2. Move the pieces: castle, or capture, move, and promote.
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

/* Returns the position after `move`, or null if the move leaves our
   king in check. A side with no king (as in horde) is never in check. */
function makeMove(pos: Position, move: Move): Position | null {
  const next = playMove(pos, move);
  const king = next.kingSq[pos.sideToMove];
  const attacked = king !== NO_SQUARE &&
    isSquareAttacked(next.board, king, next.sideToMove);
  return attacked ? null : next;
}

/* Returns the position after `move`, which the caller knows is legal. */
function makeLegalMove(pos: Position, move: Move): Position {
  const next = makeMove(pos, move);
  if (next === null) throw new Error("illegal move " + move);
  return next;
}

/* Returns true if the side to move is in check. A side with no king is
   never in check. */
function inCheck(pos: Position): boolean {
  const us = pos.sideToMove, king = pos.kingSq[us];
  return king !== NO_SQUARE && isSquareAttacked(pos.board, king, opponent(us));
}

/* Returns true if the legal `move` checkmates at once. */
function givesMate(pos: Position, move: Move): boolean {
  const after = makeLegalMove(pos, move);
  return legalMoves(after).length === 0 && inCheck(after);
}

/* Returns true if `a` and `b` are the same position for repetition: the
   same pieces on the same squares, castling rights, and en passant
   square. (isDraw() only compares positions with the same side to
   move.) */
function samePosition(a: Position, b: Position): boolean {
  if (a.castlingRights !== b.castlingRights) return false;
  if (a.epSquare !== b.epSquare) return false;
  for (let sq = 0; sq < BOARD_SIZE; sq++) {
    if (a.board[sq] !== b.board[sq]) return false;
  }
  return true;
}

/* Returns true if `pos` is drawn by the fifty-move rule or by
   repetition (once is enough inside the search). Repetitions are looked
   for among earlier positions with the same side to move, 2, 4, 6...
   plies back, but not past the last capture or pawn move, nor past the
   first position (gamePly plies back). */
function drawnByRule(pos: Position): boolean {
  if (pos.halfmoveClock >= 100) return true;
  const reach = Math.min(pos.halfmoveClock, pos.gamePly);
  for (let back = 2, earlier = pos; back <= reach; back += 2) {
    earlier = earlier.previous!.previous!;
    if (samePosition(earlier, pos)) return true;
  }
  return false;
}

/* Returns true if `pos` is a draw in chess: by rule (drawnByRule()), or
   by insufficient material (bare kings, or a single minor piece). */
function isDraw(pos: Position): boolean {
  if (drawnByRule(pos)) return true;
  const n = pos.pieceCount;
  /* Returns the number of pieces of `pieceType` that both sides have. */
  function count(pieceType: PieceType): number {
    return n[makePiece(pieceType, WHITE)] + n[makePiece(pieceType, BLACK)];
  }
  const minors = count(KNIGHT) + count(BISHOP);
  return count(PAWN) + count(ROOK) + count(QUEEN) === 0 && minors <= 1;
}

/* ---- Move notation ----------------------------------------------- */
/* Returns the UCI text of `move`, such as "e2e4" or "e7e8q". Castling
   is "e1g1" in standard chess and king-takes-rook ("e1h1") in Chess960. */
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

/* Returns the legal move of pos written as `str`, or NO_MOVE. Castling
   is accepted in either notation. */
function parseMove(pos: Position, str: string, chess960: boolean): Move {
  for (const move of legalMoves(pos)) {
    if (moveToUci(move, chess960) === str) return move;
    const castles = moveType(move) === FLAG_CASTLE;
    if (castles && moveToUci(move, !chess960) === str) return move;
  }
  return NO_MOVE;
}

/* Returns the legal moves of pos, as a new array. */
function legalMoves(pos: Position): Move[] {
  return generateMoves(pos)
    .filter((move) => makeMove(pos, move) !== null);
}

/* ---- Move generation --------------------------------------------- */

const KNIGHT_OFFSETS: readonly number[] = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_OFFSETS: readonly number[] = [-17, -15, 15, 17];
const ROOK_OFFSETS: readonly number[] = [-16, -1, 1, 16];
/** A king steps, and a queen slides, as a bishop or a rook does. */
const KING_OFFSETS: readonly number[] = [...BISHOP_OFFSETS, ...ROOK_OFFSETS];
/** By piece type; pawns have pawnMoves(). */
const PIECE_OFFSETS: readonly (readonly number[])[] = [
  [], [], KNIGHT_OFFSETS, BISHOP_OFFSETS,
  ROOK_OFFSETS, KING_OFFSETS, KING_OFFSETS,
];
/** By colour: the two diagonal steps of a capturing pawn, one step
    forward and one file aside. */
const PAWN_CAPTURE_OFFSETS: readonly (readonly number[])[] =
  PAWN_STEP.map((step) => [step - 1, step + 1]);
/** Each slider with the rays it moves along (a queen moves along both). */
const SLIDER_RAYS: readonly (readonly [PieceType, readonly number[]])[] =
  [[BISHOP, BISHOP_OFFSETS], [ROOK, ROOK_OFFSETS]];

/* Returns true if `pieceType` is a slider: bishop, rook, or queen. */
function isSlider(pieceType: PieceType): boolean {
  return pieceType === BISHOP || pieceType === ROOK || pieceType === QUEEN;
}

/* Returns the moves of the knight, bishop, rook, queen, or king of the
   side to move on `from`: along each of its offsets, a step (or, for a
   slider, a slide) to an empty square or onto an enemy piece. */
function pieceMoves(pos: Position, from: Square): Move[] {
  const board = pos.board, them = opponent(pos.sideToMove);
  const pieceType = typeOf(board[from]), slides = isSlider(pieceType);
  const moves: Move[] = [];
  for (const offset of PIECE_OFFSETS[pieceType]) {
    for (let to = from + offset; onBoard(to); to += offset) {
      const occupant = board[to];
      if (occupant === EMPTY) moves.push(encodeMove(from, to, 0, 0));
      else {
        if (colourOf(occupant) === them) moves.push(encodeMove(from, to, 0, 0));
        break;
      }
      if (!slides) break;
    }
  }
  return moves;
}

/* Returns the moves of the side to move's pawn on `from`: a push, a
   double push from its first rank, captures, and en passant. A move to
   the last rank is four promotions, queen first. */
function pawnMoves(pos: Position, from: Square): Move[] {
  const board = pos.board, us = pos.sideToMove, them = opponent(us);
  const up = PAWN_STEP[us];
  const startRank = us === WHITE ? 1 : 6, promoRank = us === WHITE ? 7 : 0;
  const moves: Move[] = [];
  const add = (to: Square, type: MoveType): void => {
    if (rankOf(to) === promoRank) {
      for (let promo = QUEEN; promo >= KNIGHT; promo--)
        moves.push(encodeMove(from, to, promo, 0));
    } else moves.push(encodeMove(from, to, 0, type));
  };
  const push = from + up;
  if (board[push] === EMPTY) {
    add(push, 0);
    if (rankOf(from) === startRank && board[push + up] === EMPTY)
      add(push + up, 0);
  }
  for (const offset of PAWN_CAPTURE_OFFSETS[us]) {
    const to = from + offset;
    if (!onBoard(to)) continue;
    const occupant = board[to];
    if (occupant !== EMPTY && colourOf(occupant) === them) add(to, 0);
    else if (to === pos.epSquare) add(to, FLAG_EP);
  }
  return moves;
}

/* Returns the side to move's castling moves, king takes rook: for each
   right it still has, the squares between king, rook, and where they
   land empty, and the king's path not attacked. */
function castlingMoves(pos: Position): Move[] {
  const board = pos.board, us = pos.sideToMove, them = opponent(us);
  const moves: Move[] = [];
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

/* Returns the pseudo-legal moves of pos for the side to move, as a new
   array: each piece's, square by square, then castling. King safety is
   checked by makeMove(). */
function generateMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  for (const sq of SQUARES) {
    const piece = pos.board[sq];
    if (piece === EMPTY || colourOf(piece) !== pos.sideToMove) continue;
    const own = typeOf(piece) === PAWN
      ? pawnMoves(pos, sq) : pieceMoves(pos, sq);
    for (const move of own) moves.push(move);
  }
  for (const move of castlingMoves(pos)) moves.push(move);
  return moves;
}

/* ---- Attacks ----------------------------------------------------- */
/* Returns true if square `sq` of `board` is attacked by colour `by`.
   Looks outward from it: a pawn, knight, or king of that colour at the
   right offset, or, along each ray, a slider that moves this way (or a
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
/* Returns the number of leaf nodes of `pos` to `depth`. */
function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  let count = 0;
  for (const move of generateMoves(pos)) {
    const next = makeMove(pos, move);
    if (next !== null) count += perft(next, depth - 1);
  }
  return count;
}

/* Prints the perft count to `depth` after each legal move of `pos`,
   then the total, the time, and the speed. */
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

/* ---- FEN --------------------------------------------------------- */

/* UCI's "position startpos" means this standard position, even with
   UCI_Chess960 on: a GUI sends a Chess960 start as "position fen
   ...". */
const STANDARD_START_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/* Returns a new position from a FEN string, with no earlier positions.
   A side may have no king. */
function parseFen(fen: string): Position {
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
    board, kingSq, pieceCount, sideToMove, castlingRights, castle,
    epSquare, halfmoveClock: toInteger(parts[4], 0),
    gamePly: 0, capturedPiece: EMPTY, previous: null,
  };
}

/* Returns the castling rights and Castle that the FEN castling field
   gives, for a loaded board and king squares. */
function castlingFromFen(board: Board, kingSq: KingSquares, field: string):
  { castlingRights: Rights; castle: Castle } {
  // Returns the first file, walking from `edge` towards `kingFile`,
  // that holds `rook` on `rank`; -1 if there is none.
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

/* Returns the FEN string for pos. Castling rights are written as file
   letters only for Chess960 rooks that are not in the corners. */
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

/* ================================================================
   S3  UCI
*/

/** Everything the engine remembers between UCI commands. */
interface Session {
  readonly pos: Position;
  readonly skill: Skill;
  readonly chess960: boolean;
}

/** How uciCommand talks to the world: output, a clock, and a stop request. */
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
/* Returns true if `word` is a numbered field of a "go" command. */
function isGoNumber(word: string): word is GoNumber {
  return (GO_NUMBERS as readonly string[]).includes(word);
}

/* Returns the words of a line, split at runs of whitespace. */
function words(line: string): string[] {
  return line.trim().split(/\s+/);
}

/* Returns `text` as a whole decimal integer, or `fallback` if it is not one. */
function toInteger(text: string | undefined, fallback: number): number {
  return text !== undefined && /^[+-]?\d+$/.test(text)
    ? Number(text) : fallback;
}

/* Returns the session a fresh engine starts in: the starting position,
   at SKILL_MAX, not Chess960. */
function newSession(): Session {
  return {
    pos: parseFen(STANDARD_START_FEN),
    skill: skillFor(SKILL_MAX, DEFAULT_SEED),
    chess960: false,
  };
}

/* Carries out one UCI command and returns the session it leaves. "stop"
   is left to the I/O layer, which handles it while searching; "quit" is
   echoed back so the I/O layer knows the queue is drained. Unknown
   commands are ignored. */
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
      return { ...session, pos: parseFen(STANDARD_START_FEN) };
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
    case "key":
      io.out(`key ${handKey(pos)}`);
      return session;
    default:
      return session;
  }
}

/* Answers "uci": prints the engine's name and author, then its options:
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

/* Returns the session after "setoption name <name> value <value>".
   Hash, Threads, and unknown options leave it as it is. */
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

/* Answers "go ...": searches the session's position within the limits
   the command gives, reports each depth, then the best move ("0000"
   when there is no legal move). */
function go(session: Session, tokens: readonly string[], io: Io): void {
  const { pos, skill, chess960 } = session;
  const limits = limitsFor(parseGo(tokens), pos.sideToMove, skill.level);
  const result = think(pos, limits, skill, {
    now: io.now,
    shouldStop: io.shouldStop,
    onInfo: (info) => io.out(infoLine(info, chess960)),
  });
  const best = result.pv.length > 0
    ? moveToUci(result.pv[0], chess960) : "0000";
  io.out("bestmove " + best);
}

/* Returns a new position from the arguments of a UCI "position"
   command: "startpos" or "fen <FEN>", optionally followed by
   "moves ...". An unknown move is skipped. */
function parsePosition(spec: string, chess960: boolean): Position {
  const tokens = words(spec);
  const movesAt = tokens.indexOf("moves");
  const end = movesAt >= 0 ? movesAt : tokens.length;
  const fen = tokens[0] === "fen"
    ? tokens.slice(1, end).join(" ") : STANDARD_START_FEN;
  const moves = tokens.slice(end + 1);
  return moves.reduce((pos, str) => {
    const move = parseMove(pos, str, chess960);
    return move !== NO_MOVE ? makeLegalMove(pos, move) : pos;
  }, parseFen(fen));
}

/* Returns the numbers of a "go" command, e.g. { wtime: 60000,
   winc: 1000 }. Unknown words are skipped. */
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

/* Returns true if `score` is a mate score, not an evaluation. */
function isMateScore(score: Score): boolean {
  return Math.abs(score) >= MATE - MAX_PLY;
}

/* Returns the UCI "info" line for one finished depth of think(). */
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

/* ---- Time management --------------------------------------------- */
/* Two time budgets: a soft one (start no depth after it) and a hard
   one (abort the search). Below SKILL_MAX the clock is ignored. */
const NO_TIME_LIMIT: Millis = 2 ** 31 - 1; // about 25 days
const MOVE_OVERHEAD: Millis = 20;
const TIME_RESERVE: Millis = 1000;   // the first second is never spent

/* Returns the search limits for a "go" command `go`, with `side` to
   move, playing at `level`. Below the top level, and on "go infinite",
   the clock is ignored: the search runs until its depth, its nodes, or
   "stop". */
function limitsFor(go: Go, side: Colour, level: number): Limits {
  const untimed: Limits = {
    depth: go.depth || MAX_PLY, nodes: go.nodes ?? 0,
    softMs: NO_TIME_LIMIT, hardMs: NO_TIME_LIMIT,
  };
  if (level < SKILL_MAX || go.infinite) return untimed;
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
  const planned = Math.max(1,
    Math.floor(usable / movesToGo) + incShare - MOVE_OVERHEAD);
  const budget = Math.floor(usable / 4) + incShare - MOVE_OVERHEAD;
  const hardMs = Math.max(1, Math.min(2 * planned, budget));
  return { ...untimed, softMs: Math.min(planned, hardMs), hardMs };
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

/* Searches every BENCH_FENS position to `depth` at SKILL_MAX and prints
   the node count of each, then the totals OpenBench reads. */
function bench(depth: number, io: Io): void {
  const skill = skillFor(SKILL_MAX, DEFAULT_SEED);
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

/* Prints the board and its FEN: the "d" command. */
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
}

/* ---- Start-up and I/O -------------------------------------------- */

// Just enough of the hosts' APIs for the type checker: Bun, a worker,
// and the page. (Declarations only; they vanish with the types.)
declare const Bun: { readonly isMainThread: boolean; readonly main: string };
declare const process: {
  readonly argv: readonly string[];
  exit(code: number): never;
};
declare const console: { log(line: string): void } & AsyncIterable<string>;
declare const performance: { now(): number };

/* Returns the time in milliseconds from a high-resolution clock. */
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
declare var Engine: {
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
     answers "stop", "quit", and (while searching) "isready" itself.
     When stdin closes, the worker finishes its queue, then exits.
   - The worker, which runs uciCommand(), with a stop flag of its own
     until the main thread's shared one arrives.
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
