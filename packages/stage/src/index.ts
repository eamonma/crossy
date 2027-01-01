// The show a board puts on once its puzzle is solved (PROTOCOL.md section 12, "A show"). The rules, in order, are
// vectors/stage/README.md.
//
// For whoever plays: `readShow`, `openStage` of it on the solved grid and `at` for each moment, `soundsOf`,
// `lengthOf`, and `stillOf` for less motion. For whoever makes one: `faultsOf`, and `sceneSvg` for stills.
export { faultsOf } from "./faults";
export type { Ink } from "./ink";
export { LIMITS } from "./limits";
export { readShow } from "./reading";
export { lengthOf, openStage, sceneAt, stillOf } from "./scene";
export type {
  Eyes,
  Face,
  Painted,
  PaintedDark,
  PaintedLetter,
  PaintedProp,
  PaintedSquare,
  Pose,
  Scene,
  Scrap,
  Stage,
} from "./scene";
export { soundsOf } from "./sounds";
export type { Heard } from "./sounds";
export { sceneSvg } from "./svg";
export type { Light } from "./svg";
