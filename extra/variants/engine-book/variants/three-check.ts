/// <reference path="../../engine-two-knob/engine-two-knob.ts" />
/* Three-check: chess, but the third check given wins. FEN carries the
   checks each side still needs, "3+3", after the en passant field. */

interface ThreeCheckPosition extends Position {
  readonly checksToGo: readonly [white: number, black: number];
}

/* The checks each side still needs in `pos`: three each if unsaid. */
function checksToGo(pos: Position): readonly [number, number] {
  return (pos as ThreeCheckPosition).checksToGo ?? [3, 3];
}

const THREE_CHECK: Rules = {
  ...CHESS,
  name: "3check",
  parseFen: (fen) => {
    const parts = words(fen);
    const at = parts.findIndex((part, i) => i >= 4 && part.includes("+"));
    const [white, black] =
      at >= 0 ? parts[at].split("+").map(Number) : [3, 3];
    const rest = parts.filter((_, i) => i !== at).join(" ");
    const checks: ThreeCheckPosition["checksToGo"] = [white, black];
    return { ...parseFen(rest, THREE_CHECK), checksToGo: checks };
  },
  toFen: (pos, chess960) => {
    const fields = words(toFen(pos, chess960));
    const [white, black] = checksToGo(pos);
    return [...fields.slice(0, 4), `${white}+${black}`, ...fields.slice(4)]
      .join(" ");
  },
  makeMove: (pos, move) => {
    const next = makeMove(pos, move);
    if (next === null || !inCheck(next)) return next;
    const [white, black] = checksToGo(pos);
    const checks: ThreeCheckPosition["checksToGo"] =
      pos.sideToMove === WHITE ? [white - 1, black] : [white, black - 1];
    return { ...next, checksToGo: checks };
  },
  endScore: (pos, ply) => {
    const togo = checksToGo(pos), us = pos.sideToMove;
    if (togo[opponent(us)] <= 0) return -MATE + ply;
    if (togo[us] <= 0) return MATE - ply;
    return null;
  },
  // Any piece but a king can still give check.
  isDraw: (pos) => drawnByRule(pos) || pos.pieceCount.every(
    (n, piece) => n === 0 || typeOf(piece) === KING),
  evaluate: (pos) => {
    const togo = checksToGo(pos), us = pos.sideToMove;
    return evaluate(pos) + 80 * (togo[opponent(us)] - togo[us]);
  },
};
