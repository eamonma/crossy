// Which strips are measured once, and which while they play (PROTOCOL.md section 12, "Letters win").
import { describe, expect, it } from "vitest";
import type { Mark, Strip, ThingChange } from "@crossy/protocol/boards";
import { GRIDS, LOOKS } from "../../demo/boardsFixture";
import type { Look } from "../../demo/boardsFixture";
import { BOARDS } from "../palettes.test-util";
import { needOf } from "../veil";
import type { Rgb } from "../veil";
import { isNight } from "./board";
import type { Thing } from "./board";
import { everUnder, underneath } from "./calm";

const isLight = ([r, g, b]: Rgb): boolean => r + g + b > 500;
const FRAME = { x: 0, y: 0, w: 1, h: 1 };
const strip = (marks: readonly Mark[], last: ThingChange): Strip => ({
  things: [
    { id: "a", drawing: { box: [0, 0, 1, 1], paths: ["M0 0 L1 1"], marks } },
  ],
  boards: [
    {
      things: {
        a: {
          shown: 1,
          frame: FRAME,
          colors: {
            day: ["#fff0d0", "#102030"],
            night: ["#102030", "#fff0d0"],
          },
        },
      },
    },
    { things: { a: last } },
  ],
});
const marksLeft = (one: Strip) =>
  underneath(one, one.things as never, "day", isLight)?.map(
    ({ drawing }) => drawing?.marks.length,
  ) ?? null;

describe("a strip that only ever moves in colors a letter can be read on", () => {
  it("is left with what never moves, to be measured once", () => {
    const moves: Mark = { path: 0, color: 0, size: [0, 1] };
    const rests: Mark = { path: 0, color: 1 };
    expect(marksLeft(strip([moves, rests], { state: 1 }))).toEqual([1]);
    expect(marksLeft(strip([{ marks: [moves, rests] }], { state: 1 }))).toEqual(
      [1],
    );
  });
  it("is measured while it plays once a dark mark moves, or a group with one in it", () => {
    const dark: Mark = { path: 0, color: 1, x: [0, 5] };
    expect(marksLeft(strip([dark], { state: 1 }))).toBeNull();
    const inside: Mark = { x: [0, 5], marks: [{ path: 0, color: 1 }] };
    expect(marksLeft(strip([inside], { state: 1 }))).toBeNull();
    expect(
      marksLeft(strip([{ path: 0, color: [0, 1] }], { state: 1 })),
    ).toBeNull();
  });
  it("or once a thing with a dark color anywhere comes, goes, fades or is moved", () => {
    const still: Mark[] = [{ path: 0, color: 1 }];
    for (const change of [{ shown: 0 }, { strength: 0.5 }, { frame: FRAME }])
      expect(marksLeft(strip(still, change))).toBeNull();
  });
  it("the looks are, in every palette, so nothing is measured while they play", () => {
    const grid = GRIDS[15];
    for (const look of ["current", "windowBox", "lanterns"] satisfies Look[]) {
      const one = LOOKS[look](grid);
      const under = one.things.filter((thing) =>
        everUnder(thing as Thing, one, grid),
      );
      for (const { square, letter, block } of BOARDS) {
        const light = isNight({ square, letter, block }) ? "night" : "day";
        const fine = (color: Rgb): boolean =>
          needOf(color, square, letter) === 0;
        expect(
          underneath(one, under as never, light, fine),
          look,
        ).not.toBeNull();
      }
    }
  });
});
