import { describe, expect, it } from "vitest";
import { PHONE_TABS, phoneRoom, stripScroll } from "./phoneRoom";

const room = { width: 390, height: 647 };
const daily = { cols: 15, rows: 15 };

describe("a phone's room", () => {
  it("shows the whole grid over the tabs, and never gives it more than its share", () => {
    const { grid, below, strip } = phoneRoom({ ...room, shape: daily });
    expect(strip).toBeNull();
    expect(grid).toBe(Math.min(390, 0.58 * 647));
    expect(below).toBe(grid + PHONE_TABS);
    expect(phoneRoom({ ...room, height: 900, shape: daily }).grid).toBe(390);
  });

  it("shows a strip of the grid while clues are written, at a size to read", () => {
    const { grid, below, strip } = phoneRoom({
      ...room,
      shape: daily,
      tab: "clues",
    });
    expect(strip).toBe(26);
    expect(grid).toBe(130);
    expect(below).toBe(130 + PHONE_TABS);
    // Sunday's squares are what the width gives them; there are more rows of them.
    const sunday = phoneRoom({
      ...room,
      shape: { cols: 21, rows: 21 },
      tab: "clues",
    });
    expect(sunday.strip).toBeCloseTo(390 / 21);
    expect(sunday.grid).toBe(130);
  });

  it("shows all of a grid that is shorter than the strip", () => {
    const mini = { cols: 5, rows: 4 };
    expect(phoneRoom({ ...room, shape: mini, tab: "clues" }).grid).toBe(104);
  });

  it("leaves the field the most over the system keyboard: a thinner strip, and no tabs", () => {
    const typing = { width: 390, height: 369, shape: daily, typing: true };
    for (const tab of ["clues", "themeEntries"] as const)
      expect(phoneRoom({ ...typing, tab })).toEqual({
        strip: 26,
        grid: 78,
        below: 78,
      });
    // Less height than any phone held upright has: the grid gives way before the field does.
    expect(phoneRoom({ ...typing, height: 200 }).grid).toBe(44);
  });
});

describe("where the strip stands", () => {
  const strip = { cell: 26, rows: 15, height: 130 };
  it("has the entry in the middle, and stops at the grid's edges", () => {
    expect(stripScroll({ ...strip, first: 7, last: 7, at: 7 })).toBe(130);
    expect(stripScroll({ ...strip, first: 0, last: 0, at: 0 })).toBe(0);
    expect(stripScroll({ ...strip, first: 14, last: 14, at: 14 })).toBe(260);
    expect(stripScroll({ ...strip, first: 5, last: 8, at: 5 })).toBe(117);
  });
  it("has the cursor in the middle when the entry is longer than the strip", () => {
    expect(stripScroll({ ...strip, first: 0, last: 14, at: 7 })).toBe(130);
    // But never shows less of the entry than it could.
    expect(stripScroll({ ...strip, first: 4, last: 12, at: 4 })).toBe(104);
    expect(stripScroll({ ...strip, first: 4, last: 12, at: 12 })).toBe(208);
  });
});
