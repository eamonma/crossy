// What a baked back holds, by looking at it: the picture itself is vectors/long-player/baked.json's.
import { describe, expect, it } from "vitest";
import { bake } from "./bake";
import type { Baked } from "./bake";
import { NUMBERS } from "./numbers";
import { planOf } from "./plan";
import type { BackFacts } from "./plan";

const own = (words: string): number => [...words].length;
const back = (over: Partial<BackFacts> = {}): BackFacts => {
  const [rows, cols] = [over.rows ?? 9, over.cols ?? 9];
  const all = Array.from({ length: rows * cols }, (_, i) => i);
  return {
    number: "No. 47",
    title: "Second Breakfast",
    facts: ["22 Dec 2026", "41 min"],
    there: {
      people: [
        { name: "Maya Chen", slot: 0 },
        { name: "Ivo", slot: 1 },
      ],
      there: [],
      others: 0,
      othersSaid: "",
    },
    ...{
      rows,
      cols,
      mask: Array.from({ length: rows }, () => ".".repeat(cols)),
    },
    slots: [0, 1],
    squares: all.map((i) => Math.floor(i / 5) % 2),
    order: all,
    ...over,
  };
};
const at = ({ wide, tall, coat, shape }: Baked, x: number, y: number) => {
  const i = (Math.floor(y * tall) * wide + Math.floor(x * wide)) * 4;
  return { coat: [...coat.slice(i, i + 4)], shape: [...shape.slice(i, i + 4)] };
};
const hex = (c: readonly number[]): string =>
  `#${c
    .slice(0, 3)
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
const { day, night } = NUMBERS.colours;

describe("a baked back", () => {
  const baked = bake(planOf(back(), own), false);
  it("is as many points as the numbers say, and level where nothing is", () => {
    expect([baked.wide, baked.tall]).toEqual([NUMBERS.points, NUMBERS.points]);
    const clay = at(baked, 0.06, 0.94);
    expect(hex(clay.coat)).toBe(day.clay);
    expect(clay.shape).toEqual([128, 128, 128, 200]);
  });
  it("starts its line at the top in the colour of whoever placed the first square", () => {
    expect(hex(at(baked, 0.52, 0.12).coat)).toBe(day.people[0]);
    expect(hex(at(baked, 0.49, 0.12).coat)).toBe(day.disc);
  });
  it("by night is in the night's colours", () => {
    expect(hex(at(bake(planOf(back(), own), true), 0.06, 0.94).coat)).toBe(
      night.clay,
    );
  });
  it("cuts the squares nobody is known to have placed after the pin, and fills none of them", () => {
    const order = Array.from({ length: 81 }, (_, i) => i);
    const colours = (b: Baked): Set<string> => {
      const seen = new Set<string>();
      for (let i = 0; i < b.coat.length; i += 4)
        seen.add(hex([...b.coat.slice(i, i + 3)]));
      return seen;
    };
    const none = bake(
      planOf(
        back({
          order: [],
          squares: order.map(() => null),
          slots: [],
          there: { people: [], there: [], others: 0, othersSaid: "" },
        }),
        own,
      ),
      false,
      [],
      400,
    );
    expect(none.pin).toBeNull();
    expect(colours(none).has(day.people[0]!)).toBe(false);
    const some = bake(
      planOf(back({ order: order.slice(0, 40) }), own),
      false,
      [],
      400,
    );
    expect(some.pin).not.toBeNull();
    expect(colours(some).has(day.people[0]!)).toBe(true);
  });
  it.each([
    [15, 15],
    [15, 16],
    [21, 15],
    [5, 21],
    [5, 5],
  ])(
    "keeps everything it says on a puzzle %i by %i, inside its edge",
    (rows, cols) => {
      const plan = planOf(back({ rows, cols }), own);
      const [half, side] = [Math.min(plan.wide, plan.tall) / 2, plan.wide / 2];
      for (const { words, high, on } of plan.words)
        if ("r" in on)
          expect(on.r + (on.foot ? 0 : high), words).toBeLessThan(
            half / plan.scale - 20,
          );
        else expect(Math.abs(on.x), words).toBeLessThan(side / plan.scale - 20);
    },
  );
  it("says a name whole where there is room, and shortens nobody (INV-6: names, and no letter of a puzzle)", () => {
    const words = planOf(back(), own).words.map((w) => w.words);
    expect(words).toEqual([
      "Maya Chen",
      "Ivo",
      "Second",
      "Breakfast",
      "22 Dec 2026",
      "41 min",
      "No. 47",
    ]);
  });
});
