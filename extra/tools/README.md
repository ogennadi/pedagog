# Calibration and analysis

Run the commands below from the repository root.

Match tools require Bun. `extra/tools/match.js` wraps
[cutechess-cli](https://github.com/cutechess/cutechess), and Maia matches also
require `lc0` plus Maia network files. `extra/tools/blunders.py` and the variants' style
checkers (`extra/variants/engine-aggressive/style.py`,
`extra/variants/engine-constrictor/style-constrictor.py`) need `python-chess`;
`extra/tools/plot.py` needs Matplotlib. Set executable
locations using `CUTECHESS_CLI`, `LC0`, `MAIA_DIR`, `STOCKFISH`, and `GAIA`, or pass
paths on the command line where supported. Maia weights default to
`extra/tools/models/`.

## Running matches

```sh
bun run match L10 L10 2 --time 0.02 --seed 42 --concurrency 1 --tag release-smoke-20261009
bun run match L7 maia-1900 20 --seed 42 --tag l7-vs-maia-r1
bun run match L5 R5 300 --tag l5-vs-r5
```

The first command is a short plumbing smoke test, not a strength measurement.
`L1`..`L10` play Pedagog's default aggressive style; `R1`..`R10` play the
plain reference style (`Aggressive=false`) at the same level. Every level is
depth-limited and played without a clock, as the browser app plays it, so
results do not depend on machine load. `--time 1` instead imposes
cutechess's fixed per-move `st=1` limit, and `L10@3` caps the search at
depth 3 (a level's own depth ceiling still applies, so a cap above it does nothing). `--engine PATH` chooses the
current source. Compare an earlier engine explicitly with e.g.
`bun run match prev:L10 L10 20 --previous-engine path/to/old/engine.ts
--time 1 --seed 42 --tag old-vs-current-20261009`.

Two engine-based opponents are also available, both untimed. `sf<elo>` is
Stockfish (`STOCKFISH`) with `UCI_LimitStrength` and `UCI_Elo=<elo>`, searched
to exactly the depth at which its Skill picks a move. Longer searches play the
same moves, so it cannot lose on time when the machine is busy. Its pick is
seeded from the clock, so its games do not repeat. `gaia<N>` is Gaia
(`GAIA`) at Skill Level N, Skill Seed 1, without its book. `--option
NAME=VALUE` (repeatable) passes a UCI option to the current-engine Pedagog
players, for variants with extra options:

```sh
bun run match sf1550 maia-1900 1000 --concurrency 24 --tag sf1550-vs-maia1900
bun run match L10 gaia9 300 --engine extra/variants/engine-hedgehog/engine-hedgehog.ts --option Hedgehog_Shell=0
```

Games start from cutechess's random pick of 8-move positions (`8moves_v3.epd`),
each played with both colours. `--book none` starts every game from the initial
position instead, for measuring a player's own opening; the games then vary
only when a player does, such as `sf<elo>`. `--book FILE` plays the positions of
another EPD file in order, each with both colours, for short starts that still
leave the opening to the players (`extra/variants/engine-hedgehog/starts2.epd`).
`--variant 960` plays Chess960 (cutechess `fischerandom`) from a `--book FILE` of
Chess960 start positions.

To measure a bot with its web-app opening book (`extra/web/books.js`), point
`--engine` at `book-engine.js`, a UCI proxy that answers from the book as the
app does (from level 2, from the standard start) and passes everything else to
the engine. It is configured by environment, since `--engine` takes one path:
`PEDAGOG_APP_BOOK` (`pedagog`, `aggressive`, `constrictor` or `hedgehog`) and
`PEDAGOG_BOOK_ENGINE` (the engine's source relative to the repo root, default
`engine.ts`; cutechess sets its own working directory). Book moves have no
eval comment in the PGN.

```sh
PEDAGOG_APP_BOOK=hedgehog PEDAGOG_BOOK_ENGINE=extra/variants/engine-hedgehog/engine-hedgehog.ts \
  bun run match L10 sf1550 200 --book none --engine extra/tools/book-engine.js --tag hedgehog-book-vs-sf1550
```

Every match writes a PGN and a same-tag JSON metadata file under `extra/tools/out/`.
Metadata records the wrapper invocation and exact cutechess argument vector,
result, seed, opening-book hash, engine/tool/runtime hashes, Git revision/dirty
status, runtime, and available CPU concurrency. Opening selection uses
cutechess's seeded random order (`-srand`); use `--concurrency 1` when
repeatable scheduling matters. Outputs are never replaced unless `--force`
is explicitly supplied; use a new tag for each run. Match summaries are no
longer appended to a shared history file.

On Windows a running match keeps the PC from sleeping
(`SetThreadExecutionState`); Windows drops the request when the match exits,
so there is nothing to undo. Closing the lid or pressing the power button can
still sleep the PC.

## Retuning Pencil's levels

`extra/tools/tune-pencil.js` puts the `LEVEL_SETTINGS` rows of `engine.ts`
back on their target ratings (945 at level 2, 101 more per level, 1755 at
level 10). It follows `extra/variants/engine-pencil/TUNING.md` step 3 with no
judgement calls:

```sh
bun extra/tools/tune-pencil.js --simulate         # check the tool: no games, a made-up model
bun extra/tools/tune-pencil.js                    # report only
bun extra/tools/tune-pencil.js --write --gates    # also write engine.ts, the book's ladder and the course key
```

- Round 0 rates the current rows. If every level passes, it stops there.
- Otherwise it rates a path of settings per depth, places each level on it
  and checks again, at most `--rounds` times (default 3).
- Each side has its own `Skill_Seed`; Maia-1100, -1500 and -1900 are the outside
  players; Maia-1900 is held at 1755.
- A level misses only if its 95% interval lies outside the tolerance
  (`--tolerance`, default 30). "unclear" means more `--games` would settle it.
- Games run in 28-game chunks under `extra/tools/out/tune-pencil/<tag>/`.
  A stop loses one chunk at most; the same command resumes. `--hours H` stops
  starting chunks after H hours.
- `--write` also runs `extra/variants/engine-book/pencil-ladder.js --dir` on the
  last verification games. `extra/tests/ladder.test.js` fails while
  `pencil-ladder.json` rates other settings than `engine.ts` plays.

## Analyzing results

`extra/variants/engine-aggressive/style.py` summarises how each player in a set of PGNs plays: an
aggression score (3 × knowing sacrifices + checks, per 100 moves), sacrifices
versus blunders, checks, how close its pieces stand to the enemy king, material
imbalance, evaluation swings, score and game length:

```sh
python extra/variants/engine-aggressive/style.py extra/tools/out/l5-vs-r5.pgn
```

For a draft comparison of space-taking and constriction, use
`python extra/variants/engine-constrictor/style-constrictor.py --json extra/tools/out/constrictor.json match.pgn`.
It reports enemy-half squares attacked outside enemy pawn control, the space
edge over the opponent, the opponent's pseudo-legal mobility, and pawn advance.
It samples positions after each player's own moves with at least 20 pieces.
The numbers are uncalibrated proxies, not a style classification: compare
against a baseline with similar opponents, openings, and game lengths.

Fit Elo only against an explicitly chosen PGN set. The tool intentionally does
not glob all historical matches:

```sh
bun extra/tools/elo.js --anchor maia-1900=1755 --json extra/tools/out/elo-preview.json \
  extra/tools/out/r10/r10-L2-vs-maia-1100.pgn extra/tools/out/r10/r10-L3-vs-L2.pgn
python extra/tools/blunders.py --out extra/tools/out/blunders-preview.json \
  extra/tools/out/r10/r10-L2-vs-L1.pgn
python extra/variants/engine-aggressive/style.py --json extra/tools/out/style-preview.json \
  extra/tools/out/r10/r10-L5-vs-R5.pgn
python extra/tools/plot.py --elo extra/tools/out/elo-preview.json --style extra/tools/out/style-preview.json \
  --out extra/tools/out/skill-curve-preview.png
```

The round-10 calibration archive (the PGNs behind the published figures, played by
the engine of commit `bebea84`, which has changed since) is only in Git history:
`git show 3d87460:docs/calibration-baseline/README.md`. See
[`COLOPHON.md`](../docs/COLOPHON.md) for the measurement method and interpretation.

## Comparing UCI output

`extra/tools/uci-diff.js` feeds the same UCI scripts (perft, searches at every
skill level and style, Chess960, bench) to `engine.ts` and to another engine,
and compares the output line by line, ignoring timing. Use it to check a port,
or that a refactor plays exactly as before:

```sh
bun run diff bun path/to/old/engine.ts
bun run diff java -jar ports/kotlin/engine.jar
```

It prints `ALL 38 IDENTICAL` and exits 0 when everything matches.
