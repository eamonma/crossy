// The holding rule and the clock, over thousands of strips that no person wrote: each board starts as the one
// before and ends as itself, and nothing jumps on the way.
import type { Board, Strip, ThingChange, Way } from "@crossy/protocol/boards";
import { WAYS } from "@crossy/protocol/boards";
import { describe, expect, it } from "vitest";
import {
  boardAt,
  lengthOf,
  momentAt,
  overLimits,
  readDrawing,
  readLayers,
  readStrip,
  stepsTo,
  timed,
} from "./index";
import type { Moment } from "./index";
import { windowBox } from "./looks/index";
import { FIVE } from "./grids.test-util";

/** The same throws every time. */
function throws(seed: number): () => number {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 2 ** 32;
  };
}
const GRID = { cols: 5, rows: 5 };
function made(roll: () => number): Strip {
  const pick = <T>(all: readonly T[]): T =>
    all[Math.floor(roll() * all.length)]!;
  const maybe = <T>(value: () => T): T | undefined =>
    roll() < 0.4 ? value() : undefined;
  const clean = <T extends object>(all: T): T =>
    Object.fromEntries(
      Object.entries(all).filter(([, v]) => v !== undefined),
    ) as T;
  const drawing = {
    box: [0, 0, 1, 1] as const,
    paths: ["M0 0 L1 1"],
    marks: [{ path: 0 }],
  };
  const ids = ["a", "b", "c"];
  const change = (): ThingChange =>
    clean({
      shown: maybe(() => pick([0, 0.5, 1, 1])),
      way: maybe(() => pick<Way>(WAYS)),
      state: maybe(() => pick([0, 0.3, 1])),
      strength: maybe(() => pick([0.5, 1])),
      frame: maybe(() => ({ x: pick([0, 1]), y: 0, w: 5, h: pick([5, 2]) })),
      colors: maybe(() => ({
        day: [pick(["#000000", "#ff8800"])],
        night: ["#123456"],
      })),
    }) as ThingChange;
  const list = () => ({
    cells: [
      ...new Set(Array.from({ length: 4 }, () => Math.floor(roll() * 9))),
    ],
    ...clean({ way: maybe(() => pick<Way>(WAYS)) }),
  });
  return {
    things: ids.map((id) =>
      id === "c" ? { id, picture: "ab".repeat(32) } : { id, drawing },
    ),
    boards: Array.from(
      { length: 2 + Math.floor(roll() * 5) },
      (_, k): Board => ({
        things: Object.fromEntries(
          ids.map((id) => [
            id,
            k === 0
              ? { ...change(), frame: { x: 0, y: 0, w: 5, h: 5 } }
              : change(),
          ]),
        ),
        ...(clean({
          hold: maybe(() => 100),
          dark: maybe(() => ({ to: pick([0, 1]) })),
          gone: maybe(list),
          lit: maybe(list),
        }) as Board),
      }),
    ),
  };
}
/** How a board is seen once it is there. */
function seen(strip: Strip, k: number): Omit<Moment, "k"> {
  const { things, dark, gone, lit } = boardAt(strip, k);
  return {
    things: things.map(
      ({ id, shown, way, state, strength, colors, frame }) => ({
        id,
        shown,
        way,
        state,
        strength,
        colors,
        frame,
      }),
    ),
    dark,
    gone: gone.map((cell) => [cell, 1]),
    lit: lit.map((cell) => [cell, 1]),
  };
}

describe("a strip along its clock", () => {
  it("ends every step on the board it was going to, and starts it on the one before", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const strip = timed(made(throws(seed)));
      let at = 0;
      for (let k = 1; k < strip.boards.length; k += 1) {
        const { ms = 0, hold = 0 } = strip.boards[k]!;
        expect(momentAt(strip, GRID, at + ms), `seed ${seed}`).toMatchObject(
          ms === 0 ? {} : { k, ...seen(strip, k) },
        );
        if (ms > 0) {
          const first = momentAt(strip, GRID, at + ms * 1e-9);
          const before = seen(strip, k - 1);
          expect(first.k).toBe(k);
          expect(first.dark).toBeCloseTo(before.dark, 5);
          for (const was of before.things) {
            const is = first.things.find(({ id }) => id === was.id)!;
            expect(is.shown, `seed ${seed}`).toBeCloseTo(was.shown, 5);
            expect(is.state).toBeCloseTo(was.state, 5);
            expect(is.frame.x).toBeCloseTo(was.frame.x, 5);
          }
        }
        at += ms + hold;
      }
      expect(lengthOf(strip)).toBe(at);
      expect(momentAt(strip, GRID, at + 1e6)).toMatchObject(
        seen(strip, strip.boards.length - 1),
      );
    }
  });

  it("writes out every time that `stepsTo` works out, and twice is as good as once", () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const strip = made(throws(seed));
      const once = timed(strip);
      const twice = timed(once);
      once.boards.forEach((board, k) => {
        if (k === 0) return;
        const { ms, steps } = stepsTo(strip, k);
        expect(Math.abs(board.ms! - ms)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(twice.boards[k]!.ms! - board.ms!)).toBe(0);
        for (const { from, to } of steps) {
          expect(from).toBeGreaterThanOrEqual(0);
          expect(to).toBeGreaterThan(from);
          expect(to).toBeLessThanOrEqual(ms + 1e-6);
        }
      });
    }
  });
});

describe("reading", () => {
  it("never fails, whatever becomes of a strip on the way", () => {
    const sound = timed(windowBox(FIVE));
    const junk = [null, -1, "x", [], {}, 1e99, [[]], { things: 5 }, true];
    for (let seed = 1; seed <= 400; seed += 1) {
      const roll = throws(seed);
      const value = JSON.parse(JSON.stringify(sound)) as Record<
        string,
        unknown
      >;
      for (let times = 0; times < 4; times += 1) {
        // Down into the value by chance, and then something else is there.
        let at: Record<string, unknown> = value;
        for (;;) {
          const keys = Object.keys(at);
          if (keys.length === 0) break;
          const key = keys[Math.floor(roll() * keys.length)]!;
          const next = at[key];
          if (typeof next !== "object" || next === null || roll() < 0.15) {
            at[key] = junk[Math.floor(roll() * junk.length)];
            break;
          }
          at = next as Record<string, unknown>;
        }
      }
      const strip = readStrip(value);
      readLayers(value["things"]);
      readDrawing(value);
      if (strip === null) continue;
      expect(overLimits(strip)).toEqual([]);
      for (const ms of [0, 1000, 5000]) {
        const { things } = momentAt(strip, GRID, ms);
        for (const one of things)
          expect(Number.isFinite(one.frame.x)).toBe(true);
      }
    }
  });
});
