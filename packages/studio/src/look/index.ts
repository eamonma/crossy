// A puzzle's look (design/studio/ARCHITECTURE.md, section 3.8): what a board has, every change a maker can make to
// it, how one board becomes the next, and the strip of boards it is published as.
export * from "./edit";
export {
  equal,
  flatOf,
  isColors,
  isThere,
  keysApart,
  litOf,
  looksSame,
  near,
  read,
  readOf,
  squaresOf,
  thingsOn,
} from "./flat";
export {
  BARE,
  BOARD,
  LINE_MAX,
  isOf,
  keyOf,
  placeIn,
  squareKey,
  squareOfKey,
} from "./keys";
export type { Own } from "./keys";
export {
  DRAWINGS,
  LOOK_NAMES,
  PATTERN,
  SQUARES,
  byNight,
  canMove,
  colorNames,
  colorsNamed,
  drawOn,
  isDrawing,
  isTraveler,
  lookOfDrawing,
  partUnder,
  patternChanges,
} from "./kit";
export type { Drawn } from "./kit";
export {
  colorPattern,
  colorsOf,
  namePart,
  patternColors,
  putPattern,
  takePart,
} from "./patternEdit";
export { contrast, patternByNight } from "./patternNight";
export { PATTERN_MOST } from "./patternRules";
export { PAINTS } from "./paints";
export type { PaintName } from "./paints";
export { MOST } from "./rules";
export { spell } from "./spell";
export { litOn, stripOf } from "./strip";
export {
  changesTo,
  holdOf,
  lengthOf,
  litCount,
  spansOf,
  startOf,
  timeOf,
  wayOf,
  waysFor,
} from "./times";
export type { Change, What } from "./times";
