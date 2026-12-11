# Build Pedagog Pencil in 25 steps

A course that rebuilds
[engine-pencil.ts](../../extra/variants/engine-pencil/engine-pencil.ts),
the engine you can play by hand, from an empty file. It works like a
Bible-in-a-year plan. Each step is small and has its own tests. When the
tests pass you move on. After step 25 your file *is* Pedagog Pencil.

The course works through chess itself. It has no warm-up puzzles.
Rules come before search, so every step leaves you with something real:

- After step 12 your move generator is exact, Chess960 included.
  Perft says so.
- After step 13 a chess GUI can play against it, choosing at random.
- After step 17 it takes free pieces.
- After step 22 it is a real engine. It searches with alpha-beta and
  iterative deepening, keeps to a clock, and listens to the GUI while
  it thinks.
- Steps 23 to 25 add what makes Pencil Pencil: keys you can work out
  by hand, skill levels and bench.

## How to work a step

1. **Read** the step below: its goal, what to write, and the hints.
2. **Start**: if the step says *Given*, run `bun run course start N`.
   It appends the step's starter to `extra/course/work/engine.ts`:
   the types and constants, written for you, and each function to fill
   in with its comment and signature, its body a `throw`. A step
   without *Given* you write from scratch.
3. **Write** the code in `extra/course/work/engine.ts`. Use your own
   head. Glance at Pencil only when stuck, then close it and type the
   code from memory.
4. **Test** with `bun run course N`, where N is the step you've just
   done. This runs the tests of steps 1 to N, so earlier steps stay
   fixed.
5. **Drill**: the step's *from memory* line names something to write
   on paper with nothing open. Do it the next day, before the next
   step. Recall is what makes it stick. Copying doesn't.

Use Pencil's names. The tests call your functions by name, e.g.
`parseFen`, `generateMoves`, `evaluate`. They also call some by
signature, so match the parameters that each step lists. A function
can grow over several steps. For example, `generateMoves` starts with
pieces and pawns in step 7 and gains castling in step 11. Each step's
tests check only what that step has asked for so far.

How to run the tests:

```
bun run course start 1                  # append step 1's starter
bun run course 7                        # steps 1-7 vs work/engine.ts
bun run course 7 path/to/other.ts       # ...vs another file
```

Stuck for good? `extra/course/key/step-NN.ts` is the engine as it
stands after step NN. That's the answer key. Diff your file against
it rather than copying it.

## A suggested schedule

The pace is up to you. One step per sitting, three sittings a week,
finishes in about nine weeks. Steps 3, 10, 11, 12, 16, 18 and 22 are
the hardest. Give each of them two sittings.

- Week 1: steps 1-3
- Week 2: steps 4-6
- Week 3: steps 7-9
- Week 4: steps 10-12
- Week 5: steps 13-15
- Week 6: steps 16-18
- Week 7: steps 19-21
- Week 8: steps 22-24
- Week 9: step 25

Tick them off:

```
Part 1  [ ] 1  [ ] 2  [ ] 3  [ ] 4
Part 2  [ ] 5  [ ] 6  [ ] 7  [ ] 8
        [ ] 9  [ ] 10 [ ] 11 [ ] 12
Part 3  [ ] 13 [ ] 14
Part 4  [ ] 15 [ ] 16
Part 5  [ ] 17 [ ] 18 [ ] 19 [ ] 20
        [ ] 21 [ ] 22
Part 6  [ ] 23 [ ] 24 [ ] 25
```

## Part 1. The board

### Step 1. Pieces

**Goal:** a piece is one small number.

**Given** (`bun run course start 1`): `"use strict"`, the types
`PieceType`, `Piece` and `Colour`, plus `WHITE`, `BLACK`, `EMPTY`,
`PAWN` ... `KING`.

**Fill in:** `PIECE_CHARS`, `opponent`, `typeOf`, `colourOf` and
`makePiece`.

**Hints:**
- A piece is `type | colour << 3`, so a white knight is 2 and a black
  knight is 10.
- `PIECE_CHARS[piece]` is its FEN letter, white in capitals.

**From memory:** the piece numbers of all twelve pieces.

### Step 2. Squares

**Goal:** name every square, and tell the board from the space around
it.

**Given** (`bun run course start 2`): the types `Square`, `Index64`,
`File` and `Rank`, plus `FILE_NAMES`, `RANK_NAMES`, `NO_SQUARE` and
`BOARD_SIZE`.

**Fill in:** `SQUARES`, `fileOf`, `rankOf`, `makeSquare`, `onBoard`,
`flipRank`, `index64`, `squareName` and `parseSquare`.

**Hints:**
- Pencil uses 0x88: square = rank * 16 + file. A square is on the
  board when `(sq & 0x88) === 0`.
- `index64` maps the 64 squares to 0..63.

**From memory:** why `sq & 0x88` finds every square off the board.

### Step 3. A position from FEN

**Hard:** give this step two sittings.

**Goal:** read all six fields of a FEN, Chess960 castling included.

**Write:** the types `Board`, `PieceCounts`, `KingSquares`, `Right`,
`Rights`, `Castle` and `Position`, plus `STANDARD_START_FEN`,
`parseFen(fen)`, `words`, `castlingRight`, `hasRight`, `isKingside`,
`castlingFromFen` and `toInteger`.

**Hints:**
- FEN lists rank 8 first. A digit skips that many squares.
- Keep piece counts and king squares as you place pieces.
- A position may have no king. Its king square is then `NO_SQUARE`.
- The rights K, Q, k and q are bits 1, 2, 4 and 8.
- A right can also name its rook's file, as in Chess960's `HFhf`.
  `K` means the outermost rook on the king's right, `Q` the outermost
  on its left.
- `Castle` keeps, for each right, its rook's square, and for each
  square, the rights that survive a move from or to it. Step 8 uses
  that mask.
- Drop a right whose king or rook isn't there. Missing fields get
  defaults.
- `Position` also has `gamePly`, `previous` (the position before it,
  `null` here) and `capturedPiece` (`EMPTY` here). Later steps fill
  them in, but the tests read them from the start.

**From memory:** the six FEN fields and what each defaults to.

### Step 4. Writing FEN and the board

**Goal:** see what you've read.

**Write:** `toFen(pos, chess960)` and `printBoard(pos, chess960, out)`.

**Hints:**
- The fullmove number is not kept: `gamePly` starts at 0, and `toFen`
  writes `1 + floor(gamePly / 2)`. So `... b - - 3 9` comes back as
  `... b - - 3 1`.
- In Chess960, write a right by its rook's file unless the rook is in
  its corner (h for K and k, a for Q and q). Otherwise always write
  KQkq.
- `printBoard` draws rank 8 at the top, with dots for empty squares,
  then the file letters, then a `fen` line. The tests show the exact
  layout.

**From memory:** the board drawing of the start position.

## Part 2. The moves

### Step 5. Moves as numbers

**Goal:** a move is one number too.

**Write:** the types `Move` and `MoveType`, plus `NO_MOVE`,
`FLAG_EP`, `FLAG_CASTLE`, `fromSq`, `toSq`, `promoType`, `moveType`,
`encodeMove` and `moveToUci(move, chess960)`.

**Hints:** pack the from square, the to square, the promotion piece
and the move type into separate bits. UCI writes a promotion as a
lower-case letter, as in `e7e8q`. Castling waits for step 11.

**From memory:** the bit layout of a move.

### Step 6. Piece moves

**Goal:** the moves of one knight, bishop, rook, queen or king.

**Write:** `KNIGHT_OFFSETS`, `BISHOP_OFFSETS`, `ROOK_OFFSETS`,
`KING_OFFSETS`, `PIECE_OFFSETS`, `isSlider` and
`pieceMoves(pos, from)`.

**Hints:**
- Add each offset to the square and keep the result if it is
  `onBoard`. That's 0x88 paying off: no wrapping round the edge.
- A piece may land on an empty square or take an enemy piece.
- A slider repeats its offset until it hits the edge or a piece.
- The king and queen move along the bishop's and the rook's lines:
  `KING_OFFSETS` is the two joined.

**From memory:** the eight knight offsets in 0x88, and the slider
loop.

### Step 7. Pawns

**Goal:** pushes, double pushes, captures, promotions and en passant;
then every move of the side to move.

**Write:** `PAWN_STEP`, `PAWN_CAPTURE_OFFSETS`, `pawnMoves(pos, from)`
and `generateMoves(pos)`.

**Hints:**
- A double push needs both squares empty.
- A pawn reaching the last rank makes four moves, promoting to Q, R,
  B or N.
- A pawn may take onto `pos.epSquare`, with the type `FLAG_EP`.
- A capture is one step forward and one file aside, so
  `PAWN_CAPTURE_OFFSETS` comes from `PAWN_STEP`.
- `generateMoves` asks `pawnMoves` or `pieceMoves` for each piece of
  the side to move.

**From memory:** the pawn's generation code, both colours.

### Step 8. Making a move

**Goal:** a new position after a move. The old one must not change.

**Write:** the type `Scratch` and `playMove`.

**Hints:**
- `Scratch` is a class holding a copy of the board, piece counts and
  king squares. Its `lift(sq)` and `put(sq, piece)` change all three
  together, so they never disagree.
- Copy the board, then move the piece.
- Update piece counts, king squares, the fifty-move clock and
  `gamePly`. Set `previous` to the old position and `capturedPiece`
  to the piece taken, or `EMPTY`.
- A double push leaves an en passant square behind it. En passant
  removes a pawn that isn't on the target square.
- Moving from or to a king's or rook's square loses rights: AND them
  with the `Castle` mask of both squares.
- Pass the turn.

**From memory:** every field of `Position` that a capture changes.

### Step 9. Attacks and check

**Goal:** ask whether a square is attacked.

**Write:** `SLIDER_RAYS`, `isSquareAttacked(board, sq, by)` and
`inCheck(pos)`.

**Hints:** look outwards from the square. Is there an enemy knight a
knight's jump away, or a pawn on a capture diagonal? Is the first
piece along a ray a matching slider?

**From memory:** why looking outward from the square is cheaper than
looking from every enemy piece.

### Step 10. Legal moves

**Hard:** give this step two sittings.

**Goal:** no move may leave your own king in check.

**Write:** `makeMove`, `legalMoves(pos)` and `makeLegalMove`.

**Hints:**
- `makeMove` plays the move, then returns `null` if the mover's king
  is attacked.
- `legalMoves` keeps the moves that don't return `null`.
- This also rejects an en passant capture that uncovers a check along
  the rank.
- Checkmate and stalemate both leave no legal moves.

**From memory:** the pseudo-legal versus legal idea, in two sentences.

### Step 11. Castling

**Hard:** give this step two sittings.

**Goal:** the last move rule, in standard chess and Chess960.

**Write:** `CASTLE_KING_TO`, `CASTLE_ROOK_TO` and `castlingMoves(pos)`,
and finish `generateMoves`, `playMove` and `moveToUci`.

**Hints:**
- Castling is not allowed out of check, through an attacked square,
  or through pieces other than the king and that rook.
- King and rook end on the usual squares (g and f, or c and d),
  wherever they started. Either may already be there.
- A castling move is the king taking its own rook: its `to` is the
  rook's square.
- UCI writes castling as the king's move, `e1g1`; in Chess960, as
  king-takes-rook, `e1h1`.

**From memory:** every condition for castling.

### Step 12. Perft

**Hard:** give this step two sittings.

**Goal:** prove the move generator is right.

**Write:** the types `Millis` and `Io`, plus `perft(pos, depth)` and
`perftDivide(pos, depth, chess960, io)`.

**Hints:**
- `perft` counts the leaf nodes at the given depth.
- `perftDivide` prints the count under each move, then
  `perft D nodes N time T nps X`.
- Kiwipete at depth 3 should give 97862. When a count is wrong, the
  divide shows which move it's under.

**From memory:** perft's recursion.

## Part 3. Playing

### Step 13. Talking UCI

**Goal:** a GUI can play it. It moves at random for now.

**Write:** the type `Session`, plus `newSession`, `uciCommand`,
`identify`, `setOption`, `go`, `parsePosition`, `parseMove`, the
`declare`s (`Bun`, `process`, `console`, `performance`, `Engine`),
`now`, `isBun` and the start-up code at the end of the file.

**Hints:**
- Handle `uci`, `setoption`, `isready`, `ucinewgame`, `position`,
  `go`, `stop`, `quit`, `perft` and `d`.
- `uci` answers `id name ...`, `id author Oge Nnadi`, the options,
  then `uciok`. Offer `Hash` and `Threads` (accepted, then ignored)
  and `UCI_Chess960`.
- `parseMove` accepts either castling notation.
- Under Bun, read stdin a line at a time. Anywhere else, set
  `globalThis.Engine = { uci(line) }`; the tests use that.
- `go` plays any legal move, or `0000` when there is none.

**From memory:** the UCI conversation from `uci` to `bestmove`.

### Step 14. Game over

**Goal:** know repetitions and the fifty-move rule.

**Write:** `samePosition`, `drawnByRule` and `isDraw`.

**Hints:**
- A position that occurred once before counts as a draw. The search
  will use this.
- Look back only as far as the fifty-move clock allows. A capture or
  pawn move makes every earlier position unrepeatable.
- `isDraw` also covers bare material: no pawns, rooks or queens, and
  at most one knight or bishop on the whole board. K+B against K+B is
  not a draw by this rule.

**From memory:** why one repetition is enough for a search.

## Part 4. Judging a position

### Step 15. Counting material

**Goal:** a score.

**Write:** the type `Score`, plus `VALUE` and `evaluate(pos)`.

**Hints:**
- Piece values are 100, 300, 300, 500 and 900.
- The score is from the side to move's point of view.

**From memory:** why scores are for the side to move.

### Step 16. Piece-square tables

**Hard:** give this step two sittings.

**Goal:** where a piece stands matters, and kings walk to the centre
when the queens come off.

**Write:** the type `PsqTable`, plus `psqBonus`, `pieceSquareTables`,
`PSQ_MG`/`PSQ_EG` and `ENDGAME_MATERIAL`, and finish `evaluate`.

**Hints:**
- `psqBonus(type, file, rank)` returns `[middlegame, endgame]` for a
  white piece (file and rank 0-7). With
  `fromCentre = max(|2f - 7|, |2r - 7|)` and
  `c = 1 - floor((fromCentre - 1) / 2)` (+1 in the centre, -2 on the
  rim), Pencil's bonuses are:
  - pawn: 10 on d4, e4, d5 or e5 in the middlegame; `10 * (rank - 1)`
    in the endgame.
  - knight, bishop: `10 * c`, and 10 less on the first rank in the
    middlegame.
  - rook: 20 on the seventh rank, both phases.
  - queen: 0 in the middlegame, `10 * c` in the endgame.
  - king: 20 on files a-c or f-h, less `20 * min(rank, 2)`, in the
    middlegame; `20 * c` in the endgame.
- Use these exactly. Later node counts (step 24's level 8, bench)
  depend on them.
- `VALUE` is added separately; the tables hold only the bonuses.
- Black's tables are white's mirrored, with the sign flipped.
- A position and its colour-flipped mirror must score the same.
- Add up the `VALUE` of every piece but the pawns, both sides. At or
  below `ENDGAME_MATERIAL` (2200), use the endgame tables.

**From memory:** the shape of the knight's table, and what counts as
an endgame.

## Part 5. Searching

### Step 17. One move ahead

**Goal:** play the move with the best evaluation.

**Write:** the types `Pv`, `Limits`, `Result`, `Line`, `SearchIo`,
`Go` and `GoNumber`, plus `MAX_PLY`, `INF`, `MATE`, `NO_LINE`,
`NO_TIME_LIMIT`, `GO_NUMBERS`, `think`, `isGoNumber`, `parseGo`,
`isMateScore` and `infoLine`.

**Hints:**
- Try each legal move and evaluate the result. It's the opponent's
  turn then, so negate the score.
- Print an info line before `bestmove`, exactly like this:
  `info depth 1 multipv 1 score cp 50 nodes 21 nps 21000 time 1 pv b1c3`.
  `nps` is 0 when `time` is 0.
- `NO_TIME_LIMIT` is `2 ** 31 - 1`, not `Infinity`: the tests read
  limits as JSON, and JSON has no `Infinity`.
- `MAX_PLY` is 100. `MATE` is 32000 and `INF` 32001. A score within
  `MAX_PLY` of `MATE` is a mate.

**From memory:** the fields of an `info` line.

### Step 18. Negamax

**Hard:** give this step two sittings.

**Goal:** look deeper, so it can see recaptures, mates and draws.

**Write:** `DRAW` and the class `Search`.

**Hints:**
- Each side picks the move that is best for itself. That is the
  negated best of what follows.
- With no pruning yet, depth 2 from the start visits 1 + 20 + 400
  nodes.
- Write plain negamax even if you know alpha-beta. `bun run course
  18` checks the 421 nodes; alpha-beta comes in step 19.
- No legal moves: score `-MATE + ply` when in check, `DRAW`
  otherwise. A draw by rule scores `DRAW`.
- UCI prints mates as `score mate N`, counting moves, not plies.

**From memory:** negamax in ten lines, and why the mate score
includes `ply`.

### Step 19. Alpha-beta

**Goal:** the same answer from far fewer nodes.

**Write:** extend `Search` with an alpha and a beta window.

**Hint:** stop searching a node once one move scores at least beta.
Depth 4 from the start should take under 20000 nodes, against
negamax's 206604.

**From memory:** alpha-beta, with the window passed down negated and
swapped.

### Step 20. Captures first

**Goal:** better move order, earlier cut-offs.

**Write:** `isCapture` and `orderMoves`.

**Hint:** search captures and promotions first, then the quiet moves.
Within each group, sort by the square moved from (a1, b1 ... h8),
then the square moved to, then queen, rook, bishop, knight. Later
node counts depend on this exact order.

**From memory:** why good moves first means fewer nodes.

### Step 21. Iterative deepening and the clock

**Goal:** search depth 1, then 2, then 3, and so on, until a limit:
nodes, movetime or the game clock.

**Write:** `STOPPED`, `SKILL_MAX`, `MOVE_OVERHEAD`, `TIME_RESERVE` and
`limitsFor(go, side, level)`, and extend `think`.

**Hints:**
- Report an info line after each depth. Keep the deepest depth that
  finished as your answer. Depth 1 always finishes.
- Check the limits now and then inside the search. Once a limit is
  reached, throw away the depth that was cut short.
- From `wtime`/`btime`, spend a share of your own clock, never
  touching the last `TIME_RESERVE` (1000 ms).
- No `go depth` means `MAX_PLY`. `movetime` gives both budgets
  `movetime - MOVE_OVERHEAD` (20 ms).
- A `level` below `SKILL_MAX` ignores the clock. Step 24 uses this.

**From memory:** why the repeated shallow searches cost little, and
how `limitsFor` turns a `go` command into limits.

### Step 22. Listening while thinking

**Hard:** give this step two sittings.

**Goal:** answer `isready` and `stop` while searching.

**Write:** the `declare`s `WorkerGlobalScope`, `self` and `Worker`,
plus `inWorker`, and finish the start-up code.

**Hints:**
- The search runs in a worker, and the main thread keeps reading
  stdin.
- Under Bun, `Bun.isMainThread` tells the two threads apart.
  `WorkerGlobalScope` is only for browsers; Bun doesn't define it.
- Commands after a `go` wait their turn.
- End of input ends the program.

**From memory:** which thread does what.

## Part 6. Pencil's extras

### Step 23. Keys by hand

**Goal:** a position key small enough to work out with a pencil.

**Write:** `LOOK_MOD`, `SEED_MAX`, `DEFAULT_SEED`, `glance` and
`handKey`.

**Hints:**
- Each piece's code is P..K = 1..6 and p..k = 9..14. Multiply it by
  the number of its square (a1 = 1 ... h8 = 64).
- Add these up mod 97. The start position comes to 35.
- `glance(key, seed)` is `key * seed` mod 97.

**From memory:** the start position's key, worked out on paper.

### Step 24. Skill levels

**Goal:** opponents from random mover to full strength, each one
repeatable.

**Write:** the types `LevelSettings` and `Skill`, plus
`LEVEL_SETTINGS`, `skillFor`, `seesMove`, `overlookedRootMoves`,
`mateOrRandomMove` and `givesMate`. Finish `think`, `Session`,
`newSession`, `Search`, `identify`, `setOption` and `go`.

**Hints:**
- `uci` now offers `Skill_Level` (1 to 10) and `Skill_Seed` (1 to
  96).
- A level sets a depth and how many moves it sees. Pencil's levels,
  1 to 10:

  ```
  { depth: 0, vision:  0, checkVision:  0 },  //  1
  { depth: 2, vision: 97, checkVision: 50 },  //  2
  { depth: 3, vision: 75, checkVision: 45 },  //  3
  { depth: 3, vision: 80, checkVision: 50 },  //  4
  { depth: 3, vision: 90, checkVision: 60 },  //  5
  { depth: 3, vision: 95, checkVision: 65 },  //  6
  { depth: 4, vision: 90, checkVision: 65 },  //  7
  { depth: 5, vision: 90, checkVision: 70 },  //  8
  { depth: 5, vision: 95, checkVision: 75 },  //  9
  { depth: 6, vision: 97, checkVision: 80 },  // 10
  ```

- `skillFor(level, seed)` clamps the level to 1..10 and wraps the
  seed into 1..96. It adds a `captureVision`: a capture is noticed as
  often as with two looks at the vision,
  `round(vision * (194 - vision) / 97)`.
- `seesMove(after, skill, move)` looks at the position after the
  move. With `from` = the number of the square moved from (a1 = 1 ...
  h8 = 64), look = `glance(handKey(after) + from * from, seed)`. A
  check, even one that captures, is seen if look < `checkVision`; a
  capture, if look < `captureVision`; any other move, if look <
  `vision`.
- `overlookedRootMoves` returns the unseen root moves, or none if
  every move is unseen. The search skips those at the root.
- Below the root, `seesMove` decides at every node, at every level.
  Even level 10 misses some checks (its `checkVision` is 80). An
  unseen move still counts as legal, so it is never mate. If every
  legal move goes unseen, the node scores `evaluate`.
- Level 1 takes a mate in one if there is one. Otherwise it plays
  `orderMoves(pos, moves)[glance(handKey(pos), seed) % moves.length]`.
- The search goes to the smaller of `go depth` and the level's depth.

**From memory:** what each of the level settings does.

### Step 25. Bench

**Goal:** one number that changes whenever the search does.

**Write:** `BENCH_DEPTH`, `BENCH_FENS` and `bench(depth, io)`, and
finish `uciCommand`.

**Hints:**
- `BENCH_DEPTH` is 5. Pencil's twelve positions:

  ```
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
  ```

- Search each position at full strength (level `SKILL_MAX`) to the
  given depth, `bench N`'s N or `BENCH_DEPTH`. For each, print
  `info string 1234 nodes  FEN` (two spaces). End with the total, as
  `25841 nodes 51682 nps`.
- `bench 3` should total 25841. If it doesn't, your search visits
  nodes in a different order from Pencil's.
- Two last commands show what the engine sees: `eval` prints
  `eval N (side to move)` and `key` prints `key N`, the hand key.
- Your file should now match Pencil exactly:
  `git diff --no-index extra/course/work/engine.ts
  extra/variants/engine-pencil/engine-pencil.ts`.

**From memory:** why a node count makes a better signature than a
time.

## Keeping the course in step with Pencil

The answer key is generated from Pencil, so when Pencil changes, the
course follows it.

- `extra/course/steps.js` lists the declarations each step `adds`.
  It also lists which ones it `completes`: the step where the
  declaration switches from an earlier version to Pencil's own text.
- `extra/course/overrides/step-NN.ts` holds those earlier versions.
  An example is `generateMoves` without castling, before step 11.
- `bun extra/course/key.js` rebuilds `key/step-01..25.ts` and checks
  four things:
  - every Pencil declaration is taught exactly once;
  - step 25 equals Pencil;
  - no override is stale;
  - this doc has a heading for every step.
- `bun extra/course/key.js --ids` lists Pencil's declaration ids.
- `bun extra/course/run.js --key` runs each key step against the
  tests of its steps.

When Pencil changes:

1. Run `bun extra/course/key.js`.
2. If it names a new declaration, add it to a step in `steps.js`.
3. If it names a stale override, Pencil has changed a declaration
   that some step overrides. Bring the override up to date, then run
   `bun extra/course/key.js --accept`.
4. Run `bun extra/course/run.js --key`. If a test pinned a number
   (node count, bench), update the test.

To add a step, add it to `steps.js`, write
`tests/step-NN.test.js`, and add a `### Step N. Title` heading here.
Renumber anything after it. The title line at the top is checked
too, so the count stays honest.
