// The finish bloom's contract: whose colour each square wears, the diagonal sweep, and the blur it lets go into.
// INV-6: it has only the letters it is given.
import { describe, expect, it } from "vitest";
import {
  bloomDelay,
  BLOOM_SPREAD_MS,
  blurOverscan,
  blurRadius,
  JITTER_MS,
  BLUR_RADIUS_RATIO,
  bloomCells,
  overscanTintRect,
  SETTLED_WASH_ALPHA,
  settleDelay,
  SETTLE_SPREAD_MS,
  WASH_ALPHA,
} from "./bloomDrawing";

const AMBER = "#ffb224";

describe("bloomCells", () => {
  // A 3x1 strip: one owned cell, one owned-but-unknown-id cell, one block.
  const base = {
    cols: 3,
    rows: 1,
    blocks: new Set<number>([2]),
    letters: new Map<number, string>([
      [0, "A"],
      [1, "B"],
    ]),
    colors: new Map([["u-1", AMBER]]),
  };

  it("paints a cell its owner's color", () => {
    const cells = bloomCells({ ...base, owners: new Map([[0, "u-1"]]) });
    const painted = cells.find((c) => c.index === 0);
    expect(painted?.color).toBe(AMBER);
  });

  it("leaves a cell uncolored when its owner id is nobody it has a color for", () => {
    const cells = bloomCells({ ...base, owners: new Map([[1, "u-ghost"]]) });
    const cell = cells.find((c) => c.index === 1);
    expect(cell?.color).toBeNull();
  });

  it("skips block cells entirely: they are never owned and never painted", () => {
    const cells = bloomCells({ ...base, owners: new Map([[2, "u-1"]]) });
    expect(cells.some((c) => c.index === 2)).toBe(false);
  });

  it("carries only letters given as board state, never inventing one (INV-6 corollary)", () => {
    const cells = bloomCells({ ...base, owners: new Map() });
    expect(cells.find((c) => c.index === 0)?.letter).toBe("A");
    expect(cells.find((c) => c.index === 1)?.letter).toBe("B");
    // Nothing supplies cell 2 (a block) and no cell without a fill gains a letter.
    expect(
      cells.every((c) => c.letter === null || base.letters.has(c.index)),
    ).toBe(true);
  });

  it("is pure: same input yields the same cells", () => {
    const input = { ...base, owners: new Map([[0, "u-1"]]) };
    expect(bloomCells(input)).toEqual(bloomCells(input));
  });
});

describe("the diagonal sweep timing (plate-study.html arc)", () => {
  it("blooms from the top-left corner outward: cell 0 starts before the far corner", () => {
    const near = bloomDelay(0, 0, 15, 15, 0);
    const far = bloomDelay(14, 14, 15, 15, 0);
    expect(near).toBe(0);
    // The far corner sits at (14+14)/(15+15) = 0.933 of the span, so near the full spread.
    expect(far).toBeCloseTo((28 / 30) * BLOOM_SPREAD_MS, 5);
    expect(far).toBeGreaterThan(near);
  });

  it("orders cells by their anti-diagonal (col+row), so equal diagonals share a base delay", () => {
    // (3,1) and (1,3) sit on the same anti-diagonal; with no jitter their delays match.
    expect(bloomDelay(3, 1, 15, 15, 0)).toBeCloseTo(
      bloomDelay(1, 3, 15, 15, 0),
      5,
    );
  });

  it("adds the caller's jitter on top of the diagonal delay, capped at JITTER_MS", () => {
    const plain = bloomDelay(2, 2, 15, 15, 0);
    expect(bloomDelay(2, 2, 15, 15, 1)).toBeCloseTo(plain + JITTER_MS, 5);
    expect(bloomDelay(2, 2, 15, 15, 0.5)).toBeCloseTo(plain + JITTER_MS / 2, 5);
  });

  it("settles in the same diagonal order but a quicker, quieter spread", () => {
    const near = settleDelay(0, 0, 15, 15);
    const far = settleDelay(14, 14, 15, 15);
    expect(near).toBe(0);
    expect(far).toBeCloseTo((28 / 30) * SETTLE_SPREAD_MS, 5);
    expect(far).toBeLessThan(bloomDelay(14, 14, 15, 15, 0)); // the settle is faster than the bloom
  });
});

describe("the blur it lets go into (wash-blur-study tokens, owner-ratified 2026-07-17)", () => {
  it("keeps the exact ratified blur ratio: stdDeviation 20 at the 36-unit cell module", () => {
    expect(BLUR_RADIUS_RATIO).toBe(20 / 36);
    expect(blurRadius(36)).toBeCloseTo(20, 10);
  });

  it("scales the radius with the cell module, so every platform derives the same look", () => {
    expect(blurRadius(72)).toBeCloseTo(40, 10);
    expect(blurRadius(18)).toBeCloseTo(10, 10);
  });

  it("is heavier than the finished board's own tint: 0.5 to 0.3, as on iOS and Android", () => {
    expect(SETTLED_WASH_ALPHA).toBe(0.5);
    expect(WASH_ALPHA).toBe(0.3);
  });

  it("overscans board-edge tints by at least 1.5x the blur radius, so the clipped blur stays saturated at the frame", () => {
    expect(blurOverscan(36)).toBeGreaterThanOrEqual(1.5 * blurRadius(36));
    expect(blurOverscan(36)).toBeCloseTo(30, 10);
  });

  it("keeps an interior cell's tint rect the plain cell square (overscan touches edges only)", () => {
    const r = overscanTintRect(3, 4, 15, 15, 36, 30);
    expect(r).toEqual({ x: 108, y: 144, width: 36, height: 36 });
  });

  it("extends a board-edge cell outward past the frame on its outer sides only", () => {
    // Left edge: extends left, normal elsewhere.
    expect(overscanTintRect(0, 4, 15, 15, 36, 30)).toEqual({
      x: -30,
      y: 144,
      width: 66,
      height: 36,
    });
    // Bottom-right corner: extends right and down.
    expect(overscanTintRect(14, 14, 15, 15, 36, 30)).toEqual({
      x: 504,
      y: 504,
      width: 66,
      height: 66,
    });
    // Top-left corner: extends left and up.
    expect(overscanTintRect(0, 0, 15, 15, 36, 30)).toEqual({
      x: -30,
      y: -30,
      width: 66,
      height: 66,
    });
  });

  it("is pure: the same cell yields the same rect", () => {
    expect(overscanTintRect(0, 0, 15, 15, 36, 30)).toEqual(
      overscanTintRect(0, 0, 15, 15, 36, 30),
    );
  });
});
