// A handwritten letter, in bytes and as a shape to fill (../HAND.md).
export {
  handBytes,
  handSeconds,
  LONGEST_BYTES,
  MOST_LINES,
  MOST_POINTS,
  readHand,
} from "./hand";
export type { Hand, HandPoint, HandRead, HandRefusal } from "./hand";
export { handText, LONGEST_TEXT, readHandText } from "./text";
export { handOutline } from "./outline";
export type { HandPart, HandPlace } from "./outline";
