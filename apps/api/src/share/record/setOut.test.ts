// Where everything stands on a shared picture, for the rooms that are hard to fit.
import { describe, expect, it } from "vitest";
import { widthOf } from "@crossy/long-player";
import { ownWidth } from "./ownFace";
import { setOut } from "./setOut";
import type { Line, SetOut } from "./setOut";
import { SHAPES } from "./solve";
import type { Shape, SharedSolve } from "./solve";

const LONG = "Bartholomew Featherstonehaugh-Cholmondly";
function solveOf(
  names: readonly string[],
  title = "Second Breakfast",
  persona: string | null = "an all-rounder",
): SharedSolve {
  return {
    ...{ title, facts: ["22 Dec 2026", "1 hr 20 min"] },
    ...{ rows: 2, cols: 2, mask: ["..", ".."] },
    people: names.map((name, slot) => ({ name, slot, persona })),
    ...{ squares: [0, 0, 0, 0], order: [0, 1, 2, 3] },
    instead: { name: "Someone", title: "2 × 2 crossword" },
  };
}
const FIVE = ["Sena Aydın", "Dario Conti", "Mara Oyelaran", "Ivo", "Lux"];
const ROOMS: Readonly<Record<string, SharedSolve>> = {
  "one alone": solveOf(["Noor Haddad"], "Warm Up", null),
  two: solveOf(FIVE.slice(0, 2)),
  five: solveOf(FIVE),
  "nobody known": solveOf([]),
  twelve: solveOf([...FIVE, ...FIVE, "Wen", "Theo"]),
  "twelve with the longest names there are": solveOf(Array(12).fill(LONG)),
  "twelve with names that cannot be broken": solveOf(
    Array(12).fill("W".repeat(40)),
  ),
  "three with the longest names": solveOf([LONG, "W".repeat(40), LONG]),
  "a title as a file is called": solveOf(
    FIVE.slice(0, 3),
    "weekend-cryptic-29871-saturday-final-v2-fixed",
  ),
  "a title with no end": solveOf(FIVE, "and so on ".repeat(60)),
  "a title of one endless word": solveOf(FIVE, "a".repeat(400)),
  "a long title in Japanese": solveOf(
    FIVE,
    "吾輩は猫である名前はまだ無い".repeat(4),
  ),
  "names in Japanese and Arabic": solveOf(["さくら", "ليلى حداد", "森田 蓮"]),
};
const all = (set: SetOut): readonly Line[] => [
  ...set.lines,
  ...set.credits.flatMap(({ name, persona }) => [
    ...name,
    ...(persona ? [persona] : []),
  ]),
];
const wide = ({ words, high }: Line): number => widthOf(words, high, ownWidth);
const said = (set: SetOut): readonly string[] =>
  set.credits.map(({ name }) => name.map(({ words }) => words).join(" "));

describe.each(Object.entries(ROOMS))("%s", (_, solve) => {
  it.each(Object.keys(SHAPES) as Shape[])(
    "has every word inside the picture and off the record, %s",
    (shape) => {
      const [W, H] = SHAPES[shape];
      const set = setOut(solve, shape);
      const [sx, sy, sw, sh] = set.sleeve;
      for (const line of all(set)) {
        expect(line.x, line.words).toBeGreaterThan(20);
        expect(line.x + wide(line), line.words).toBeLessThan(W - 20);
        expect(line.y - line.high, line.words).toBeGreaterThan(20);
        expect(line.y + line.high * 0.35, line.words).toBeLessThan(H - 20);
      }
      // The sleeve is whole, and the board is inside it.
      expect(Math.min(sx, sy)).toBeGreaterThan(20);
      expect(sx + sw).toBeLessThan(W);
      expect(sy + sh).toBeLessThan(H - 20);
      const [bx, by, side] = set.board;
      expect(by - side / 2).toBeGreaterThan(sy + 13);
      expect(bx + side / 2).toBeLessThan(sx + sw - 13);
      expect(side).toBeGreaterThan(380);
      const [rx, ry, r] = set.record;
      if (shape === "wide")
        for (const { x } of set.credits.flatMap(({ name }) => name))
          expect(x).toBeGreaterThan(rx + r);
      expect(ry - r).toBeGreaterThan(20);
    },
  );
});

describe("the credits", () => {
  it.each(["wide", "tall"] as const)(
    "have everybody in the order they came, whole, %s",
    (shape) => {
      expect(said(setOut(ROOMS["five"]!, shape))).toEqual(FIVE);
    },
  );
  it("break a long name before anything is cut from it", () => {
    const one = setOut(
      solveOf([...FIVE, "Bartholomew Featherstone", ...FIVE, "Theo"]),
      "wide",
    );
    expect(one.credits[5]!.name.map(({ words }) => words)).toEqual([
      "Bartholomew",
      "Featherstone",
    ]);
    const twelve = said(
      setOut(ROOMS["twelve with the longest names there are"]!, "wide"),
    );
    expect(twelve[0]).toMatch(/^Bartholomew Featherstonehaugh/);
  });
  it("make everybody a little smaller before a long name is broken, where there is the width", () => {
    const twelve = setOut(
      solveOf([...FIVE, ...FIVE, "Bartholomew Featherstone", "Theo"]),
      "tall",
    );
    expect(twelve.credits.every(({ name }) => name.length === 1)).toBe(true);
    // And the board is the larger for it.
    expect(twelve.board[2]).toBeGreaterThan(500);
  });
  it("cut a name only when it can neither go in nor be broken", () => {
    const [first] = said(
      setOut(ROOMS["twelve with names that cannot be broken"]!, "wide"),
    );
    expect(first).toMatch(/^W+…$/);
  });
  it("are of the first twelve in a room that more came and went from", () => {
    const many = Array.from({ length: 15 }, (_, i) => `Person ${i}`);
    expect(said(setOut(solveOf(many), "tall"))).toEqual(many.slice(0, 12));
  });
  it("are real text on the page, and not in its pictures", () => {
    for (const shape of ["page", "pageTall"] as const)
      expect(all(setOut(ROOMS["five"]!, shape))).toEqual([]);
  });
});

describe("Crossy, the day and the time", () => {
  it.each(Object.keys(ROOMS))(
    "are on every picture of %s: on the label, or under the sleeve where the record is too far in to read it",
    (room) => {
      for (const shape of Object.keys(SHAPES) as Shape[]) {
        const { label, maker, lines, record, sleeve } = setOut(
          ROOMS[room]!,
          shape,
        );
        const under = lines.at(-1)?.words === "22 Dec 2026  ·  1 hr 20 min";
        expect([maker !== null, under], shape).toEqual([!label, !label]);
        if (!label) continue;
        // The mark is 118 lengths to either side of the hole and stands 108 over it, of the record's 412.
        const [x, y, r] = record;
        const [left, top] = [x - (118 / 412) * r, y - (108 / 412) * r];
        const [sx, sy, sw] = sleeve;
        const over = shape === "tall" || shape === "pageTall";
        if (over) expect(y + (140 / 412) * r).toBeLessThan(sy);
        else expect(left).toBeGreaterThan(sx + sw);
        expect(top).toBeGreaterThan(0);
      }
    },
  );
});

describe("the title", () => {
  it.each(["wide", "tall"] as const)(
    "is beside or over the credits, %s",
    (shape) => {
      const { lines, credits } = setOut(ROOMS["five"]!, shape);
      const said = lines.map(({ words }) => words).join(" ");
      expect(said).toContain("Second Breakfast");
      expect(lines.at(-1)!.y).toBeLessThan(credits[0]!.name[0]!.y);
    },
  );
});
