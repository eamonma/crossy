import { describe, expect, it } from "vitest";
import type { CrewTiles } from "@crossy/protocol";
import { laid, laidOf, tile, withOld } from "./floor.test-util";
import { NONE, beside, pageAfter, renumbered, withPage } from "./pages";

describe("pages of laid puzzles", () => {
  const all = laid(7);
  const page = (from: number, to: number, nextBefore: number | null) => ({
    ...all,
    tiles: all.tiles.slice(from, to),
    nextBefore,
  });

  it("every stone is known from the first page, and the colours follow, the last solved first", () => {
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

describe("a puzzle taken out of the crew", () => {
  const all = laid(7);
  /** What the server says once this one is gone: those solved after it close up, and are counted one lower. */
  const without = (gone: number) =>
    laidOf(all.stones!.map((s) => s.gameId!).toSpliced(gone - 1, 1));

  it("is gone from what is held, and every other one lies under its own colours", () => {
    const have = withPage(NONE, all)!;
    const after = without(3);
    const now = withPage(have, after)!;
    expect(now.tiles.map((t) => t.number)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(now.tiles).toEqual(after.tiles);
  });

  it("asks again for a puzzle of a later page whose number has changed", () => {
    const have = withPage(NONE, all)!;
    const after = without(3);
    // The first page alone: 6 and 5 as they are counted now. 4 and 3 were 5 and 4, and are not known by those.
    const first = { ...after, tiles: after.tiles.slice(0, 2), nextBefore: 5 };
    const now = withPage(have, first)!;
    expect(now.tiles.map((t) => t.number)).toEqual([6, 5, 2, 1]);
    expect(pageAfter(now, first)).toBe(5);
  });

  it("is told from one solved since", () => {
    const have = withPage(NONE, laid(6))!;
    expect(renumbered(NONE, all)).toBe(false);
    expect(renumbered(have, all)).toBe(false);
    expect(renumbered(withPage(NONE, all)!, all)).toBe(false);
    for (const gone of [1, 3, 7])
      expect(renumbered(withPage(NONE, all)!, without(gone))).toBe(true);
  });
});

describe("a puzzle from before that is added to the crew", () => {
  it("has each one solved after it counted one higher, and every one keeps its own colours", () => {
    const have = withPage(NONE, laid(6))!;
    const after = withOld(6, 3);
    expect(renumbered(have, after)).toBe(true);
    const now = withPage(have, after)!;
    expect(now.tiles).toEqual(after.tiles);
    expect(now.tiles.map((t) => t.gameId)).toEqual([
      "g6",
      "g5",
      "g4",
      "g3",
      "old",
      "g2",
      "g1",
    ]);
    // The first page alone: what is held of those counted again is asked for again.
    const first = { ...after, tiles: after.tiles.slice(0, 2), nextBefore: 6 };
    const partly = withPage(have, first)!;
    expect(partly.tiles.map((t) => t.number)).toEqual([7, 6, 2, 1]);
    expect(pageAfter(partly, first)).toBe(6);
  });
});

describe("a server that does not say which puzzle each stone is", () => {
  const quiet = (page: CrewTiles): CrewTiles => ({
    ...page,
    stones: page.stones!.map((stone) => ({ ...stone, gameId: null })),
  });

  it("is believed by where each lies, as before", () => {
    const have = withPage(NONE, quiet(laid(7)))!;
    const more = quiet({ ...laid(8), tiles: laid(8).tiles.slice(0, 1) });
    expect(renumbered(have, more)).toBe(false);
    expect(withPage(have, more)!.tiles).toHaveLength(8);
    // One of another place under its number is another puzzle.
    const [one, two, ...rest] = have.stones;
    const moved = [{ ...two!, number: 1 }, { ...one!, number: 2 }, ...rest];
    const page = { ...laid(7), tiles: [], stones: moved };
    expect(renumbered(have, page)).toBe(true);
    expect(withPage(have, page)!.tiles.map((t) => t.number)).toEqual([
      7, 6, 5, 4, 3,
    ]);
  });

  it("and one that begins to say so has nothing drawn anew", () => {
    const have = withPage(NONE, quiet(laid(7)))!;
    const says = { ...laid(7), tiles: [] };
    expect(renumbered(have, says)).toBe(false);
    expect(withPage(have, says)!.tiles).toHaveLength(7);
    // What was read then is still told from another puzzle by its own game.
    const other = { ...withOld(6, 3), tiles: [] };
    expect(withPage(have, other)!.tiles.map((t) => t.gameId)).toEqual([
      "g2",
      "g1",
    ]);
  });
});

it("a server that does not say where they lie has nothing to draw", () => {
  expect(withPage(NONE, { ...laid(3), stones: null })).toBeNull();
});

describe("the arrow keys", () => {
  // The table is in the middle, and these round it.
  const at = (number: number, x: number, y: number, side = 15) => ({
    number,
    gameId: `g${number}`,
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
