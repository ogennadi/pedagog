/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Crazyhouse: a captured piece joins the captor's pocket, and instead
   of moving, a player may drop a pocket piece on any empty square (a
   pawn not on the first or last rank). A promoted piece is captured
   as a pawn. FEN: the pockets in brackets after the board, "[Qn]",
   and "~" after a promoted piece. UCI writes a drop "N@f3". */

const FLAG_DROP: MoveType = 3;
const DROPPABLE: readonly PieceType[] = [PAWN, KNIGHT, BISHOP, ROOK, QUEEN];

interface CrazyhousePosition extends Position {
  /** How many of each Piece the side of its colour holds in hand. */
  readonly pockets: PieceCounts;
  /** 1 on each square whose piece was a pawn that promoted. */
  readonly promoted: Int8Array;
}

/* A drop of a piece of `pieceType` on `to`. */
function encodeDrop(pieceType: PieceType, to: Square): Move {
  return encodeMove(pieceType, to, 0, FLAG_DROP);
}

const CRAZYHOUSE: Rules = {
  ...CHESS,
  name: "crazyhouse",
  startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1",
  parseFen: (fen) => {
    const [placement, ...rest] = words(fen);
    // "board[pocket]" or "board/pocket" (a ninth rank).
    const bracket = placement.indexOf("[");
    const ranks = placement.split("/");
    const [board, pocket] = bracket >= 0
      ? [placement.slice(0, bracket), placement.slice(bracket + 1, -1)]
      : ranks.length > 8
        ? [ranks.slice(0, 8).join("/"), ranks[8]] : [placement, ""];
    const pockets = new Int8Array(16);
    for (const ch of pocket) pockets[PIECE_CHARS.indexOf(ch)]++;
    const promoted = new Int8Array(BOARD_SIZE);
    let file = 0, rank = 7;
    for (const ch of board) {
      if (ch === "/") { rank--; file = 0; }
      else if (ch === "~") promoted[makeSquare(file - 1, rank)] = 1;
      else file += "12345678".includes(ch) ? Number(ch) : 1;
    }
    const pos = parseFen(
      [board.replaceAll("~", ""), ...rest].join(" "), CRAZYHOUSE);
    const crazyhouse: CrazyhousePosition = { ...pos, pockets, promoted };
    return crazyhouse;
  },
  toFen: (pos, chess960) => {
    const { pockets, promoted } = pos as CrazyhousePosition;
    const [board, ...rest] = words(toFen(pos, chess960));
    let marked = "", file = 0, rank = 7;
    for (const ch of board) {
      marked += ch;
      if (ch === "/") { rank--; file = 0; continue; }
      if ("12345678".includes(ch)) { file += Number(ch); continue; }
      if (promoted[makeSquare(file, rank)]) marked += "~";
      file++;
    }
    const held = [...PIECE_CHARS]
      .map((ch, piece) => ch.repeat(Math.max(0, pockets[piece]))).join("");
    return [`${marked}[${held}]`, ...rest].join(" ");
  },
  moveToUci: (move, chess960) => moveType(move) === FLAG_DROP
    ? PIECE_CHARS[fromSq(move)] + "@" + squareName(toSq(move))
    : moveToUci(move, chess960),
  generateMoves: (pos) => {
    const { pockets } = pos as CrazyhousePosition, us = pos.sideToMove;
    const drops = DROPPABLE
      .filter((pieceType) => pockets[makePiece(pieceType, us)] > 0)
      .flatMap((pieceType) => SQUARES
        .filter((sq) => pos.board[sq] === EMPTY && (pieceType !== PAWN ||
          (rankOf(sq) !== 0 && rankOf(sq) !== 7)))
        .map((sq) => encodeDrop(pieceType, sq)));
    return [...generateMoves(pos), ...drops];
  },
  makeMove: (pos, move) => {
    const { pockets, promoted } = pos as CrazyhousePosition;
    const us = pos.sideToMove, them = opponent(us);
    const from = fromSq(move), to = toSq(move);
    const nextPockets = pockets.slice(), nextPromoted = promoted.slice();
    let next: Position;
    if (moveType(move) === FLAG_DROP) {
      const scratch = new Scratch(pos);
      const piece = makePiece(from, us);
      scratch.put(to, piece);
      nextPockets[piece]--;
      next = {
        ...pos, board: scratch.board, kingSq: scratch.kingSq,
        pieceCount: scratch.pieceCount, sideToMove: them,
        epSquare: NO_SQUARE, halfmoveClock: pos.halfmoveClock + 1,
        gamePly: pos.gamePly + 1, capturedPiece: EMPTY, previous: pos,
      };
    } else {
      next = playMove(pos, move);
      const captured = moveType(move) === FLAG_EP ? PAWN
        : next.capturedPiece === EMPTY ? EMPTY
        : promoted[to] ? PAWN : typeOf(next.capturedPiece);
      if (captured !== EMPTY) nextPockets[makePiece(captured, us)]++;
      if (moveType(move) !== FLAG_CASTLE) {
        nextPromoted[to] = promoted[from] || promoType(move) !== 0 ? 1 : 0;
        nextPromoted[from] = 0;
      }
    }
    const king = next.kingSq[us];
    if (isSquareAttacked(next.board, king, them)) return null;
    const crazyhouse: CrazyhousePosition =
      { ...next, pockets: nextPockets, promoted: nextPromoted };
    return crazyhouse;
  },
  isDraw: drawnByRule,
  evaluate: (pos) => {
    const { pockets } = pos as CrazyhousePosition, us = pos.sideToMove;
    const inHand = DROPPABLE.reduce((sum, pieceType) => sum +
      MG_VALUE[pieceType] * (pockets[makePiece(pieceType, us)] -
        pockets[makePiece(pieceType, opponent(us))]), 0);
    return evaluate(pos) + inHand;
  },
};
