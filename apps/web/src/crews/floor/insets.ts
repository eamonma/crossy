// What the page keeps along each edge of the picture, in pixels, so that nothing of the floor is under it: on
// the whole screen the way back at the top, and the card and the bell at the foot; in the page the button. Pure.
import type { Frame } from "./camera";

export function insetsFor(width: number, full: boolean): Frame["inset"] {
  if (!full) return { l: 14, r: 14, t: 14, b: 62 };
  return width < 620
    ? { l: 12, r: 12, t: 92, b: 128 }
    : { l: 48, r: 48, t: 76, b: 116 };
}
