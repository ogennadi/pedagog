/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Racing kings: the first king to the eighth rank wins, and no move
   may give check. If white gets there first, black has one move to
   draw by getting there too. */

const GOAL_RANK = 7;

/* Can black's king still step to a safe square on the goal rank? */
function blackCanReachGoal(pos: Position): boolean {
  const king = pos.kingSq[BLACK];
  return KING_OFFSETS.some((offset) => {
    const sq = king + offset;
    return onBoard(sq) && rankOf(sq) === GOAL_RANK &&
      (pos.board[sq] === EMPTY || colourOf(pos.board[sq]) !== BLACK) &&
      !isSquareAttacked(pos.board, sq, WHITE);
  });
}

const RACING_KINGS: Rules = {
  ...CHESS,
  name: "racingkings",
  startFen: "8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1",
  parseFen: (fen) => parseFen(fen, RACING_KINGS),
  makeMove: (pos, move) => {
    const next = makeMove(pos, move);
    return next !== null && inCheck(next) ? null : next;
  },
  endScore: (pos, ply) => {
    const home = (colour: Colour) => rankOf(pos.kingSq[colour]) === GOAL_RANK;
    const whiteHome = home(WHITE), blackHome = home(BLACK);
    if (!whiteHome && !blackHome) return null;
    if (whiteHome && blackHome) return DRAW;
    const lastChance = pos.sideToMove === BLACK && whiteHome;
    if (lastChance && blackCanReachGoal(pos)) return null;
    return home(pos.sideToMove) ? MATE - ply : -MATE + ply;
  },
  noLegalMoveScore: () => DRAW,
  isDraw: drawnByRule,
  evaluate: (pos) => {
    const us = pos.sideToMove, them = opponent(us);
    const race = rankOf(pos.kingSq[us]) - rankOf(pos.kingSq[them]);
    return evaluate(pos) + 60 * race;
  },
};
