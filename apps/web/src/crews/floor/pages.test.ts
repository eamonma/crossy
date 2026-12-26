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

  it("every place is known from the first page, and the colours follow, the last laid first", () => {
    const first = page(0, 3, 5);
    const one = withPage(NONE, first);
    expect([one.places.length, one.tiles.length]).toEqual([7, 3]);
    expect(pageAfter(one, first)).toBe(5);
    const second = page(3, 7, null);
    const two = withPage(one, second);
    expect(two.tiles.map((t) => t.number)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(pageAfter(two, second)).toBeNull();
  });

  it("reading the first page again asks for no other when nothing is missing", () => {
    const have = withPage(NONE, all);
    const again = page(0, 3, 5);
    expect(pageAfter(withPage(have, again), again)).toBeNull();
  });
});

describe("the arrow keys", () => {
  const at = (x: number, y: number) =>
    tile({ gameId: `${x},${y}`, at: { x, y } });
  const tiles = [at(0, 1), at(1, 1), at(1, 0), at(-1, 0), at(3, 1)];
  it("go to the nearest that way, over a gap and round the table", () => {
    expect(beside(tiles, tiles[0]!, [1, 0])).toBe(tiles[1]);
    expect(beside(tiles, tiles[1]!, [1, 0])).toBe(tiles[4]);
    expect(beside(tiles, tiles[2]!, [-1, 0])).toBe(tiles[3]);
    expect(beside(tiles, tiles[4]!, [1, 0])).toBeNull();
  });
});
