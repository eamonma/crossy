import { describe, expect, it } from "vitest";
import { laid, tile } from "./floor.test-util";
import { NONE, beside, pageAfter, withPage } from "./pages";

describe("pages of laid puzzles", () => {
  const all = laid(7);
  const page = (from: number, to: number, nextBefore: number | null) => ({
    ...all,
    tiles: all.tiles.slice(from, to),
    nextBefore,
  });

  it("every stone is known from the first page, and the colours follow, the last laid first", () => {
    const first = page(0, 3, 5);
    const one = withPage(NONE, first)!;
    expect([one.stones.length, one.tiles.length]).toEqual([7, 3]);
    expect(pageAfter(one, first)).toBe(5);
    const second = page(3, 7, null);
    const two = withPage(one, second)!;
    expect(two.tiles.map((t) => t.number)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(pageAfter(two, second)).toBeNull();
  });

  it("reading the first page again asks for no other when nothing is missing", () => {
    const have = withPage(NONE, all)!;
    const again = page(0, 3, 5);
    expect(pageAfter(withPage(have, again)!, again)).toBeNull();
  });
});

it("a server that does not say where they lie has nothing to draw", () => {
  expect(withPage(NONE, { ...laid(3), stones: null })).toBeNull();
});

describe("the arrow keys", () => {
  // The table is in the middle, and these round it.
  const at = (number: number, x: number, y: number, side = 15) => ({
    number,
    x: x - (side - 1) / 2,
    y: y - (side - 1) / 2,
    cols: side,
    rows: side,
  });
  const stones = [at(1, 0, 20), at(2, 16, 20), at(3, 20, 0), at(4, -20, 0, 5)];
  const tiles = stones.map(({ number }) =>
    tile({ gameId: `g${number}`, number }),
  );
  const go = (from: number, way: readonly [number, number]) =>
    beside({ stones, tiles }, tiles[from - 1]!, way)?.number ?? null;
  it("go to the nearest that way, over a gap and round the table", () => {
    expect(go(1, [1, 0])).toBe(2);
    expect(go(2, [0, -1])).toBe(3);
    expect(go(3, [-1, 0])).toBe(4);
    expect(go(2, [1, 0])).toBeNull();
  });
  it("reach every puzzle of a crew from its newest", () => {
    const all = laid(60);
    const have = withPage(NONE, all)!;
    const reached = new Set([have.tiles[0]!]);
    for (const from of reached)
      for (const way of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const to = beside(have, from, way);
        if (to !== null) reached.add(to);
      }
    expect(reached.size).toBe(60);
  });
});
