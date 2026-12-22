import { describe, expect, it } from "vitest";
import { boxOf, placeBar } from "./placeBar";
import type { Box } from "./placeBar";

const meets = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const room = { w: 1000, h: 700 };
const row = { w: 500, h: 60 };
const column = { w: 180, h: 260 };
/** A 10 by 10 grid of 60s, 50 from the top. */
const grid = { x: 200, y: 50, w: 600, h: 600 };
const shape = { cols: 10, rows: 10 };
const squares = (left: number, top: number, w: number, h: number) =>
  Array.from(
    { length: w * h },
    (_, i) => (top + Math.floor(i / w)) * 10 + left + (i % w),
  );
const place = (
  area: number[],
  over: Partial<Parameters<typeof placeBar>[0]> = {},
) =>
  placeBar({
    room,
    grid,
    shape,
    area,
    errors: [],
    letters: [],
    panels: [],
    sizes: [row, column],
    ...over,
  });

describe("where the bar beside an area stands", () => {
  it("is never over the area, wherever the area is", () => {
    for (let left = 0; left < 10; left += 3)
      for (let top = 0; top < 10; top += 3)
        for (const side of [1, 2, 4]) {
          const area = squares(
            left,
            top,
            Math.min(side, 10 - left),
            Math.min(side, 10 - top),
          );
          const at = place(area);
          expect(at).not.toBeNull();
          expect(meets(at!, boxOf(grid, shape, area))).toBe(false);
          expect(at!.x).toBeGreaterThanOrEqual(0);
          expect(at!.y + at!.h).toBeLessThanOrEqual(room.h);
        }
  });

  it("covers no error while there is anywhere else", () => {
    const area = squares(3, 4, 3, 2);
    // Errors under and over the area, where it would stand.
    const errors = [...squares(0, 6, 10, 1), ...squares(0, 3, 10, 1)];
    const at = place(area, { errors })!;
    for (const error of errors)
      expect(meets(at, boxOf(grid, shape, [error]))).toBe(false);
  });

  it("covers empty squares before letters", () => {
    const letters = squares(0, 0, 10, 4);
    const at = place(squares(3, 4, 3, 2), { letters })!;
    for (const letter of letters)
      expect(meets(at, boxOf(grid, shape, [letter]))).toBe(false);
  });

  it("never covers a panel beside the grid, wherever the area is", () => {
    // As in the steps: a list, the grid with a little air, the selected entry.
    const panels = [
      { x: 0, y: 0, w: 176, h: 700 },
      { x: 824, y: 0, w: 176, h: 700 },
    ];
    for (let left = 0; left < 10; left += 1)
      for (let top = 0; top < 10; top += 1)
        for (const errors of [[], squares(0, 0, 10, 10)]) {
          const at = place(squares(left, top, 1, 1), { panels, errors })!;
          for (const panel of panels) expect(meets(at, panel)).toBe(false);
        }
    // With no other place its commands go to the toolbar.
    expect(place(squares(0, 0, 10, 10), { panels })).toBeNull();
  });

  it("prefers bare room beside the grid to squares", () => {
    const wide = { ...room, w: 1400 };
    const at = place(squares(8, 4, 2, 2), { room: wide })!;
    expect(meets(at, grid)).toBe(false);
  });

  it("stands beside a whole grid, and has no place when there is no room", () => {
    const all = squares(0, 0, 10, 10);
    const at = place(all)!;
    expect(at.w).toBe(column.w);
    expect(meets(at, grid)).toBe(false);
    expect(
      place(all, {
        room: { w: 600, h: 600 },
        grid: { x: 0, y: 0, w: 600, h: 600 },
      }),
    ).toBeNull();
  });
});
