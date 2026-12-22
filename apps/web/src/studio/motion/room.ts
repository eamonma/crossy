// Room for the bar under the grid. The bar never covers a square and the grid is never laid out
// again for it: the grid moves up into the space around it and, where there is not enough, is drawn
// a little smaller. Pure.
export interface Fit {
  /** How far it moves, in pixels, and how large it is drawn, about its top edge. */
  readonly move: number;
  readonly scale: number;
}
export const NO_FIT: Fit = { move: 0, scale: 1 };

/** `top` and `height`: where the grid is drawn in a box `room` tall. `bar`: the space the bar takes
 * at the bottom, or 0 with no bar. */
export function fitAbove(
  room: number,
  { top, height }: { top: number; height: number },
  bar: number,
): Fit {
  if (bar === 0 || height <= 0) return NO_FIT;
  const over = top + height - (room - bar);
  if (over <= 0) return NO_FIT;
  const up = Math.min(over, Math.max(0, top));
  const left = Math.max(1, room - bar - (top - up));
  return { move: up === 0 ? 0 : -up, scale: Math.min(1, left / height) };
}
