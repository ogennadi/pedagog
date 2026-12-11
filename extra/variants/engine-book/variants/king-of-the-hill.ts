/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* King of the hill: chess, but a king that reaches d4, e4, d5 or e5
   wins at once. */

const HILL: readonly Square[] = [
  makeSquare(3, 3), makeSquare(4, 3), makeSquare(3, 4), makeSquare(4, 4),
];

/* How many king steps square `sq` is from the hill. */
function stepsToHill(sq: Square): number {
  return Math.min(...HILL.map((hill) => Math.max(
    Math.abs(fileOf(sq) - fileOf(hill)), Math.abs(rankOf(sq) - rankOf(hill)),
  )));
}

const KING_OF_THE_HILL: Rules = {
  ...CHESS,
  name: "kingofthehill",
  parseFen: (fen) => parseFen(fen, KING_OF_THE_HILL),
  endScore: (pos, ply) => {
    const us = pos.sideToMove;
    if (HILL.includes(pos.kingSq[opponent(us)])) return -MATE + ply;
    if (HILL.includes(pos.kingSq[us])) return MATE - ply;
    return null;
  },
  isDraw: drawnByRule,
  evaluate: (pos) => {
    const us = pos.sideToMove, them = opponent(us);
    const race = stepsToHill(pos.kingSq[them]) - stepsToHill(pos.kingSq[us]);
    return evaluate(pos) + 30 * race;
  },
};
