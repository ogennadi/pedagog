
/** Everything the engine remembers between UCI commands. (Step 24
    adds the skill.) */
interface Session {
  readonly pos: Position;
  readonly chess960: boolean;
}

/* Returns the session a fresh engine starts in: the starting position,
   not Chess960. */
function newSession(): Session {
  return {
    pos: parseFen(STANDARD_START_FEN),
    chess960: false,
  };
}

/* Carries out one UCI command and returns the session it leaves. "quit"
   is echoed back so the I/O layer knows the queue is drained. Unknown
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
    case "perft":
      perftDivide(pos, toInteger(tokens[1], 4), chess960, io);
      return session;
    case "d":
      printBoard(pos, chess960, io.out);
      return session;
    default:
      return session;
  }
}

/* Answers "uci": prints the engine's name and author, then its options:
     Hash          accepted, no effect: there is no transposition table
     Threads       accepted for OpenBench; always single-threaded
     UCI_Chess960  castling is written king-takes-rook */
function identify(io: Io): void {
  io.out("id name Pedagog Pencil");
  io.out("id author Oge Nnadi");
  io.out("option name Hash type spin default 16 min 1 max 1024");
  io.out("option name Threads type spin default 1 min 1 max 1");
  io.out("option name UCI_Chess960 type check default false");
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
  if (name === "uci_chess960")
    return { ...session, chess960: value.toLowerCase() === "true" };
  return session;
}

/* Answer "go ...": for now, a random legal move ("0000" when there is
   none). Step 17 starts to search. */
function go(session: Session, tokens: readonly string[], io: Io): void {
  const { pos, chess960 } = session;
  const moves = legalMoves(pos);
  const best = moves.length > 0
    ? moveToUci(moves[Math.floor(Math.random() * moves.length)], chess960)
    : "0000";
  io.out("bestmove " + best);
}

/* Start-up, in one of two hosts:
   - Bun: read stdin, a command a line, until "quit" or the end.
   - Anything else (a browser page or a test): drive it by hand
     through globalThis.Engine.
   Step 22 moves the search to a worker, to hear "stop". */
if (isBun) {
  const io: Io = {
    out: (line) => console.log(line), now, shouldStop: () => false,
  };
  let session = newSession();
  (async () => {
    for await (const line of console) {
      if (words(line)[0] === "quit") process.exit(0);
      session = uciCommand(session, line, io);
    }
    process.exit(0);
  })();
} else {
  let session = newSession(), output = (line: string) => console.log(line);
  const io: Io = { out: (line) => output(line), now, shouldStop: () => false };
  globalThis.Engine = {
    uci: (line) => { session = uciCommand(session, line, io); },
    setOutput: (fn) => { output = fn; },
  };
}
