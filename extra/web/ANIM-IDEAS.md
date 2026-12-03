# Win animation ideas

Fighting-game-style finishes (Guilty Gear, SF6) for `win-animations.js`,
tried on the demo page `animations.html?a=<id>`.

Constraints:

- CSS 3D, Web Animations and canvas only (no three.js).
- 60 fps on an iPhone 12 mini: few eased keyframes per element; animate
  only transform, translate, rotate, scale and opacity; no animated `filter`.

## Built

- A. Standees (`standees`): pieces stand up as cardboard cut-outs on a
  tilted 3D board.
- B. Rising blocks (`blocks`): squares rise into blocks like an
  equaliser; the winner on a podium, the mated king in a pit.
- C. Thick pieces (`slabs`): pieces pop up as thick cut-outs and spin.
- D. Flip panels (`panels`): squares flip like a stadium card stunt to
  show a giant winning king.
- E. 3D pieces: extruded three.js pieces. Removed (needed three.js).

Favourites so far: flipping, coronation, explosion, conga line.

## 2D overlays mixed with 3D

1. Inverting sunburst: rising blocks under rotating translucent rays
   that invert the colours seen through them (`mix-blend-mode:
   difference`); two counter-rotating sets make a moiré.
2. Impact frames: two or three frames of inverted and stark black and
   white at the hit, as in Guilty Gear.
3. Super cut-in: a slanted banner slides across with the winning king's
   portrait and speed lines.
4. Manga panels: the board splits into tilted comic panels, each a
   close-up (the mating piece, the mated king, the winner).
5. Paint splash: ink splatters in the winner's colour across the board,
   then drips away.

## In the vein of flipping

6. Venetian blinds: each rank turns as one slat to show the art.
7. Rubik's ranks: ranks and files rotate like a Rubik's cube, then
   unscramble.
8. Domino wave: squares tip over in a chain from the mating piece and
   stand back up.

## In the vein of coronation

9. Throne stairs: blocks rise into a staircase up to the winning king,
   who is crowned at the top while his side lines the steps.
10. Gold statue: the winning king turns to gold on a plinth, with a
    shine sweeping across.
11. Knighting: the winner's pieces kneel in turn as the king taps each
    with a sword.

## In the vein of explosion

12. Shatter and rewind: the board cracks like glass from the mated king,
    bursts into shards that fly at the camera and hang in slow motion,
    then a VHS rewind (tracking noise, ◀◀) puts it back together.
13. Black hole: the mated king collapses into a black hole that sucks in
    the loser's pieces, then spits the board back out.

## In the vein of conga line

14. Stadium wave: a Mexican wave runs through the pieces (or the squares
    as blocks), round and round.
15. Crowd surf: the winning king is passed over the heads of his
    pieces.
16. Conga on blocks: the conga line dances over rising blocks, up and
    down the steps.

## Art styles

17. Pencil sketch: the board is sketched over in pencil hatching; the
    winner stays in colour, circled in red, the mated king crossed out;
    then colour washes back like watercolour.
18. Manga ink: black-and-white ink with screentone dots and speed lines.
    - The CHECKMATE caption goes in the corner furthest from the winning
      king that doesn't cover either king.
19. 8-bit pixelate: the board drops to chunky pixels and a limited
    palette, with a chiptune-style "YOU WIN".
20. Other looks: woodcut, blueprint, stained glass, halftone print.

## More

21. Bazooka: the winning king pulls out a 3D bazooka and blows a hole in
    the losing king. The hole stays smoking until a new game is started.
    - The bazooka could be a CSS 3D stack (like thick pieces) or a few
      faces, since three.js is out.
    - The lasting hole and smoke need a layer that outlives `playWin`,
      cleared when the game page starts a new game.

## Demoscene

Classic demo effects (Second Reality, State of the Art, Amiga
cracktros); most run fine at low resolution on a canvas.

23. Boing ball: the Amiga's checkered ball bounces across the board and
    flattens the mated king.
24. Infinite checkerboard floor: the board tilts into an endless
    scrolling chessboard plane under a copper-bar sky.
25. Rotozoomer: the board tiles for ever and spins and zooms round the
    winning king.
26. Plasma: colour-cycling plasma on the squares, under the pieces.
27. Copper bars and a sine scroller spelling CHECKMATE.
28. Water ripple: rings spread from the mated king's square across the
    board.
29. Lens: a magnifying bubble bounces over the board.
30. Twister: each rank twists like a twister bar.
31. Glenz vectors: a translucent, faceted king in CSS 3D.
32. Tunnel: fly down a tunnel of board squares into the mated king.
33. Starfield with a 3D dot crown.
34. Rotoscoped dancers: the winning king dances in silhouette against
    flashing colours (State of the Art).
35. Hyper Demon (the game, 2022): the board drops into a void,
    prismatic streaks rush out of the mated king, red shards spiral into
    him and his red and cyan ghosts glitch apart, then an inverted
    impact frame.
- Not feasible: raymarched 4k intros (Elevated) need WebGL.

## Built (on the demo page, to review)

- 1 + 2. Inverting sunburst (`burst`): rising blocks under two
  counter-rotating, colour-inverting ray fans, with impact frames.
- 3. Super cut-in (`cutin`).
- 4. Manga panels (`manga`).
- 5. Paint splash (`splash`).
- 7. Rubik's ranks (`rubik`).
- 9. Throne stairs (`stairs`).
- 12. Shatter and rewind (`shatter`).
- 17. Pencil sketch (`sketch`).
- 18. Manga ink (`ink`).
- 19. 8-bit (`pixel`).
- 20. Other looks: woodcut (`woodcut`), blueprint (`blueprint`),
  stained glass (`stained`), halftone (`halftone`).
- 21. Bazooka (`bazooka`): the hole goes through the board to the page
  behind; on the demo page only (the lasting hole isn't wired in yet).
- 22. Rubber stamp (`stamp`): a CSS 3D rubber stamp swings down and
  stamps CHECKMATE across the board in translucent red ink.
- 23. Boing ball (`boing`).
- 25. Rotozoomer (`rotozoom`).
- 26. Plasma (`plasma`).
- 35. Hyper Demon (`hyper`).
- 27. Copper bars and a sine scroller (`copper`).
