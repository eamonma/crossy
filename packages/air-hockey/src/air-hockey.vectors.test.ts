// Every case of vectors/air-hockey. The numbers there outrank what is here (CLAUDE.md), and the iPhone passes the
// same ones.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Dice } from "./dice";
import { Glass, Mallet, noKnocks } from "./glass";
import { Mind } from "./mind";
import { NUMBERS, WAYS, wayOf } from "./numbers";
import type { WayName } from "./numbers";
import { Rink } from "./rink";
import type { Side } from "./rink";
import { long, minus, xy } from "./xy";
import type { XY } from "./xy";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../vectors/air-hockey",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;

type Pair = readonly [number, number];
interface Hand {
  readonly at: Pair;
  readonly swing: Pair;
  readonly rate: Pair;
}
/** Where a hand that swings to and fro has its mallet after so many seconds. */
const swung = ({ at, swing, rate }: Hand, t: number): XY =>
  xy(
    at[0] + swing[0] * Math.sin(rate[0] * t),
    at[1] + swing[1] * Math.sin(rate[1] * t),
  );
const near = (got: XY, wanted: Pair, within: number, what: string) =>
  expect(
    Math.max(Math.abs(got.x - wanted[0]), Math.abs(got.y - wanted[1])),
    `${what}: ${got.x}, ${got.y}, not ${wanted.join(", ")}`,
  ).toBeLessThanOrEqual(within);

it("has no file here that is not read", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "glass.json",
    "mind.json",
    "rink.json",
  ]);
});

describe("the rink", () => {
  const file = read<{
    within: number;
    pace: number;
    mouth: number;
    dice: { seed: number; next: number[] }[];
    wall: { at: Pair; out: number; way: Pair; isOpen: boolean }[];
    keep: { at: Pair; side: Side; then: Pair }[];
    posts: Pair[];
    serve: Record<Side, Pair>;
  }>("rink.json");

  it("has its wall, its goals and its line where they are", () => {
    expect(Rink.pace).toBeCloseTo(file.pace, 6);
    expect(Rink.mouth).toBeCloseTo(file.mouth, 6);
    file.posts.forEach((post, i) =>
      near(Rink.posts[i]!, post, file.within, "post"),
    );
    for (const side of ["near", "far"] as const)
      near(Rink.serve(side), file.serve[side], file.within, side);
    for (const one of file.wall) {
      const { out, way } = Rink.wall(xy(...one.at));
      expect(out).toBeCloseTo(one.out, 6);
      near(way, one.way, file.within, `way out from ${one.at.join(", ")}`);
      expect(Rink.isOpen(xy(...one.at))).toBe(one.isOpen);
    }
    for (const one of file.keep)
      near(Rink.keep(xy(...one.at), one.side), one.then, file.within, one.side);
  });

  it("deals the same dice for a seed", () => {
    for (const one of file.dice) {
      const dice = new Dice(one.seed);
      for (const next of one.next) expect(dice.next()).toBeCloseTo(next, 11);
    }
  });
});

describe("the glass", () => {
  const file = read<{
    within: number;
    every: number;
    glass: {
      name: string;
      at: Pair;
      speed: Pair;
      hand: Hand | null;
      then: { at: Pair; speed: Pair }[];
      goal: Side | null;
      knocks: Record<"wall" | "side" | "post" | "mallet", number>;
    }[];
  }>("glass.json");

  it.each(file.glass)("goes as it goes: $name", (one) => {
    const glass = new Glass(xy(...one.at), xy(...one.speed));
    const mallet = one.hand && new Mallet(swung(one.hand, 0));
    const knocks = noKnocks();
    one.then.forEach((then, i) => {
      for (let k = 1; k <= file.every; k++) {
        const time = (i * file.every + k) * Rink.step;
        mallet?.move(swung(one.hand!, time), Rink.step);
        glass.step(mallet ? [mallet] : [], Rink.step, knocks);
        if (mallet && !glass.goal)
          expect(long(minus(glass.at, mallet.at))).toBeGreaterThan(53.9);
      }
      near(glass.at, then.at, file.within, `at ${i}`);
      near(glass.speed, then.speed, file.within * 10, `speed at ${i}`);
    });
    expect(glass.goal).toBe(one.goal);
    for (const what of ["wall", "side", "post", "mallet"] as const)
      expect(knocks[what], what).toBeCloseTo(one.knocks[what], 3);
  });
});

describe("the animals", () => {
  const file = read<{
    within: number;
    every: number;
    hand: Hand;
    serve: { at: Pair; speed: Pair };
    again: { at: Pair; speed: Pair };
    minds: {
      way: WayName;
      seed: number;
      ahead: number;
      goals: Record<Side, number>;
      then: { glass: Pair; mallet: Pair }[];
    }[];
    plays: Record<string, WayName>;
  }>("mind.json");

  it.each(file.minds)("play as they play: $way, $seed, $ahead ahead", (one) => {
    const mind = new Mind(one.way, one.seed);
    mind.ahead = one.ahead;
    const hand = new Mallet(swung(file.hand, 0));
    let glass = new Glass(xy(...file.serve.at), xy(...file.serve.speed));
    const [goals, knocks] = [{ far: 0, near: 0 }, noKnocks()];
    one.then.forEach((then, i) => {
      for (let k = 1; k <= file.every; k++) {
        hand.move(
          swung(file.hand, (i * file.every + k) * Rink.step),
          Rink.step,
        );
        mind.step(glass, Rink.step);
        glass.step([mind.mallet, hand], Rink.step, knocks);
        if (!glass.goal) continue;
        goals[glass.goal]++;
        glass = new Glass(xy(...file.again.at), xy(...file.again.speed));
      }
      near(glass.at, then.glass, file.within, `glass at ${i + 1}`);
      near(mind.mallet.at, then.mallet, file.within, `mallet at ${i + 1}`);
    });
    expect(goals).toEqual(one.goals);
  });

  it("each play one way, and one nobody has heard of plays steadily", () => {
    for (const [kind, way] of Object.entries(file.plays))
      expect(wayOf(kind), kind).toBe(way);
    for (const way of Object.values(NUMBERS.plays))
      expect(Object.keys(WAYS)).toContain(way);
  });
});
