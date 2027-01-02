import { getSpace, type BoardLayout } from "@gamermon/monopoly-engine";
import { type BoardSpace } from "./boardData.js";

export { fmtCash, fmtClock } from "./boardData.js";

export function getSpaceByPos(pos: number, layout: BoardLayout = "classic40"): BoardSpace {
  return getSpace(pos, layout);
}
