// Every case of vectors/long-player. The numbers there were worked out by a second program from the rules in
// its README, and outrank what is here (CLAUDE.md).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bake } from "./bake";
import { heldHalf, sidesOf } from "./held";
import { labelOf } from "./label";
import type { LabelLine } from "./label";
import { canCut, cutWords, fitWords } from "./letters";
import type { OwnWidth } from "./letters";
import { lineOf } from "./line";
import type { Piece } from "./line";
import { othersOf, ringsOf } from "./names";
import type { There } from "./names";
import { NUMBERS } from "./numbers";
import { planOf } from "./plan";
import type { BackFacts } from "./plan";
import { windingOf } from "./winding";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../vectors/long-player",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;

/** The phone's own face, as the vectors have it: as wide as it is high. */
const own: OwnWidth = (words) => [...words].length;
const near = (got: number, wanted: number, within: number, what: string) =>
  expect(Math.abs(got - wanted), `${what}: ${got}, not ${wanted}`).toBeLessThan(
    within,
  );

it("has no file here that is not read", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "baked.json",
    "held.json",
    "label.json",
    "letters.json",
    "line.json",
    "names.json",
    "winding.json",
  ]);
});

describe("letters.json", () => {
  interface End {
    readonly stroke: number;
    readonly points: number;
    readonly first: readonly [number, number];
    readonly last: readonly [number, number];
  }
  const file = read<{
    within: { length: number };
    letters: {
      words: string;
      cut: boolean;
      width: number;
      strokes: number;
      ends: End[];
    }[];
    fits: { words: string; high: number; room: number; then: string }[];
  }>("letters.json");
  expect(file.letters.length).toBe(22);
  it.each(file.letters.map((c) => [c.words, c] as const))("%s", (words, c) => {
    expect(canCut(words)).toBe(c.cut);
    if (!c.cut) return;
    const { strokes, width } = cutWords(words, 100);
    near(width, c.width, file.within.length, "wide");
    expect(strokes.length).toBe(c.strokes);
    for (const { stroke, points, first, last } of c.ends) {
      const line = strokes[stroke]!;
      expect(line.length).toBe(points);
      for (const k of [0, 1] as const) {
        near(line[0]![k], first[k], file.within.length, "first");
        near(line.at(-1)![k], last[k], file.within.length, "last");
      }
    }
  });
  it.each(file.fits.map((c) => [c.words, c] as const))(
    "%s in its room",
    (words, { high, room, then }) => {
      expect(fitWords(words, high, room, own)).toBe(then);
    },
  );
});

describe("names.json", () => {
  interface Said {
    readonly words: string;
    readonly ring: number;
    readonly foot: boolean;
    readonly r: number;
    readonly at: number;
    readonly drops: readonly {
      readonly slot: number | null;
      readonly at: number;
    }[];
  }
  const file = read<{
    within: { length: number; degrees: number };
    names: {
      name: string;
      given: Omit<There, "othersSaid"> & { half: number };
      then: { rings: number; said: Said[] };
    }[];
  }>("names.json");
  expect(file.names.length).toBe(14);
  it.each(file.names.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const { half, ...there } = c.given;
    const count = othersOf(there);
    const othersSaid = `${count} other${count === 1 ? "" : "s"}`;
    const { rings, said } = ringsOf({ ...there, othersSaid }, half, own);
    expect(rings).toBe(c.then.rings);
    expect(said.map(({ words, ring, foot }) => [words, ring, foot])).toEqual(
      c.then.said.map(({ words, ring, foot }) => [words, ring, foot]),
    );
    c.then.said.forEach((wanted, i) => {
      const got = said[i]!;
      near(got.r, wanted.r, file.within.length, wanted.words);
      near(got.at, wanted.at, file.within.degrees, wanted.words);
      expect(got.drops.map(({ slot }) => slot)).toEqual(
        wanted.drops.map(({ slot }) => slot),
      );
      wanted.drops.forEach(({ at }, k) =>
        near(got.drops[k]!.at, at, file.within.degrees, `${wanted.words} drop`),
      );
    });
  });
});

describe("winding.json", () => {
  const file = read<{
    within: { length: number; degrees: number };
    winding: {
      name: string;
      given: { half: number; rings: number; placed: number; unknown: number };
      then: {
        disc: number;
        outer: number;
        pitch: number;
        n: number;
        label: number;
        turns: { end: number; degrees: number }[];
        pin: [number, number] | null;
      };
    }[];
  }>("winding.json");
  expect(file.winding.length).toBe(11);
  it.each(file.winding.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const got = windingOf(c.given);
    const { length, degrees } = file.within;
    for (const key of ["disc", "outer", "pitch", "label"] as const)
      near(got[key], c.then[key], length, key);
    expect(got.n).toBe(c.then.n);
    for (const { end, degrees: wanted } of c.then.turns)
      near((got.end(end) * 180) / Math.PI, wanted, degrees, `piece ${end}`);
    if (c.then.pin === null) expect(got.pin).toBeNull();
    else
      for (const k of [0, 1] as const)
        near(got.pin![k], c.then.pin[k], length, "pin");
  });
});

describe("line.json", () => {
  const file = read<{
    line: {
      name: string;
      given: {
        people: (number | null)[];
        squares: (number | null)[];
        order: number[];
        white: number;
      };
      then: { pieces: Piece[]; unknown: number };
    }[];
  }>("line.json");
  expect(file.line.length).toBe(6);
  it.each(file.line.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(lineOf(c.given)).toEqual(c.then);
  });
});

describe("label.json", () => {
  const file = read<{
    within: { length: number };
    label: {
      name: string;
      given: { title: string; facts: string[]; r: number };
      then: LabelLine[];
    }[];
  }>("label.json");
  expect(file.label.length).toBe(11);
  it.each(file.label.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const got = labelOf(c.given, own);
    expect(got.map(({ words, high }) => [words, high])).toEqual(
      c.then.map(({ words, high }) => [words, high]),
    );
    c.then.forEach(({ words, y }, i) =>
      near(got[i]!.y, y, file.within.length, words),
    );
  });
});

describe("baked.json", () => {
  interface Seen {
    readonly high: number;
    readonly open: number;
    readonly facing: readonly number[];
    readonly colour: readonly number[];
    readonly sheen: number;
  }
  const file = read<{
    within: Record<keyof Seen, number>;
    baked: {
      name: string;
      given: BackFacts & { dark: boolean };
      then: { points: (Seen & { x: number; y: number })[] };
    }[];
  }>("baked.json");
  expect(file.baked.length).toBe(3);
  const { facing, high, open } = NUMBERS.baked;
  it.each(file.baked.map((c) => [c.name, c] as const))(
    "%s",
    (_, c) => {
      const { dark, ...back } = c.given;
      const { wide, tall, shape, coat } = bake(planOf(back, own), dark);
      for (const { x, y, ...wanted } of c.then.points) {
        const i = Math.floor((x * NUMBERS.points) / 1000);
        const j = Math.floor((y * NUMBERS.points) / 1000);
        expect(i < wide && j < tall).toBe(true);
        const at = (j * wide + i) * 4;
        const got: Seen = {
          high: shape[at + 2]! / high.times - high.under,
          open: shape[at + 3]! / open.times,
          facing: [0, 1].map((k) => (shape[at + k]! - 128) / facing),
          colour: [...coat.slice(at, at + 3)],
          sheen: coat[at + 3]! / 255,
        };
        for (const key of [
          "high",
          "open",
          "facing",
          "colour",
          "sheen",
        ] as const)
          [wanted[key]]
            .flat()
            .forEach((value, k) =>
              near(
                [got[key]].flat()[k]!,
                value,
                file.within[key],
                `${key} at ${x}, ${y}`,
              ),
            );
      }
      // Two whole pictures are baked here, point by point, which takes seconds on a busy machine.
    },
    30_000,
  );
});

describe("held.json", () => {
  type Pair = readonly [number, number];
  const file = read<{
    within: { length: number; side: number };
    held: {
      name: string;
      given: { wide: number; tall: number; eye: number; turn: number };
      then: { front: Pair; back: Pair; sides: Pair; half: Pair };
    }[];
  }>("held.json");
  expect(file.held.length).toBe(19);
  it.each(file.held.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const { wide, tall, eye, turn } = c.given;
    const { front, back, sides, half } = c.then;
    const got = sidesOf(tall, wide);
    const now = heldHalf(got, eye, (turn * Math.PI) / 180);
    const rest = heldHalf(got, eye, Math.PI);
    for (const k of [0, 1] as const) {
      near(got[k], sides[k], file.within.side, "side");
      near(now[k], half[k], file.within.length, "half");
      // On the screen, and as large there as the front.
      const seen = (rest[k] * eye) / (eye - NUMBERS.held.middle);
      near(seen, back[k], file.within.length, "back");
      near(seen, front[k], file.within.length, "front");
    }
  });
  it("changes size with the angle and never at once, and not at all while the front is to the reader", () => {
    const at = (turn: number) => heldHalf([1000, 1000], 16, turn)[0];
    const step = Math.PI / 1800;
    for (let turn = 0; turn < Math.PI * 1.25; turn += step)
      expect(Math.abs(at(turn + step) - at(turn))).toBeLessThan(0.0005);
    expect(at(Math.PI / 2)).toBeCloseTo(NUMBERS.held.half, 12);
    expect(at(1.2)).toBe(NUMBERS.held.half);
    // Tipped as far past its back as a hand can, it is as large as at rest.
    expect(at(Math.PI + NUMBERS.hand.past)).toBeCloseTo(at(Math.PI), 12);
  });
});
