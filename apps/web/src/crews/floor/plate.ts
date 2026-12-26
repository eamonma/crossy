// Where the card with the words stands: always the same place under the floor, over the table while that is up,
// and under what is in the hand. On the screen, and never off it. Pure.
import { clamp } from "./math";

export interface PlateRoom {
  readonly w: number;
  readonly h: number;
  /** What the page keeps along the top. */
  readonly top: number;
}
/** Something it stands by: across, its middle; down, from where to where. */
export interface By {
  readonly x: number;
  readonly top: number;
  readonly foot: number;
}

const APART = 12;
const EDGE = 10;

/** Its top left corner. `under` when it would rather be under the thing than over it. */
export function plateAt(
  room: PlateRoom,
  size: { readonly w: number; readonly h: number },
  by: By,
  under: boolean,
): { readonly x: number; readonly y: number } {
  const x = clamp(
    by.x - size.w / 2,
    EDGE,
    Math.max(EDGE, room.w - size.w - EDGE),
  );
  const over = by.top - APART - size.h;
  const below = by.foot + APART;
  const lowest = room.h - size.h - EDGE;
  const first = under ? below : over;
  const fits = (y: number): boolean => y >= room.top && y <= lowest;
  const y = fits(first) ? first : under ? over : below;
  return { x, y: clamp(fits(y) ? y : below, EDGE, Math.max(EDGE, lowest)) };
}
