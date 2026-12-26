import { describe, expect, it } from "vitest";
import {
  MOST,
  WHEEL,
  edgeOf,
  edgesFor,
  gapsFor,
  nearest,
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
  it("stand clear of everybody, and there is a place for each", () => {
    for (const people of [1, 2, 4, 7, 11]) {
      const taken = [...placesFor(ids(people)).values()];
      const at = gapsFor(12 - people, taken);
      expect(at).toHaveLength(12 - people);
      const back = stepBack(DESK, DESK, people)!;
      const spots = [...taken, ...at].map((w) =>
        spotAt(w, back.w, back.h, back.place * 0.6),
      );
      for (const [i, one] of spots.entries())
        for (const other of spots.slice(i + 1))
          expect(
            Math.hypot(one.x - other.x, one.y - other.y),
            String(people),
          ).toBeGreaterThan(back.place * 0.75);
    }
    expect(gapsFor(0, [0.4])).toEqual([]);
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
