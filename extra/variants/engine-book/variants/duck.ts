/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Duck chess: after each move the mover puts the duck on another empty
   square. No piece may enter or pass the duck's square; there is no
   check, a captured king loses, and a stalemated side wins. FEN marks
   the duck "*"; UCI writes the move, then the duck from the moved
   piece's square: "e2e4,e4d5". */

interface DuckPosition extends Position {
  readonly duck: Square;   // NO_SQUARE before the first move
}

/* The square the duck of `move` goes to (bits 19-25). */
function duckSq(move: Move): Square {
  return (move >> 19) & 127;
}

/* Where the duck of `pos` is. */
function duckOf(pos: Position): Square {
  return (pos as DuckPosition).duck ?? NO_SQUARE;
}

const DUCK: Rules = {
  ...CHESS,
  name: "duck",
  parseFen: (fen) => {
    const [placement, ...rest] = words(fen);
    let duck = NO_SQUARE, file = 0, rank = 7;
    for (const ch of placement) {
      if (ch === "/") { rank--; file = 0; }
      else if (ch === "*") duck = makeSquare(file++, rank);
      else file += "12345678".includes(ch) ? Number(ch) : 1;
    }
    const pos = parseFen([placement.replace("*", "1"), ...rest].join(" "), DUCK);
    const withDuck: DuckPosition = { ...pos, duck };
    return withDuck;
  },
  toFen: (pos, chess960) => {
    const duck = duckOf(pos);
    const [placement, ...rest] = words(toFen(pos, chess960));
    if (duck === NO_SQUARE) return [placement, ...rest].join(" ");
    // Spell out the empty squares, mark the duck, then count them again.
    const ranks = placement.replace(/\d/g, (n) => ".".repeat(Number(n)))
      .split("/");
    const row = 7 - rankOf(duck), col = fileOf(duck);
    const marked = ranks.map((r, i) =>
      i === row ? r.slice(0, col) + "*" + r.slice(col + 1) : r);
    const packed = marked.join("/")
      .replace(/\.+/g, (dots) => String(dots.length));
    return [packed, ...rest].join(" ");
  },
  moveToUci: (move, chess960) => {
    const base = moveToUci(move & ((1 << 19) - 1), chess960);
    return `${base},${base.slice(2, 4)}${squareName(duckSq(move))}`;
  },
  generateMoves: (pos) => {
    // Our pawn on the duck's square blocks every piece and can't be
    // taken; its own moves are dropped.
    const duck = duckOf(pos);
    const board = pos.board.slice();
    if (duck !== NO_SQUARE) board[duck] = makePiece(PAWN, pos.sideToMove);
    const moves = generateMoves({ ...pos, board }, () => false)
      .filter((move) => fromSq(move) !== duck && toSq(move) !== duck);
    return moves.flatMap((move) => {
      const after = playMove(pos, move).board;
      return SQUARES
        .filter((sq) => sq !== duck && after[sq] === EMPTY)
        .map((sq) => move | (sq << 19));
    });
  },
  makeMove: (pos, move) => {
    const withDuck: DuckPosition = { ...playMove(pos, move), duck: duckSq(move) };
    return withDuck;
  },
  endScore: (pos, ply) =>
    pos.kingSq[pos.sideToMove] === NO_SQUARE ? -MATE + ply : null,
  noLegalMoveScore: (_pos, ply) => MATE - ply,
  isDraw: drawnByRule,
};
