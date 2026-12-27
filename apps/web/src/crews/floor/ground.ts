// Where each slab lies and how large it is, from the squares the server gives (PROTOCOL.md section 12d,
// "Puzzles laid out") to places on the floor, and which slab is under a point. Pure.
import type { CrewStone, Stone } from "@crossy/protocol";
import type { Box } from "./camera";
import { clamp } from "./math";
import { SQUARES, TABLE_ROOM } from "./measures";

/** A slab's middle and its size, in places. `x` goes right and `y` toward the reader. */
export interface Lot {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A stone's place is its top left square, and the middle of the table's own square is nought. */
export const lotOf = ({ x, y, cols, rows }: Stone): Lot => ({
  x: (x + (cols - 1) / 2) / SQUARES,
  y: (y + (rows - 1) / 2) / SQUARES,
  w: cols / SQUARES,
  h: rows / SQUARES,
});

/**
 * The floor's edges when only its first puzzles are shown, for the view to follow while the table is turned
 * back: `edges(0)` is the table's own ground.
 */
export function edgesOver(
  stones: readonly CrewStone[],
): (shown: number) => Box {
  const boxes: Box[] = [
    { x0: -TABLE_ROOM, x1: TABLE_ROOM, y0: -TABLE_ROOM, y1: TABLE_ROOM },
  ];
  for (const stone of [...stones].sort((a, b) => a.number - b.number)) {
    const { x, y, w, h } = lotOf(stone);
    const last = boxes.at(-1)!;
    boxes.push({
      x0: Math.min(last.x0, x - w / 2),
      x1: Math.max(last.x1, x + w / 2),
      y0: Math.min(last.y0, y - h / 2),
      y1: Math.max(last.y1, y + h / 2),
    });
  }
  return (shown) => {
    const at = clamp(shown, 0, boxes.length - 1);
    const [a, b] = [boxes[Math.floor(at)]!, boxes[Math.ceil(at)]!];
    const t = at - Math.floor(at);
    return {
      x0: a.x0 + (b.x0 - a.x0) * t,
      x1: a.x1 + (b.x1 - a.x1) * t,
      y0: a.y0 + (b.y0 - a.y0) * t,
      y1: a.y1 + (b.y1 - a.y1) * t,
    };
  };
}

/**
 * How large this crew's puzzles mostly are, 1 for dailies. What stands among them is made to it, so a floor
 * of minis is not all table.
 */
export function grainOf(stones: readonly Stone[]): number {
  if (stones.length === 0) return 1;
  const sides = stones
    .map(({ cols, rows }) => Math.max(cols, rows))
    .sort((a, b) => a - b);
  return clamp(sides[Math.floor(sides.length / 2)]! / SQUARES, 1 / 3, 1);
}

/** What lies where, so that finding the one under a point is not looking at all of them. */
export class Ground<T extends Lot> {
  private readonly near = new Map<number, T[]>();

  constructor(lots: readonly T[]) {
    for (const lot of lots) {
      const { x, y, w, h } = lot;
      for (let i = cell(x - w / 2); i <= cell(x + w / 2); i += 1)
        for (let j = cell(y - h / 2); j <= cell(y + h / 2); j += 1) {
          const list = this.near.get(key(i, j));
          if (list === undefined) this.near.set(key(i, j), [lot]);
          else list.push(lot);
        }
    }
  }
  at(x: number, y: number): T | null {
    return (
      this.near
        .get(key(cell(x), cell(y)))
        ?.find(
          (lot) =>
            Math.abs(x - lot.x) <= lot.w / 2 &&
            Math.abs(y - lot.y) <= lot.h / 2,
        ) ?? null
    );
  }
}
const cell = Math.floor;
const key = (i: number, j: number): number => (i + 2048) * 4096 + j + 2048;

/** From a point to the nearest edge of a lot; nothing when it is on it. */
export const awayFrom = ({ x, y, w, h }: Lot, px: number, py: number): number =>
  Math.hypot(
    Math.max(0, Math.abs(px - x) - w / 2),
    Math.max(0, Math.abs(py - y) - h / 2),
  );
