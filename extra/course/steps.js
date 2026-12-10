// The course's steps: which of engine-pencil.ts's declarations each step
// adds, and which it completes (switches from an earlier version in
// overrides/step-NN.ts to pencil's own text). key.js builds the answer
// key from this; docs/course/README.md has a "### Step N. Title" per step.
//
// When pencil gains a declaration, add its id (bun extra/course/key.js
// --ids) to the adds of the step that should teach it.

export const TITLE = "Build Pedagog Pencil";

export const STEPS = [
  // ---- Part 1. The board
  {
    n: 1, title: "Pieces",
    adds: ['"use strict"', "PieceType", "Piece", "Colour", "WHITE,BLACK",
      "EMPTY,PAWN,KNIGHT,BISHOP", "ROOK,QUEEN,KING", "PIECE_CHARS",
      "opponent", "typeOf", "colourOf", "makePiece"],
  },
  {
    n: 2, title: "Squares",
    adds: ["Square", "Index64", "File", "Rank", "FILE_NAMES", "RANK_NAMES",
      "NO_SQUARE", "BOARD_SIZE", "SQUARES", "fileOf", "rankOf", "makeSquare",
      "onBoard", "flipRank", "index64", "squareName", "parseSquare"],
  },
  {
    n: 3, title: "A position from FEN",
    adds: ["Board", "PieceCounts", "KingSquares", "Position",
      "STANDARD_START_FEN", "parseFen", "words"],
  },
  {
    n: 4, title: "Printing the board",
    adds: ["printBoard"],
  },
  {
    n: 5, title: "The rest of FEN",
    adds: ["Right", "Rights", "Castle", "castlingRight", "hasRight",
      "isKingside", "castlingFromFen", "toFen", "toInteger"],
  },

  // ---- Part 2. The moves
  {
    n: 6, title: "Moves as numbers",
    adds: ["Move", "MoveType", "NO_MOVE", "FLAG_EP,FLAG_CASTLE", "fromSq",
      "toSq", "promoType", "moveType", "encodeMove", "moveToUci"],
  },
  {
    n: 7, title: "Knights and kings",
    adds: ["KNIGHT_OFFSETS", "BISHOP_OFFSETS", "ROOK_OFFSETS",
      "KING_OFFSETS", "PIECE_OFFSETS", "generateMoves"],
  },
  {
    n: 8, title: "Sliding pieces",
    adds: ["isSlider"],
  },
  {
    n: 9, title: "Pawns",
    adds: ["PAWN_STEP", "PAWN_CAPTURE_OFFSETS"],
  },
  {
    n: 10, title: "Making a move",
    adds: ["Scratch", "playMove"],
  },
  {
    n: 11, title: "Attacks and check",
    adds: ["SLIDER_RAYS", "isSquareAttacked", "inCheck"],
  },
  {
    n: 12, title: "Legal moves",
    adds: ["makeMove", "legalMoves", "makeLegalMove"],
  },
  {
    n: 13, title: "En passant",
  },
  {
    n: 14, title: "Castling",
    adds: ["CASTLE_KING_TO", "CASTLE_ROOK_TO"],
    completes: ["generateMoves", "playMove"],
  },
  {
    n: 15, title: "Perft",
    adds: ["Millis", "Io", "perft", "perftDivide"],
  },

  // ---- Part 3. Playing
  {
    n: 16, title: "Talking UCI",
    adds: ["Session", "newSession", "uciCommand", "identify", "go",
      "parsePosition", "parseMove", "Bun", "process", "console",
      "performance", "now", "Engine", "isBun", "startup"],
  },
  {
    n: 17, title: "Game over",
    adds: ["samePosition", "drawnByRule", "isDraw"],
  },

  // ---- Part 4. Judging a position
  {
    n: 18, title: "Counting material",
    adds: ["Score", "VALUE", "evaluate"],
  },
  {
    n: 19, title: "Piece-square tables",
    adds: ["PsqTable", "psqBonus", "pieceSquareTables", "PSQ_MG,PSQ_EG"],
  },
  {
    n: 20, title: "The endgame switch",
    adds: ["PHASE_WEIGHT", "ENDGAME_PHASE"],
    completes: ["evaluate"],
  },

  // ---- Part 5. Searching
  {
    n: 21, title: "One move ahead",
    adds: ["Pv", "MAX_PLY", "INF", "MATE", "MATE_IN_MAX_PLY", "NO_LINE",
      "Limits", "Result", "Line", "SearchIo", "think", "NO_TIME_LIMIT",
      "GO_NUMBERS", "GoNumber", "Go", "isGoNumber", "parseGo",
      "isMateScore", "infoLine"],
  },
  {
    n: 22, title: "Negamax",
    adds: ["DRAW", "Search"],
  },
  {
    n: 23, title: "Mates and draws",
  },
  {
    n: 24, title: "Alpha-beta",
  },
  {
    n: 25, title: "Captures first",
    adds: ["isCapture", "orderMoves"],
  },
  {
    n: 26, title: "Iterative deepening",
  },
  {
    n: 27, title: "The clock",
    adds: ["STOPPED", "SKILL_MAX", "MOVE_OVERHEAD", "TIME_RESERVE",
      "limitsFor"],
  },
  {
    n: 28, title: "Listening while thinking",
    adds: ["WorkerGlobalScope", "self", "Worker", "inWorker"],
    completes: ["startup"],
  },

  // ---- Part 6. Pencil's extras
  {
    n: 29, title: "Chess960",
    adds: ["setOption"],
    completes: ["castlingFromFen", "toFen", "moveToUci"],
  },
  {
    n: 30, title: "Keys by hand",
    adds: ["LOOK_MOD", "SEED_MAX", "DEFAULT_SEED", "glance", "handKey"],
  },
  {
    n: 31, title: "Skill levels",
    adds: ["LEVEL_SETTINGS", "LevelSettings", "Skill", "skillFor",
      "seesMove", "overlookedRootMoves", "mateOrRandomMove", "givesMate"],
    completes: ["think", "Session", "newSession"],
  },
  {
    n: 32, title: "Bench",
    adds: ["BENCH_DEPTH", "BENCH_FENS", "bench"],
  },
  {
    n: 33, title: "Rules for any game",
    adds: ["Rules", "CHESS", "VARIANTS", "addVariants"],
    completes: ["Position", "parseFen", "printBoard", "legalMoves",
      "makeLegalMove", "perft", "perftDivide", "parseMove", "givesMate",
      "Search", "uciCommand", "identify", "setOption", "go",
      "parsePosition", "infoLine"],
  },
];
