
/* Static evaluation of `pos`, in centipawns for the side to move:
   material. Step 19 adds where the pieces stand. */
function evaluate(pos: Position): Score {
  const board = pos.board;
  let material = 0; // white minus black
  for (const sq of SQUARES) {
    const piece = board[sq];
    if (piece === EMPTY) continue;
    material += (colourOf(piece) === WHITE ? 1 : -1) * VALUE[typeOf(piece)];
  }
  return pos.sideToMove === WHITE ? material : -material;
}

/* Carry out one UCI command, and return the session it leaves.
   "quit" is echoed back so the I/O layer knows the queue is drained.
   Unknown commands are ignored. */
function uciCommand(session: Session, line: string, io: Io): Session {
  const tokens = words(line);
  const { pos, chess960 } = session;
  switch (tokens[0]) {
    case "uci":
      identify(io);
      return session;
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

/* The "d" command: the board, its FEN and evaluation. Step 30 adds
   its key. */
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
  out(`eval ${evaluate(pos)} (side to move)`);
}
