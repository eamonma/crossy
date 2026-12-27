import { describe, expect, it } from "vitest";
import { layStones } from "@crossy/protocol";
import { Ground, awayFrom, edgesOf, grainOf, lotOf } from "./ground";
import { TABLE_ROOM } from "./measures";

const laid = (...sizes: [number, number][]) =>
  layStones(
    "c1",
    [],
    sizes.map(([cols, rows]) => ({ cols, rows })),
  ).map((stone, i) => ({ ...stone, number: i + 1 }));

describe("where a slab lies", () => {
  it("a stone's top left square becomes a middle and a size, a daily one place wide", () => {
    expect(lotOf({ x: -7, y: 12, cols: 15, rows: 15 })).toEqual({
      x: 0,
      y: 19 / 15,
      w: 1,
      h: 1,
    });
    // An even one lies half a square off.
    expect(lotOf({ x: 0, y: 0, cols: 4, rows: 6 })).toEqual({
      x: 0.1,
      y: 2.5 / 15,
      w: 4 / 15,
      h: 6 / 15,
    });
  });

  it("no two overlap, there is a joint between them, and none is on the table's ground", () => {
    const lots = laid([15, 15], [5, 5], [21, 21], [15, 16], [9, 9]).map(lotOf);
    for (const [i, a] of lots.entries()) {
      expect(awayFrom(a, 0, 0)).toBeGreaterThan(TABLE_ROOM - 1 / 15);
      for (const b of lots.slice(i + 1))
        expect(
          Math.max(
            Math.abs(a.x - b.x) - (a.w + b.w) / 2,
            Math.abs(a.y - b.y) - (a.h + b.h) / 2,
          ),
        ).toBeGreaterThan(1 / 15 - 1e-9);
    }
  });
});

describe("the floor's edges", () => {
  it("are the table's own with nothing laid, and every puzzle's after", () => {
    expect(edgesOf([])).toEqual({
      x0: -TABLE_ROOM,
      x1: TABLE_ROOM,
      y0: -TABLE_ROOM,
      y1: TABLE_ROOM,
    });
    const stones = laid([15, 15], [15, 15], [5, 5]);
    const { x0, x1, y0, y1 } = edgesOf(stones);
    for (const { x, y, w, h } of stones.map(lotOf)) {
      expect(x - w / 2).toBeGreaterThanOrEqual(x0);
      expect(x + w / 2).toBeLessThanOrEqual(x1);
      expect(y - h / 2).toBeGreaterThanOrEqual(y0);
      expect(y + h / 2).toBeLessThanOrEqual(y1);
    }
  });
});

describe("how large a crew's puzzles are", () => {
  it("is what most of them are, and never less than a third of a daily", () => {
    expect(grainOf([])).toBe(1);
    expect(grainOf(laid([15, 15], [5, 5], [21, 21]))).toBe(1);
    expect(grainOf(laid([5, 5], [5, 5], [21, 21]))).toBeCloseTo(1 / 3);
    expect(grainOf(laid([3, 3]))).toBeCloseTo(1 / 3);
  });
});

describe("what is under a point", () => {
  it("is the slab there, up to its edges, and nothing in a joint or on the table", () => {
    const lots = laid([15, 15], [21, 21], [5, 5], [15, 16]).map(lotOf);
    const ground = new Ground(lots);
    for (const lot of lots) {
      const { x, y, w, h } = lot;
      expect(ground.at(x, y)).toBe(lot);
      expect(ground.at(x + w / 2 - 0.001, y - h / 2 + 0.001)).toBe(lot);
      expect(ground.at(x + w / 2 + 0.03, y)).toBeNull();
    }
    expect(ground.at(0, 0)).toBeNull();
    expect(ground.at(40, -40)).toBeNull();
  });
});
