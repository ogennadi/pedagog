# Style ideas

> engine.ts here means the engine before Pencil, kept as
> `extra/variants/engine-two-knob/engine-two-knob.ts`.

Working notes, 2026-11-17. Candidate playing styles for new Pedagog variants that a
player can recognise from one game against an engine of about Maia-1900 strength (level 10).
Already tried, so left out: Aggressive (checks, sacrifices, king tropism), Constrictor (space,
pawn storms, restricting pieces), engine-human, engine-searchless and the random mover.

## What makes a style detectable in one game

- In a blind Mystery game (a coin flip between the style and the Reference), judging by one
  yes/no sign is right about (style % + 100 - usual %) / 2 of the time. Being right 80% of the
  time needs a sign that shows in about 60 more games in 100 than it does for the Reference.
- So the best signs are rare in normal play and can be made frequent by the style. Signs that
  are already common (early endgames, early queen trades) cannot separate styles.
- Lessons from Aggressive and Constrictor (COLOPHON Part III,
  `engine-constrictor/CONSTRICTOR-TUNING.md`):
  - A style is felt only when drastic; pay for it with depth (the deeper ladder).
  - A root bias moved a discrete, visible event (checkBias: checks) but not a diffuse one
    (squareBias: the bind).
  - One-sided terms worked where colour-symmetric ones did not (oneSided, restrict).
  - Judge a style by the share of games that show it (bind%), not by averages.

## How the usual rates were measured

A throwaway python-chess script (not committed) over local match PGNs in `src/tools/out/`:

- plain: engine.ts level 10 vs Maia-1900, 300 games (`r11/verify3/r11v-L10-vs-maia-1900.pgn`)
- Maia: Maia-1900 in those same games
- Aggressive and Reference level 10 vs Maia-1900, 300 games each (`r10/`)
- Constrictor (guard 500) vs Maia-1900, 100 games (`tune/G1.pgn`)

A rate is the share of games in which that player shows the sign. Events count only the
player's own moves after the book; snapshots ("at move 20") count moves from the start of the
game, book included, so opening-shape signs partly measure the book. "(game)" marks signs that
belong to the game rather than to one player.

## Strong candidates: the sign is rare in normal play

- **Active King.** The king walks up the board while the opponent's queen is still on. Sign:
  king on its 3rd rank or beyond after 2+ of its moves: plain 1.0%, Maia 0.7%. Lever: a forward
  king table, gated by how many enemy pieces bear on the king. Risk: the largest strength cost.
- **Hedgehog / Hippo.** Pawns on its own 3rd rank, double fianchetto, pieces behind them, then
  a pawn break once you overextend; the Constrictor's opposite. Sign: 4+ pawns on its 3rd rank
  at move 15: plain 1.3%, Maia 6.0%; double fianchetto: 0-1%. Lever: one-sided pawn tables
  (reward rank 3, penalise past rank 4 in the middlegame), a fianchetto bonus, a bonus for loose
  enemy men in its half. Rodent II's `low.bin` guide book opens with moves that stay off the
  4th and 5th ranks. Risk: passivity.
- **Pinner.** Pins knights to queens and kings (Bg5, Bb5, Bg4) and piles up on pinned pieces.
  Sign: 3+ new pins in a game: plain 2.3%, Maia 2.3% (about 0.5 a game). Lever: an eval term
  per pinned enemy piece plus a root pin bias, like checkBias. Risk: low; pins are sound.
- **Invader** (Rodent's `forwardness` flair, `Rodent/MANUAL.md`, "Flairs"). Parks knights,
  bishops and rooks in your half. Sign: 3+ of its pieces in your half at move 20: plain 0.3%,
  Maia 1.4%, Aggressive 0.3%, so it is not king tropism. (Constrictor's outpost term needed
  pawn-defended, unassailable squares and barely registered.)
- **Hustler** (schnecken_bot's trap book plus TrappyBeowulf's Trappy Minimax). Trap-laden
  openings (Damiano, Lasker trap, Fishing Pole, Greek gift, Stafford and Halloween gambits in
  `schnecken_bot/src/chess/engine/books/book.rs`), then middlegame moves whose natural-looking
  reply only loses when searched deeper. Trappy Minimax (`TrappyBeowulf/trappy.c`, `comp.c`)
  keeps each opponent reply's score at every iterative-deepening depth; a reply that looks
  better for the opponent at shallow depths than at the final depth is a trap, and the move
  that sets it gets credit. Pedagog's iterative deepening already produces those scores.
- **Trickster.** Like the Hustler's middlegame, but with engine-human's 1900 move model as the
  opponent model: prefer near-best moves whose most likely human reply loses. Might gain
  strength against Maia, itself a human model. Needs a bait metric (SEE plus Stockfish).
- **Style opening books.** A themed repertoire, visible from move 1, nearly free in strength,
  and it pairs with any eval style (Rebel notes its Tal-style nets play best with a gambit
  book). Sources:
  - Rodent II's guide books (`Eguzki/bin/OS/win32/Engines/rodentII/books/guide/readme.txt`):
    active (Kasparov plus Benoni), flank (flank openings, fianchettos), low (Hippo-like), solid
    (Karpov, Uhlmann), tricky (Morozevich, "wide and tricky"), Nimzowitsch, Petrosian.
  - Lucas Chess's opponent list (`Eguzki/Resources/IntFiles/wicker.ini`): gambit, exotic,
    solid, flank, and Tal's, Karpov's, Capablanca's, Euwe's and Lasker's openings.
  - ShashChess's live book (`ShashChess/README.md`): a book from a named Lichess player's
    games, such as your own.
- **Anarchy** (Annie's anarchy bonus in `Annie/search.nim`; Bread's `nonsense` option).
  Bongcloud, en passant whenever possible (and pawn pushes that invite it), underpromotion,
  tripled pawns, keeps its queen; each only within a set margin of the best move. Signs: en
  passant 1-5%, tripled pawns about 1%, underpromotion 0%. A gimmick, but unmistakable.
- **Copycat.** Mirrors your last move when that is within a few centipawns of the best. Sign:
  2+ mirrored moves: plain 0%, Maia 1.3%. A gimmick, but a good positive control for Mystery
  mode: if the player cannot spot it, the protocol is broken.

## Medium candidates: need the sign in about 80% of games

- **Opposite-wing castler.** Castles queenside and races pawn storms. Castles long: plain
  11.3%, Maia 4.3%; kings on opposite wings at move 20: 9.1% (game). Lever: a root bias for
  O-O-O. Overlaps the Constrictor's storm term.
- **Exchange sacrificer.** Gives a rook for a knight or bishop for lasting gains. Exchange down
  for 6+ plies, blunders included: plain 6.3%, Maia 8.3%. Lever: a lower middlegame rook value
  plus outpost and structure terms. Unlike Aggressive's sacrifices, not aimed at the king.
- **Harasser / queen hunter.** Every move attacks something; kicks your queen with pawns and
  minor pieces. 8+ quiet moves that make a new threat: plain 5.3%, Maia 14%; 3+ queen kicks:
  plain 5.3%, Maia 13.7%. Lever: a root threat bias (a new attack on a loose or more valuable
  piece); FunComp's initiative term (`FunComp/README.md`).
- **Bishop-pair collector.** Trades knights for bishops, chases bishops with a3/h3, opens the
  position. Holds the pair against at most one bishop for 10+ plies: plain 7.3%, Maia 18.7%.
- **Heavy artillery.** Doubles rooks, builds queen-and-rook batteries. Doubled rooks after 3+
  of its moves: plain 0.3%, Maia 16%.
- **Greedy materialist.** Takes every pawn and gambit, raids b2/b7 with the queen. Queen takes
  a deep pawn before move 20: plain 9.7%, Maia 10%. Lever: material above 100% (Aggressive
  used 25%). Needs the opponent to offer material.
- **Imbalance seeker.** Steers into queen vs rook and minor, rook vs two minors. Imbalance for
  10+ plies: 15% (game). Lever: Gambit Fruit's "elephantiasis" (a TODO in
  `Gambit_Fruit/README.md`): bigger pieces lose value when many smaller enemy pieces remain.
- **Passer runner.** Creates and pushes passed pawns. A passed pawn on its 6th rank by move 40:
  plain 4.7%, Maia 23.7%.
- **Opener** (Rodent's `likesClosed` below 0). Trades central pawns and opens files; the
  Constrictor's opposite. 4+ pawn-takes-pawn captures by move 20: 7% (game).
- **Mirror-you** (Rodent's personality nets trained on one player's games). Train
  engine-human's concept weights on one player's games, a famous attacker or yours, and use
  them to guide Pedagog's search.
- **Peacemaker / Armageddon.** Seeks trades, locked pawns and repetitions: Komodo's contempt
  run negative (its README, bundled under `Cyrano/bin/OS/win32/Engines/komodo/`, says positive
  contempt discourages trades, blocked pawn structures and early repetitions). Or Winter's
  Armageddon mode (`Winter/README.md`): plays for a win as White and a draw as Black. Draw by
  repetition by move 30: 4.3% (game). Needs the opponent's cooperation, and may annoy.
- **Mood by position** (ShashChess's Shashin zones, `ShashChess/README.md`). Attacks like Tal
  when ahead, defends like Petrosian when behind; its "Psychological" variety adds randomness
  only in chaotic positions. One game usually shows one mood. Jackal's twist
  (`Jackal/README.md`): sacrifices more the more it is winning, then converts with a
  proof-number search.

## Weak: the sign is already common (skip)

- Trader / simplifier: 6 or fewer knights, bishops, rooks and queens left by move 25 in 45% of
  games already.
- Queen trader: queens off by move 20 in 28% of games already.
- Knight lover: plain starts a bishop-for-knight trade in 42% of games (Maia 19%).
- Never castles: plain's king is still central at move 15 in 42% of games (Maia 9%).
- Regrouper: the same piece moves 3 times in quick succession in 34-53% of games.
- Ugly pawns: its own doubled pawns at move 20 in 19-30% of games.

## Already covered elsewhere

- Aggressive: Patricia, Jackal, Chess System Tal (incl. its ABSURD and EXTREME nets), Velvet's
  Risky style, Rodent's Tal and Chaotic personalities, Gambit Fruit, BetterThanCris.
- Constrictor: Snaky, Rodent's Nimzoid.
- Human-like: Maia, Claudia, Neophyte, Eclipse.
- Irina's animal personas (`Irina/src/person.c`) mix per-move policies: random, closest to the
  enemy king, any capture, 2-ply material, full engine. At 1900 the odd moods read as blunders.
- Historical engines (Morlock; PyTuroChamp: Turochamp, Bernstein, SOMA, Shannon): subtle tells.

## Techniques worth borrowing

- **Moves-to-reach over safe paths** (TideEval): per piece and square, the moves needed to get
  there without crossing a square where it would be taken. A better measure than straight-line
  distance for king tropism and the Invader, and it finds trapped pieces and fork squares one or
  two moves ahead, engine-searchless's documented weak spot.
- **Evaluation layered by moves ahead** (TideEval): values for now, in 1 move, ... in 6,
  compared in that order; one knob could make a style impatient or plan-driven.
- **Asymmetric own/opponent weights** (Rodent's Own*/Opp* options): the general form of the
  Constrictor's oneSided.
- **Training-data filters as a style menu** (Patricia's README, bundled at
  `Eguzki/bin/OS/linux/Engines/patricia/README.md`): compensation, exposed king, space,
  opposite-side castling storms, development lag, uncastled open king, pieces aimed at the
  king, an untradeable monster minor piece.
- **Quick regression sets** (TideEval): Lichess puzzles by rating band, including "avoid mate
  in 1", and rated human games, as checks between full matches.

Engine paths are under `../engine-list/.cache/src/`.
