// The course's steps: which of engine.ts's (Pencil's) declarations each step
// adds, and which it completes (switches from an earlier version in
// overrides/step-NN.ts to pencil's own text). key.js builds the answer
// key from this; docs/course/README.md has a "### Step N. Title" per step.
//
// When pencil gains a declaration, add its id (bun extra/course/key.js
// --ids) to the adds of the step that should teach it.
//
// A step with `fills` has a starter, extra/course/starter/step-NN.ts:
// its adds as given text, except the fills, which the learner writes.
// A filled function keeps its comment and signature but its body throws;
// a filled const keeps its comment and type but is `undefined!`.

export const TITLE = "Build Pedagog Pencil";

export const STEPS = [
  // ---- Part 1. The board
  {
    n: 1, title: "Pieces",
    adds: ['"use strict"', "PieceType", "Piece", "Colour", "WHITE,BLACK",
      "EMPTY,PAWN,KNIGHT,BISHOP", "ROOK,QUEEN,KING", "PIECE_CHARS",
      "opponent", "typeOf", "colourOf", "makePiece"],
    fills: ["PIECE_CHARS", "opponent", "typeOf", "colourOf", "makePiece"],
  },
  {
    n: 2, title: "Squares",
    adds: ["Square", "Index64", "File", "Rank", "FILE_NAMES", "RANK_NAMES",
      "NO_SQUARE", "BOARD_SIZE", "SQUARES", "fileOf", "rankOf", "makeSquare",
      "onBoard", "flipRank", "index64", "squareName", "parseSquare"],
    fills: ["SQUARES", "fileOf", "rankOf", "makeSquare", "onBoard",
      "flipRank", "index64", "squareName", "parseSquare"],
  },
  {
    n: 3, title: "A position from FEN",
    adds: ["Board", "PieceCounts", "KingSquares", "Right", "Rights",
      "Castle", "Position", "STANDARD_START_FEN", "parseFen", "words",
      "castlingRight", "hasRight", "isKingside", "castlingFromFen",
      "toInteger"],
  },
  {
    n: 4, title: "Writing FEN and the board",
    adds: ["toFen", "printBoard"],
  },

  // ---- Part 2. The moves
  {
    n: 5, title: "Moves as numbers",
    adds: ["Move", "MoveType", "NO_MOVE", "FLAG_EP,FLAG_CASTLE", "fromSq",
      "toSq", "promoType", "moveType", "encodeMove", "moveToUci"],
  },
  {
    n: 6, title: "Piece moves",
    adds: ["KNIGHT_OFFSETS", "BISHOP_OFFSETS", "ROOK_OFFSETS",
      "KING_OFFSETS", "PIECE_OFFSETS", "isSlider", "pieceMoves"],
  },
  {
    n: 7, title: "Pawns",
    adds: ["PAWN_STEP", "PAWN_CAPTURE_OFFSETS", "pawnMoves",
      "generateMoves"],
  },
  {
    n: 8, title: "Making a move",
    adds: ["Scratch", "playMove"],
  },
  {
    n: 9, title: "Attacks and check",
    adds: ["SLIDER_RAYS", "isSquareAttacked", "inCheck"],
  },
  {
    n: 10, title: "Legal moves",
    adds: ["makeMove", "legalMoves", "makeLegalMove"],
  },
  {
    n: 11, title: "Castling",
    adds: ["CASTLE_KING_TO", "CASTLE_ROOK_TO", "castlingMoves"],
    completes: ["generateMoves", "playMove", "moveToUci"],
  },
  {
    n: 12, title: "Perft",
    adds: ["Millis", "Io", "perft", "perftDivide"],
  },

  // ---- Part 3. Playing
  {
    n: 13, title: "Talking UCI",
    adds: ["Session", "newSession", "uciCommand", "identify", "setOption",
      "go", "parsePosition", "parseMove", "Bun", "process", "console",
      "performance", "now", "Engine", "isBun", "startup"],
  },
  {
    n: 14, title: "Game over",
    adds: ["samePosition", "drawnByRule", "isDraw"],
  },

  // ---- Part 4. Judging a position
  {
    n: 15, title: "Counting material",
    adds: ["Score", "VALUE", "evaluate"],
  },
  {
    n: 16, title: "Piece-square tables",
    adds: ["PsqTable", "psqBonus", "pieceSquareTables", "PSQ_MG,PSQ_EG",
      "ENDGAME_MATERIAL"],
    completes: ["evaluate"],
  },

  // ---- Part 5. Searching
  {
    n: 17, title: "One move ahead",
    adds: ["Pv", "MAX_PLY", "INF", "MATE", "NO_LINE", "Limits", "Result",
      "Line", "SearchIo", "think", "NO_TIME_LIMIT", "GO_NUMBERS",
      "GoNumber", "Go", "isGoNumber", "parseGo", "isMateScore", "infoLine"],
  },
  {
    n: 18, title: "Negamax",
    adds: ["DRAW", "Search"],
  },
  {
    n: 19, title: "Alpha-beta",
  },
  {
    n: 20, title: "Captures first",
    adds: ["isCapture", "orderMoves"],
  },
  {
    n: 21, title: "Iterative deepening and the clock",
    adds: ["STOPPED", "SKILL_MAX", "MOVE_OVERHEAD", "TIME_RESERVE",
      "limitsFor"],
  },
  {
    n: 22, title: "Listening while thinking",
    adds: ["WorkerGlobalScope", "self", "Worker", "inWorker"],
    completes: ["startup"],
  },

  // ---- Part 6. Pencil's extras
  {
    n: 23, title: "Keys by hand",
    adds: ["LOOK_MOD", "SEED_MAX", "DEFAULT_SEED", "glance", "handKey"],
  },
  {
    n: 24, title: "Skill levels",
    adds: ["LEVEL_SETTINGS", "LevelSettings", "Skill", "skillFor",
      "seesMove", "overlookedRootMoves", "mateOrRandomMove", "givesMate"],
    completes: ["think", "Session", "newSession", "Search", "identify",
      "setOption", "go"],
  },
  {
    n: 25, title: "Bench",
    adds: ["BENCH_DEPTH", "BENCH_FENS", "bench"],
    completes: ["uciCommand"],
  },
];
