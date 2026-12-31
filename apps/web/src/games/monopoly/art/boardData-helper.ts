import { BOARD_SPACES, type BoardSpace } from "./boardData.js";

export { fmtCash, fmtClock } from "./boardData.js";

export function getSpaceByPos(pos: number): BoardSpace {
  const space = BOARD_SPACES[pos];
  if (!space) return BOARD_SPACES[0]!;
  return space;
}
