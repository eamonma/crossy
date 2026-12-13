// The column's one frame (ENDGAME-WEB-ROOM-PROTO.md, round 2): Paper and Story are the same column
// in the same frame. Everything here is read by both states, and nothing here takes the state, so
// opening a word can change content and never structure.
import { describe, expect, it } from "vitest";
import { columnGeometry } from "./columnGeometry";

const DESK = { width: 600, height: 780 };
const PHONE = { width: 390, height: 360 };

describe("columnGeometry", () => {
  it("is one frame for both states: it takes a size, never the open word", () => {
    expect(columnGeometry.length).toBe(2);
    expect(columnGeometry(DESK, false)).toEqual(columnGeometry(DESK, false));
  });

  it("hangs the tick out of the column's edge, clear of the times", () => {
    for (const [size, phone] of [
      [DESK, false],
      [PHONE, true],
    ] as const) {
      const g = columnGeometry(size, phone);
      expect(g.tick.x).toBe(0);
      expect(g.tick.x + g.tick.width).toBeLessThan(g.time.left);
    }
  });

  it("sets the times right-aligned before the margin, the content past it", () => {
    const g = columnGeometry(DESK, false);
    expect(g.time.right).toBeLessThan(g.margin);
    expect(g.margin).toBeLessThan(g.content);
    // The room's longest time, 1:02:00, is seven mono figures at the log's 12px size.
    expect(g.time.right - g.time.left).toBeGreaterThanOrEqual(7 * 7.3);
  });

  it("keeps the margin, the times and the tick where they are at any height", () => {
    const a = columnGeometry({ width: 600, height: 500 }, false);
    const b = columnGeometry({ width: 600, height: 1200 }, false);
    expect([a.tick, a.time, a.margin, a.content, a.header]).toEqual([
      b.tick,
      b.time,
      b.margin,
      b.content,
      b.header,
    ]);
  });

  it("puts the line below the head slot and leaves two rows under it above the foot", () => {
    for (const [size, phone] of [
      [DESK, false],
      [PHONE, true],
      [{ width: 600, height: 520 }, false],
    ] as const) {
      const g = columnGeometry(size, phone);
      expect(g.line).toBeGreaterThanOrEqual(g.header.height + g.slot);
      expect(g.line + 2 * g.pitch).toBeLessThanOrEqual(size.height - g.foot);
    }
  });

  it("sets the header's baseline inside the header", () => {
    const g = columnGeometry(DESK, false);
    expect(g.header.baseline).toBeGreaterThan(0);
    expect(g.header.baseline).toBeLessThan(g.header.height);
  });

  it("lands every length on a whole pixel, so the two states can match to the pixel", () => {
    const g = columnGeometry({ width: 611.5, height: 777.3 }, false);
    for (const v of [
      g.line,
      g.margin,
      g.content,
      g.time.left,
      g.time.right,
      g.header.height,
      g.header.baseline,
    ])
      expect(Number.isInteger(v)).toBe(true);
  });
});
