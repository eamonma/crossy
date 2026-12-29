import { describe, expect, it } from "vitest";
import {
  MOST,
  WHEEL,
  coloursAround,
  edgeOf,
  edgesFor,
  namedAtSides,
  nearest,
  outlinesFor,
  placesFor,
  spotAt,
  standing,
  startingAt,
  stepBack,
} from "./places";
import type { Back } from "./places";

const ids = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => `p${i}`);
const DESK = { x: 300, y: 60, w: 756, h: 756 };
/** A phone's stage between the clue and the keys: 390 by 844 with a browser's bars. */
const PHONE = { x: 0, y: 80, w: 390, h: 372 };

/** Every person's box on the page, their name's width at the sides left out. */
function boxes(back: Back, people: number) {
  return [...placesFor(ids(people)).values()].map((walk) => {
    const { x, y } = spotAt(walk, back.w, back.h, back.place * 0.68);
    return { x: back.cx + x, y: back.cy + y, r: back.place / 2 };
  });
}

describe("where everyone stands", () => {
  it("puts everybody somewhere, and the reader in the middle of the near edge up to seven", () => {
    for (let n = 1; n <= MOST; n++) {
      expect(
        edgesFor(n).reduce((a, b) => a + b, 0),
        String(n),
      ).toBe(n);
      const at = placesFor(ids(n));
      expect(at.size).toBe(n);
      expect(new Set(at.values()).size).toBe(n);
      if (n <= 7) expect(spotAt(at.get("p0")!, 100, 100, 10).x).toBeCloseTo(0);
      expect(edgeOf(at.get("p0")!)).toBe(0);
    }
  });

  it("stands two across from each other, and turns each to face the board", () => {
    const at = placesFor(["you", "them"]);
    const you = spotAt(at.get("you")!, 200, 200, 30);
    const them = spotAt(at.get("them")!, 200, 200, 30);
    expect(you.x).toBeCloseTo(0);
    expect([you.y, you.turn % 360]).toEqual([130, 180]);
    expect(them.x).toBeCloseTo(0);
    expect(them.y).toBeCloseTo(-130);
    expect(them.turn % 360).toBe(0);
  });

  it.each([
    ["a desk", DESK, DESK],
    [
      "a mini on a desk",
      { x: 0, y: 0, w: 480, h: 480 },
      { x: 0, y: 0, w: 480, h: 480 },
    ],
    ["a phone", { x: 6, y: 86, w: 366, h: 366 }, PHONE],
    ["a tall board", { x: 0, y: 0, w: 560, h: 756 }, DESK],
  ])(
    "on %s nobody leaves the room there is, and nobody touches",
    (_, board, room) => {
      for (const people of [2, 4, 7, 12]) {
        const back = stepBack(board, room, people)!;
        expect(back, String(people)).not.toBeNull();
        expect(back.w).toBeLessThan(board.w);
        const all = boxes(back, people);
        for (const [i, one] of all.entries()) {
          expect(one.x - one.r).toBeGreaterThanOrEqual(room.x - 1);
          expect(one.x + one.r).toBeLessThanOrEqual(room.x + room.w + 1);
          expect(one.y - one.r).toBeGreaterThanOrEqual(room.y - 1);
          expect(one.y + one.r).toBeLessThanOrEqual(room.y + room.h + 1);
          for (const other of all.slice(i + 1))
            expect(
              Math.hypot(one.x - other.x, one.y - other.y),
            ).toBeGreaterThan(back.place * 0.98);
        }
      }
    },
  );

  it("does not step back where there is too little room, or too many people", () => {
    expect(
      stepBack(
        { x: 0, y: 0, w: 300, h: 300 },
        { x: 0, y: 0, w: 600, h: 170 },
        4,
      ),
    ).toBeNull();
    expect(stepBack(DESK, DESK, MOST + 1)).toBeNull();
    expect(stepBack({ x: 0, y: 0, w: 0, h: 0 }, DESK, 2)).toBeNull();
  });

  it("gives an outline a place only where it costs the people nothing", () => {
    // A crew of twelve with three here, on a phone and on the smallest board there is.
    expect(outlinesFor({ x: 6, y: 86, w: 366, h: 366 }, PHONE, 3, 9)).toBe(9);
    const small = { x: 0, y: 80, w: 375, h: 271 };
    expect(outlinesFor({ x: 6, y: 80, w: 263, h: 263 }, small, 3, 9)).toBe(9);
    // Thirteen people of other crews and eleven still to come: as many as leave each place its size.
    const board = { x: 0, y: 0, w: 366, h: 366 };
    const some = outlinesFor(board, PHONE, 13, 11);
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(11);
    expect(stepBack(board, PHONE, 13 + some)).toEqual(
      stepBack(board, PHONE, 13),
    );
    // They are never why the board cannot step back.
    expect(outlinesFor(DESK, DESK, MOST, 5)).toBe(0);
    expect(outlinesFor(board, { ...PHONE, h: 170 }, 1, 5)).toBe(0);
  });

  it("goes the short way round", () => {
    expect(nearest(3.8, 0.2)).toBeCloseTo(-0.2);
    expect(nearest(0.2, 3.8)).toBeCloseTo(4.2);
    expect(nearest(1, 0.5)).toBe(1);
  });

  it("puts the reader first and keeps everyone else in order", () => {
    expect(startingAt(["a", "b", "c", "d"], (one) => one === "c")).toEqual([
      "c",
      "d",
      "a",
      "b",
    ]);
    expect(startingAt(["a", "b"], () => false)).toEqual(["a", "b"]);
  });
});

describe("the free colours", () => {
  /** The stage between the clue and the keys, as `?demo=around` has it at each of these sizes. */
  const PHONES = [
    ["375 by 667", { x: 0, y: 80, w: 375, h: 370 }],
    ["390 by 844", { x: 0, y: 80, w: 390, h: 547 }],
    ["440 by 956", { x: 0, y: 80, w: 440, h: 660 }],
    ["a desk", DESK],
  ] as const;

  it.each(PHONES)(
    "on %s none is over another, over anybody or over a name, and a thumb has each to itself",
    (_, room) => {
      const w = Math.min(room.w - 9, room.h);
      const board = { x: room.x, y: room.y, w, h: w };
      for (let people = 1; people < 12; people++) {
        const back = stepBack(board, room, people)!;
        const walks = [...placesFor(ids(people)).values()];
        const colours = coloursAround(12 - people, walks, back);
        expect(colours, String(people)).toHaveLength(12 - people);
        const bodies = walks.map((walk) => ({
          ...spotAt(walk, back.w, back.h, back.place * 0.68),
          r: back.place * 0.43,
          walk,
        }));
        const free = colours.map(({ walk }) => ({
          ...spotAt(walk, back.w, back.h, back.free * 0.5),
          r: back.free * 0.43,
        }));
        const far = (a: { x: number; y: number }, b: typeof a): number =>
          Math.hypot(a.x - b.x, a.y - b.y);
        for (const [i, one] of free.entries()) {
          for (const other of free.slice(i + 1))
            expect(far(one, other), String(people)).toBeGreaterThanOrEqual(44);
          for (const body of bodies) {
            expect(far(one, body), String(people)).toBeGreaterThanOrEqual(40);
            expect(far(one, body) - one.r - body.r).toBeGreaterThan(4);
            // Their name, one line under them and half a place to either side of their middle.
            if (edgeOf(body.walk) % 2 === 0) continue;
            if (!namedAtSides(people, back)) continue;
            const top = body.y + back.place / 2 + 3;
            const dx = Math.max(0, Math.abs(one.x - body.x) - back.place / 2);
            const dy = Math.max(top - one.y, 0, one.y - top - 14);
            expect(Math.hypot(dx, dy), String(people)).toBeGreaterThan(one.r);
          }
        }
      }
    },
  );

  it("stand the same on either side of the reader, wherever everybody else does", () => {
    const back = stepBack(DESK, DESK, 1)!;
    for (const people of [1, 2, 3, 4, 5, 6, 7]) {
      const walks = [...placesFor(ids(people)).values()];
      const across = coloursAround(12 - people, walks, back).map(
        ({ walk }) => Math.round(spotAt(walk, back.w, back.h, 10).x) + 0,
      );
      expect(
        across.map((x) => 0 - x).sort((a, b) => a - b),
        String(people),
      ).toEqual([...across].sort((a, b) => a - b));
    }
  });

  it("are smaller than a person, and come out nearest the reader first", () => {
    const back = stepBack(DESK, DESK, 1)!;
    expect(back.free).toBeLessThan(back.place * 0.75);
    const you = placesFor(["you"]).get("you")!;
    const eleven = coloursAround(11, [you], back);
    // The same on either side, and the sixth across from the reader.
    for (let i = 0; i < 5; i++)
      expect(eleven[i]!.after).toBeCloseTo(eleven[10 - i]!.after);
    for (let i = 0; i < 5; i++)
      expect(eleven[i]!.after).toBeLessThan(eleven[i + 1]!.after);
    expect(eleven[0]!.after).toBe(0);
    expect(eleven[5]!.after).toBe(1);
    expect(eleven[0]!.side).toBe(1);
    expect(eleven[10]!.side).toBe(-1);
    expect(coloursAround(0, [0.4], back)).toEqual([]);
  });

  it("change over with the one that was given up, and nothing else moves", () => {
    const before = standing([], [0, 1, 2, 3]);
    expect([...before].sort()).toEqual([0, 1, 2, 3]);
    const after = standing(before, [0, 1, 3, 9]);
    expect(after).toEqual(before.map((slot) => (slot === 2 ? 9 : slot)));
    // Somebody came in and took one: they stand afresh.
    expect(standing(after, [0, 1, 3])).toEqual(
      WHEEL.filter((s) => [0, 1, 3].includes(s)),
    );
  });
});
