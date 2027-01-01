// What each square holds back of a drawing (PROTOCOL.md section 12, "Letters win").
import { describe, expect, it } from "vitest";
import type { Moment } from "@crossy/boards";
import { contrast, needOf, over, veilFor } from "../veil";
import type { Rgb } from "../veil";
import { Hold, needsOf } from "./hold";

const INK: Rgb = [33, 32, 28];
const PAPER: Rgb = [253, 253, 252];
const SQUARES = { cols: 3, rows: 1, blocks: new Set([2]) };
const POINTS = 8;

/** A small copy of three squares, each all one color but for some points of its middle. */
const copy = (squares: readonly Rgb[], specks = 0, of: Rgb = [0, 0, 0]) => {
  const points = new Uint8ClampedArray(3 * POINTS * POINTS * 4);
  for (let y = 0; y < POINTS; y += 1)
    for (let x = 0; x < 3 * POINTS; x += 1)
      points.set(
        [...squares[Math.floor(x / POINTS)]!, 255],
        (y * 3 * POINTS + x) * 4,
      );
  for (let i = 0; i < specks; i += 1)
    points.set([...of, 255], (3 * 3 * POINTS + 2 + i) * 4);
  return points;
};
const need = (under: Rgb) => needOf(under, PAPER, INK);

describe("one square's letter over a drawing", () => {
  it("has 4.5 to 1 on every color, and holds back no more than a hundredth too much", () => {
    for (let n = 0; n < 512; n += 1) {
      const under: Rgb = [(n & 7) * 36, ((n >> 3) & 7) * 36, (n >> 6) * 36];
      for (const [square, letter] of [
        [PAPER, INK],
        [
          [48, 54, 64],
          [232, 235, 241],
        ],
      ] as const) {
        const much = needOf(under, square, letter);
        expect(
          contrast(letter, over(square, much, under)),
        ).toBeGreaterThanOrEqual(4.5);
        expect(much).toBeLessThanOrEqual(
          veilFor([under], square, letter) + 0.01,
        );
      }
    }
  });
  it("a fine color holds nothing back, whatever is on the next square", () => {
    const [fine, deep] = needsOf(
      copy([
        [216, 239, 234],
        [20, 40, 60],
        [0, 0, 0],
      ]),
      SQUARES,
      need,
    );
    expect(fine).toBe(0);
    expect(deep).toBeGreaterThan(0.3);
  });
  it("counts a small thing that crosses one letter, and not a speck; a black square holds no letter", () => {
    const crossed = (specks: number) =>
      needsOf(copy([PAPER, PAPER, [0, 0, 0]], specks), SQUARES, need);
    expect([...crossed(1)]).toEqual([0, 0, 0]);
    expect(crossed(3)[0]).toBeGreaterThan(0.3);
    expect([...crossed(3)].slice(1)).toEqual([0, 0]);
  });
});

/** Something dark goes over the first square for a tenth of a second, 2 seconds in, and again soon after. */
const crossing = (when: readonly (readonly [number, number])[]) => {
  const asked: number[] = [];
  const strip = {
    things: [
      {
        id: "a",
        drawing: { box: [0, 0, 1, 1] as const, paths: [], marks: [] },
      },
    ],
    boards: [
      { things: { a: { shown: 1, frame: { x: 0, y: 0, w: 1, h: 1 } } } },
      { ms: 6000, things: { a: { state: 1 } } },
    ],
  };
  const at = (ms: number) =>
    when.some(([a, b]) => ms >= a && ms <= b) ? 0.6 : 0;
  const measure = {
    at: ({ things }: Pick<Moment, "things">) => {
      const ms = things[0]!.state * 6000;
      asked.push(ms);
      return new Float32Array([at(ms), 0, 0]);
    },
  };
  return { hold: new Hold(strip, SQUARES, measure, 6000), at, asked };
};

describe("while a strip plays", () => {
  const WHEN = [
    [2000, 2110],
    [2400, 2510],
  ] as const;
  const play = () => {
    const { hold } = crossing(WHEN);
    return Array.from({ length: 360 }, (_, i) => hold.at((i * 6000) / 360)[0]!);
  };
  it("a letter is never met unready, by what crosses its square for a moment", () => {
    const { hold, at } = crossing(WHEN);
    for (let ms = 0; ms <= 6000; ms += 1000 / 60)
      expect(hold.at(ms)[0]!).toBeGreaterThanOrEqual(at(ms) - 1e-6);
  });
  it("comes and goes once and not by steps: nothing flickers", () => {
    const held = play();
    const turns = held
      .slice(1)
      .map((v, i) => Math.sign(Math.round((v - held[i]!) * 1e4)))
      .filter((way) => way !== 0)
      .filter((way, i, all) => way !== all[i - 1]);
    expect(turns).toEqual([1, -1]);
    const steps = held.slice(1).map((v, i) => Math.abs(v - held[i]!));
    expect(Math.max(...steps)).toBeLessThan(0.03);
  });
  it("is nothing where nothing comes, and where it is long over", () => {
    const { hold } = crossing(WHEN);
    expect(hold.at(1000)[0]).toBe(0);
    expect(hold.at(3500)[0]).toBe(0);
    expect([...hold.at(2050)].slice(1)).toEqual([0, 0]);
  });
  it("is measured no further ahead than it has to be, so the first moment does not wait for the last", () => {
    const { hold, asked } = crossing(WHEN);
    hold.at(0);
    expect(asked.length).toBeLessThan(9);
    hold.at(0);
    expect(asked.length).toBeLessThan(9);
  });
});
