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
- **2026-12-11, playtest** (play: no). Level 10 in the web app
  felt human enough (one game), so the evaluation candidates under
  "Design space" were rejected for now: they cost hand work, the
  top objective, for a gate the playtest says isn't needed. Watch
  mates in one in later games; if level 10 never misses or allows
  a simple one, revisit the hanging piece.
- **2026-12-11, Pencil became engine.ts** (play: no; bench 5
  unchanged, 1355538 nodes). The old engine.ts moved to
  `extra/variants/engine-two-knob/`, its users with it.
  `bun run test` now runs the course's 25 steps against engine.ts.
  TUNING.md's step 3 now rates the levels from Maia-1900 alone.

## Still to try

Each with its expected effect. "Play: no" needs only the course
tests; "play: yes" must come before tuning.

- None. The 2026-12-11 evaluation candidates were rejected for now
  (see the log and "Design space").

## Design space

How Pencil's design is searched, so a change is weighed against
the same objectives each time rather than the goal of the day.

### Objectives, ranked

1. **Readable and playable by hand**: learner lines, course steps,
   hand work per leaf (Metrics above).
2. **Feels human**: playing it in the web app, then the mistake
   gates. The gates are averages; feel decides.
3. **On its strength targets** (Gates).
4. **Fast enough** to tune and to play in the browser.

A change is adopted only if it improves one objective without
making a higher-ranked one worse. A gain lower down does not pay
for a loss higher up.

### How to search

- Change one axis at a time.
- Screen cheaply: depth-4 self-play at level 10, 1000 games, the
  candidate against the current Pencil (`extra/tools/match.js
  L10@4 prev:L10@4 ...`, scored with `extra/tools/elo.js`).
  Self-play exaggerates gains.
- Confirm at real cost only what survives: level 10 against
  `maia-1900` at depth 6, then the gates.
- Record every option tried here, adopted or not, with its
  numbers, so it isn't tried twice.

### Axes and options

**Search.** Fixed-depth alpha-beta, no quiescence, no
transposition table: adopted.

- Quiescence search: rejected for Pencil (hand work);
  engine-simplehuman try 3 measured it.
- Check extension: not tried (deeper search in disguise).
- Level 10 at depth 7: about 7 times slower; not tried.

**Evaluation.** Material plus centre bonuses, every number a
multiple of 10, hard middlegame/endgame switch: adopted. Level 10
at full vision rates 1879 against Maia-1900. Screens (2026-12-11,
depth-4 self-play, 1000 games, Elo with its 95% interval):

- Refit of the existing numbers to 4M positions from earlier
  matches (rook on the 7th 60, undeveloped minor -30, centre pawn
  20, bishop 320, knight 290, rook 470, queen 990): +17 [-1, 35].
  Not worth the change on its own.
- **Hanging piece**: add the most the side to move wins with one
  capture (an unguarded piece's value, or a guarded one's less the
  capturer's): +207 [184, 231]; at half weight +192. About 20
  lines, but every leaf needs its captures checked by hand. The
  one big lever found.
- Refit plus hanging piece: +245 [224, 271].
- On top of that: rook on a file without its own pawns (+30)
  +50 [31, 71]; pawns in front of a castled king (+20 each, middle
  game) +46 [25, 68]; passed pawns (+30 per rank, endgame) +6
  [-11, 27]; bishop pair (+30) -3 [-26, 20].
- Tapered evaluation: not tried; expected to add little.

**Mistake model.** Overlooked moves: one look per move against the
level's vision; checks at a lower check vision; captures at
v x (2 - v/97): adopted. Engine-simplehuman found checks the lever
for mates in one, retreats a small extra, captures not.

**Levels.** Depth plus vision per level, tuned to targets 945-1755:
adopted.

### Frontier

Options that no other option beats on every objective:

- **Pencil as is** (adopted): the simplest. Level 10 makes fewer
  mistakes than people by the gates, but felt human in play.
- **Plus hanging piece**: much stronger, so level 10 could afford
  people's mistakes; costs more hand work and a full retune.
- **Plus open file and king shield**: about +100 more, at two more
  terms to learn.

Refit, passed pawns and bishop pair are dominated: they cost
numbers or lines and gain nothing measurable.

## Pencil is engine.ts

Since 2026-12-11 Pencil is the root engine.ts. The engine before it
is `extra/variants/engine-two-knob/engine-two-knob.ts`, unchanged,
with its tests (`rules.test.js`). Everything that needs what Pencil
dropped (the Rules layer and UCI_Variant, mix32 and positionKey,
the tapered evaluation) reads that file: the engine book,
search-think, engine-human, engine-searchless's VM and the ports.
