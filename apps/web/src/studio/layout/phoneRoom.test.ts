import { describe, expect, it } from "vitest";
import { PHONE_TABS, phoneRoom } from "./phoneRoom";

const room = { width: 390, height: 647 };
const daily = { cols: 15, rows: 15 };

describe("a phone held upright", () => {
  it("shows the whole grid over the tabs, and never gives it more than its share", () => {
    const { grid, tabs, front, strip } = phoneRoom({ ...room, shape: daily });
    expect(strip).toBeNull();
    const h = 0.58 * 647;
    expect(grid).toEqual({ x: 0, y: 0, w: 390, h });
    expect(tabs).toEqual({ x: 0, y: h, w: 390, h: PHONE_TABS });
    expect(front.y).toBe(h + PHONE_TABS);
    expect(front.y + front.h).toBeCloseTo(647);
    const tall = phoneRoom({ ...room, height: 900, shape: daily });
    expect(tall.grid.h).toBe(390);
  });

  it("shows a strip of the grid while clues are written, at a size to read", () => {
    const clues = phoneRoom({ ...room, shape: daily, tab: "clues" });
    expect(clues.strip).toBe(26);
    expect(clues.grid.h).toBe(130);
    expect(clues.front.y).toBe(130 + PHONE_TABS);
    // Sunday's squares are what the width gives them; there are more rows of them.
    const shape = { cols: 21, rows: 21 };
    const sunday = phoneRoom({ ...room, shape, tab: "clues" });
    expect(sunday.strip).toBeCloseTo(390 / 21);
    expect(sunday.grid.h).toBe(130);
  });

  it("shows all of a grid that is shorter than the strip", () => {
    const mini = { cols: 5, rows: 4 };
    const { grid } = phoneRoom({ ...room, shape: mini, tab: "clues" });
    expect(grid.h).toBe(104);
  });

  it("leaves the field the most over the system keyboard: a thinner strip, and no tabs", () => {
    const typing = { width: 390, height: 369, shape: daily, typing: true };
    for (const tab of ["clues", "themeEntries"] as const) {
      const { grid, tabs, front, strip } = phoneRoom({ ...typing, tab });
      expect(strip).toBe(26);
      expect(grid.h).toBe(78);
      expect(tabs).toBeNull();
      expect(front).toEqual({ x: 0, y: 78, w: 390, h: 369 - 78 });
    }
    // Less height than any phone held upright has: the grid gives way before the field does.
    expect(phoneRoom({ ...typing, height: 200 }).grid.h).toBe(44);
  });
});

describe("a phone on its side", () => {
  const side = { width: 750, height: 228, shape: daily };
  it("has the whole grid at the left and the tabs beside it, whatever is in front", () => {
    for (const tab of ["keyboard", "clues"] as const) {
      const { grid, tabs, front, strip } = phoneRoom({ ...side, tab });
      expect(strip).toBeNull();
      expect(grid).toEqual({ x: 0, y: 0, w: 228, h: 228 });
      expect(tabs).toEqual({ x: 228, y: 0, w: 522, h: PHONE_TABS });
      expect(front).toEqual({ x: 228, y: 48, w: 522, h: 180 });
    }
  });
  it("leaves a grid that is wider than tall less than half the width", () => {
    const shape = { cols: 50, rows: 10 };
    expect(phoneRoom({ ...side, shape }).grid.w).toBe(360);
  });
  it("gives a field everything over the system keyboard", () => {
    const { grid, tabs, front } = phoneRoom({
      ...side,
      height: 110,
      typing: true,
    });
    expect(grid.w).toBe(0);
    expect(tabs).toBeNull();
    expect(front).toEqual({ x: 0, y: 0, w: 750, h: 110 });
  });
});
