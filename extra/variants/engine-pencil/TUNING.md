# Tuning Pencil's levels

How to put Pencil's `LEVEL_SETTINGS` back on their target ratings
after a change to how it plays, and the decisions behind it.

## When to retune

Retune only after a change that alters which moves a level plays,
and only once the design is frozen (STABILITY.md says when): every
retune costs hours of games and changes the course's pinned node
counts.

- **Retune**: the evaluation (`VALUE`, the endgame switch), the
  search (depth, pruning, what is searched), the visions or what
  they apply to (`seesMove`).
- **Check only** (`style-human.py --positions`, step 2 below): a
  change that keeps every rate but moves which move is overlooked,
  such as a new key, a new look formula or a new seed mapping.
  If the rates stay within the gates, no games are needed.
- **Nothing**: move-order ties, output (`d`, `eval`), the UCI
  layer, Chess960 and variants. Node counts may still change; see
  step 6.

## Steps

All CPU-heavy steps use at most 14 workers or games at once
(half of my 28 logical cores).

### One command

`extra/tools/tune-pencil.js` does steps 3-6 on `engine.ts`
(`extra/tools/README.md`, "Retuning Pencil's levels"):

    bun extra/tools/tune-pencil.js --write --gates

It stops after round 0 if the current rows pass. `--gates` runs
step 2 on the placed rows. Run steps 1-6 by hand only to try a
copy of the engine or to change the method.

### 1. Freeze a copy

Copy the engine to a file named for the try, so scores and matches
name it, e.g. `pnew.ts`. Results are stored by that name.

### 2. Mistakes against people (minutes)

For each level n, score it on 100 games of the Lichess bin rated
800 + 100n (bins 1000-1900 exist, so level 10 uses 1800):

    bun extra/variants/engine-human/score.ts \
      --engine pedagog:5:path\to\pnew.ts --bin 1300 \
      --games 100 --workers 14

Then compare it with people (and with the previous try):

    python extra/variants/engine-simplehuman/style-human.py \
      --positions --workers 14 --baseline pedagog-5-pold \
      extra\variants\engine-human\data\score-pedagog-5-pold-1300.tsv \
      extra\variants\engine-human\data\score-pedagog-5-pnew-1300.tsv

Gates, as times people's rate:

- blunders 1.1-1.6
- mates in one missed and allowed 0.75-1.46
- hangs material: as low as the rest allows (no gate yet)

`score.ts` plays seed 1 only. Since the looks fix the rates barely
change with the seed (quiet moves 0.771-0.775 over all 96 seeds at
level 3), so seed 1 stands for all.

### 3. Place each level (hours)

The knobs are a level's `vision` and `checkVision`. Change the
visions first. Levels 2-9 use depth 5 at most; add a ply only when
a level at vision 97 is still too weak. `captureVision` follows
from `vision` in `skillFor`.

Maia-1900 (1755) is the standard. Maia-1100 and Maia-1500 (lc0,
nodes=1, the same setup) are anchors near the lower levels; the
fit gives their ratings. Each level plays the Maia nearest to it,
the levels next to it, and levels two apart. Weight placement on
the Maia games: games between levels exaggerate gaps, most of all
across a change of depth.

Give each side its own `Skill_Seed` (`match.js --skill-seeds A,B`,
both in 1-96, for example s and s + 48). With one seed both sides
share blind spots, and the gaps between levels grow.

    bun extra/tools/match.js L5 maia-1500 100 --engine path\to\cfg.ts \
      --seed 7 --skill-seeds 7,55 --concurrency 14 --tag cfg-m1500-a
    bun extra/tools/match.js L5 prev:L5 100 --engine path\to\cfg-a.ts \
      --previous-engine path\to\cfg-b.ts --seed 8 --skill-seeds 8,56 \
      --concurrency 14 --tag a-b-a

Stop a match early when it is one-sided: after 24 games, a score
below 15 % or above 85 % carries little information. Then fit
every level at once from all the tags' PGNs (elo.js holds
maia-1900 at 1755 by default):

    bun extra/tools/elo.js --json extra\tools\out\pnew-elo.json \
      extra\tools\out\pnew-*.pgn ...

- A level passes when its gap to the level below is within 30 Elo
  of the targets' gap (101), and level 10 is near 1755.
- `extra/tools/tune-pencil.js` plays and fits these matches itself.
- Level 1 (random) is never placed. Level 10's games (depth 6)
  are the slowest of all: a 100-game match against a depth-5
  level takes about 11 minutes.

### 4. Gates again

Repeat step 2 with the placed settings. Lowering a vision to lose
strength brings blunders back, so a level can pass step 3 and fail
here. If it does, note it rather than trade strength for mistakes:
both are goals, and which wins is the user's call.

### 5. Write the table

Put the visions into `LEVEL_SETTINGS`. Keep the measured ratings
here, not in `engine.ts`: they change with every retune.

### 6. The course

The course pins numbers that follow from the table:

- `extra/course/tests/step-18.test.js`: mate in one at depth 3, at
  the default level (10 from step 24), whose check vision may now
  overlook it at seed 1.
- `extra/course/tests/step-24.test.js`: `skillFor`'s result, each
  level's depth and move, and the level 8 search (nodes, move).
- `extra/course/tests/step-25.test.js`: `bench 3`'s node count.
- `docs/course/README.md`: the same numbers in the hints (steps 16
  and 25).

Then:

    bun extra/course/key.js --accept
    bun extra/course/run.js --key
    bun extra/course/run.js 25 engine.ts

## Decisions so far

### Looks fix (2026-12-10)

Before: each move got one look, `glance(handKey(after), seed)`, and
a capture a second, `glance(firstLook, seed)`.

- The second look was a function of the first, so at seed 1 (the
  default) captures had no second chance, and over the seeds the
  chance of noticing a capture ran from v/97 to 100 %.
- Every one-step pawn push changes the key by the same amount, so
  all of a position's pushes shared one look: seen or missed
  together.
- Seeds above 96 were clamped to 96, so the web app's and tools'
  large seeds all played one opponent.

Now:

- **One look per move**: glance(handKey(after) + f x f, seed),
  where f is the from-square's number (a1 = 1 ... h8 = 64). A
  second independent look would double the hand work.
- **f x f, not f**: with f, neighbouring squares get neighbouring
  looks at seeds 1 and 2, so pushes were still seen or missed
  together (67 % of positions at seed 1; 34 % if independent). Any
  multiple of f has a seed like that. With f x f the worst seed is
  40 %.
- **captureVision = v x (2 - v/97)**, rounded: the chance of
  noticing with either of two independent looks, as one number.
  Try 15 found that less than a full second look makes every level
  hang far more material.
- **Checks unchanged**: one look against `checkVision`.
- **Seeds wrap** into 1..96 instead of clamping; 1..96 are
  unchanged.

Measured (step 2, 100 games, old -> new, times people's rate):

- level 3: blunders 2.29 -> 1.65, hangs 6.0 -> 3.0,
  times off people 1.94 -> 1.41, matching 23.9 -> 28.4 %
- level 5: blunders 1.96 -> 1.54, hangs 5.5 -> 2.7,
  times off people 2.00 -> 1.54, matching 28.3 -> 30.6 %
- level 8: blunders 1.56 -> 1.15, hangs 2.9 -> 1.35,
  times off people 1.59 -> 1.25, matching 29.8 -> 31.1 %
- mates in one missed and allowed: 0.69-1.0 at all three

The levels now blunder less, so levels 3-9 are probably stronger
than their targets: step 3 is next.

### Retune (2026-12-10)

- Knob: vision only, check share kept (step 3); whole numbers out
  of 97, not multiples of 5, so a step is about 14 Elo, not 70.
- Opponent: engine.ts (now engine-two-knob.ts) at the same level,
  for its measured ratings;
  level 10 against maia-1900. 400 games each (100-game tags, seeds
  1-4), driven by `extra/tools/out/pencil-tune/tune.mjs` (not kept
  in git; it resumes from the tags' PGNs).
- Tolerance 30 Elo, three rounds at most.

Result (rating / target):

- Unchanged and within 30: L2 949/945, L3 1068/1046, L4 1153/1148,
  L5 1222/1249, L6 1329/1350, L8 1528/1553, L9 1654/1654.
- L7: vision 90 -> 93 (check 65 -> 67): 1407 -> 1468/1451.
- L10: full vision already, so its check vision was the knob:
  80 -> 1695, 97 -> 1879, 86 -> 1765/1755. About 11 Elo per 97th,
  steep because a missed check is often a missed mate.

The looks fix made the levels blunder less but hardly changed
their strength: only L7 and L10 moved.

Gates (step 4) at the changed levels:

- L7, bin 1500: blunders 1.29, mates in one allowed 0.97, missed
  1.17. Passes.
- L10, bin 1800: blunders 0.92, mates in one allowed 0.29, missed
  0.50 (of 27). Fails low: it makes fewer mistakes than 1800-rated
  people, and lowering check vision to add them costs strength
  (80 was already 60 Elo short). Accepted: the top level erring
  less than people is the safe side. Fixing it would need depth 7
  (about 7 times slower) with lower visions.
- L2, L4, L6 and L9 have not been scored against people.

### Maia-1900 only (2026-12-11)

Pencil became engine.ts; the old engine is
`extra/variants/engine-two-knob/`. It is no longer a standard:
step 3 now rates the levels in a chain from Maia-1900.
`LEVEL_SETTINGS` holds only each level's target rating.

### Maia anchors (2026-12-26)

Step 3 now uses Maia-1100, Maia-1500 and Maia-1900 as anchors.
Each side has its own `Skill_Seed` (`match.js --skill-seeds`).
One elo.js fit of all 138 matches places the levels.
Maia-1900 is held at 1755.

| level | depth | vision | check | rating | 95% | target | gap |
|---|---|---|---|---|---|---|---|
| 2 | 3 | 76 | 65 | 976 | 928–1022 | 945 | |
| 3 | 3 | 82 | 73 | 1096 | 1056–1139 | 1046 | 120 |
| 4 | 3 | 87 | 81 | 1200 | 1170–1231 | 1148 | 103 |
| 5 | 3 | 92 | 88 | 1304 | 1272–1334 | 1249 | 104 |
| 6 | 4 | 89 | 83 | 1412 | 1377–1441 | 1350 | 108 |
| 7 | 4 | 95 | 90 | 1524 | 1503–1547 | 1451 | 112 |
| 8 | 5 | 90 | 85 | 1598 | 1574–1619 | 1553 | 74 |
| 9 | 5 | 95 | 85 | 1711 | 1695–1730 | 1654 | 113 |
| 10 | 6 | 97 | 86 | 1798 | 1781–1820 | 1755 | 87 |

- Every gap is within 30 of 101; the smallest is 74 (L7–L8).
- The fit puts Maia-1100 at 1497 and Maia-1500 at 1640.
- L10 scores 1765 against Maia-1900 alone (400 games).
  The joint fit puts it at 1798.
- Levels 2–4 score below 30% against Maia-1100.
  Levels 2–5, 7 and 9 played under a quarter of their games
  against Maia. Their ratings rest mostly on games between
  levels and other settings.
  No weaker Maia net exists for an outside anchor.
- At depth 5, vision 90 rates near 1559 with check vision 80.
  Visions 91–97 with check visions 78–86 rate near 1650–1700.
- The tuner played 18,488 games in about 3.2h of match time.
  It also reused the 400 L10 games from the earlier tune.
  Data: `extra/variants/engine-book/pencil-ladder.json`.
