# Is Pencil's design stable?

**Status: stable, tuned 2026-12-10.** Change Pencil only for bugs:
a change to how it plays undoes the tuning (TUNING.md), which costs
hours of games. A new candidate below reopens the design.

## What stable means

Pencil is stable when no change left to try would improve one of
the metrics below without making another worse or breaking a gate.
In practice:

1. Every candidate under "Still to try" is done or rejected.
2. No new candidate has turned up since the last one was settled.
3. The gates hold.

Then change the status above to "stable", tune (TUNING.md), and
after tuning, change Pencil only for bugs.

## Metrics

Lower is better for all of them. Run after every change to Pencil
or the course, and add a line to the log:

    bun extra/variants/engine-pencil/metrics.js

- **learner lines**: Pencil plus the course's overrides, the code a
  learner reads, writes or copies. The headline number.
- **override lines, earlier versions**: code that exists only so an
  earlier step can run before a later one is taught.
- **pencil lines, declarations**: the finished engine.
- **named constants, numbers**: what a learner must copy rather
  than work out.
- **course steps**.

## Gates

A change must not break these. Changes that alter play are
checked with TUNING.md steps 2-3.

- The course passes: `bun extra/course/key.js --check` and
  `bun extra/course/run.js --key`.
- It stays playable by hand: looks, keys and evaluation can be
  worked out with pencil and paper (every number a multiple of 10,
  arithmetic mod 97).
- Mistakes like people's (TUNING.md step 2): blunders 1.1-1.6 times
  people's rate, mates in one missed and allowed 0.75-1.46.
- Each level within 30 Elo of its target (after tuning).

## Log

Newest last. "Play" says whether the change alters which moves are
played (and so needs a retune).

- **2026-12-10, before today's changes**: pencil 1560 lines, 33
  steps, 26 override files, about 1470 override lines, about 3030
  learner lines.
- **2026-12-10, looks fix** (play: yes). One look per move with the
  from-square squared, captures at v x (2 - v/97), seeds wrap.
  Mistakes nearer people's at levels 3, 5 and 8 (TUNING.md).
- **2026-12-10, Rules and UCI_Variant dropped** (play: no; bench 5
  unchanged, 1226413 nodes). Step 33 gone.
  pencil 1488, declarations 155, named constants 50, numbers 185,
  32 steps, 21 override files, 39 earlier versions, 1107 override
  lines, 2595 learner lines.
- **2026-12-10, simplifications** (play: yes, through endgame by
  material; bench 5 unchanged, 1226413 nodes). Castling by rook
  square from the start; `d` prints board and FEN only, with `eval`
  and a new `key` command; generateMoves split into pieceMoves,
  pawnMoves and castlingMoves; KING_OFFSETS and
  PAWN_CAPTURE_OFFSETS derived, MATE_IN_MAX_PLY inlined;
  `ENDGAME_MATERIAL = 2200` replaces PHASE_WEIGHT and
  ENDGAME_PHASE; course merged to 25 steps, with rules.test.js's
  checks ported (snapshots, Chess960, interrupted search, black
  underpromotions, 80 columns). About 8% fewer nodes per second
  (the split). pencil 1507, declarations 156, named constants 48,
  numbers 173, 25 steps, 10 override files, 20 earlier versions,
  584 override lines, 2091 learner lines.
- **2026-12-10, tuned** (play: yes). L7 vision 93 (check 67), L10
  check vision 86; every level within 30 Elo (TUNING.md). L10 makes
  fewer mistakes than people (the gates' low side).

## Still to try

Each with its expected effect. "Play: no" needs only the course
tests; "play: yes" must come before tuning.

- None. The 2026-12-10 list is all done (see the log).

## Before Pencil can replace engine.ts

Not part of stability, but listed so it isn't forgotten:

- engine.ts's users of what Pencil dropped or changed: the Rules
  layer and UCI_Variant (search-think's KOTH and Duck), mix32 and
  positionKey, the tapered evaluation (engine-book, search-think,
  extra/ports).
