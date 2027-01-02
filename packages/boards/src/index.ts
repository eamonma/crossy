// A dressed puzzle's boards (PROTOCOL.md section 12, "A strip of boards"). The format, in order, is
// vectors/boards/README.md.
//
// For whoever plays: `readLayers` for the board being solved and `readStrip` for the ending, then `momentAt` for
// where everything is, `shapesAt` for what a drawing paints, and `squareAt` for what comes over the squares.
// For the server: `readStrip` of what a maker has, `timed`, `overLimits` of that, and then `cutStrip`, the one
// way a strip leaves it.
export { boardAt, lengthOf, lessMotionAt, momentAt } from "./strip";
export type {
  BoardOn,
  Frame,
  Moment,
  SquareAt,
  ThingAt,
  ThingOn,
} from "./strip";
export { shapesAt } from "./drawing";
export type { Matrix, Shape } from "./drawing";
export { apart } from "./lab";
export type { Rgb } from "./lab";
export { squareAt } from "./squares";
export type { GridSize } from "./squares";
export { readDrawing, readLayers, readStrip } from "./reading";
export { LIMITS, overLimits } from "./limits";
export type { Limit } from "./limits";
export { stepsTo, timed } from "./steps";
export type { Step, What } from "./steps";
export { cutStrip } from "./cut";
export type { Cut } from "./cut";
