// The SVG path a hand is filled by, against vectors/hand: the same parts as packages/hand's outline, in the grid's
// units, each going round the same way so that they may lie over each other (packages/hand/HAND.md, "The shape").
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handOutline, readHandText } from "@crossy/hand";
import type { HandPart } from "@crossy/hand";
import { UNIT } from "../units";
import { handPath, LEAST } from "./handPath";

const vectors = (file: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../vectors/hand/${file}.json`, import.meta.url),
      "utf8",
    ),
  );
const HANDS = vectors("outline").hands as { name: string; text: string }[];
const REFUSED = vectors("refused") as { name: string; text?: string }[];

const NUMBER = /-?\d*\.?\d+/g;
/** The path's parts, read back in squares. */
function partsOf(d: string): HandPart[] {
  return d
    .split("Z")
    .filter((part) => part !== "")
    .map((part) => {
      const n = part.match(NUMBER)!.map((one) => Number(one) / UNIT);
      if (part.includes("a")) {
        const radius = n[2]!;
        // Two halves, each with the sweep that goes round as a clock's hands do.
        expect(part.match(/ 0 1 1 /g)).toHaveLength(2);
        return { round: { x: n[0]! + radius, y: n[1]! }, radius };
      }
      const places = [{ x: n[0]!, y: n[1]! }];
      for (let at = 2; at < n.length; at += 2) {
        const { x, y } = places.at(-1)!;
        places.push({ x: x + n[at]!, y: y + n[at + 1]! });
      }
      return { ribbon: places };
    });
}
const flat = (part: HandPart): number[] =>
  "ribbon" in part
    ? part.ribbon.flatMap(({ x, y }) => [x, y])
    : [part.round.x, part.round.y, part.radius];

describe("a hand's path (D54)", () => {
  it.each(HANDS)("$name: the outline's own parts", ({ text }) => {
    const read = readHandText(text);
    if (!("hand" in read)) throw new Error("it reads");
    const outline = handOutline(read.hand, Infinity, LEAST);
    const drawn = partsOf(handPath(text)!);
    expect(drawn).toHaveLength(outline.length);
    drawn.forEach((part, i) => {
      const [is, should] = [flat(part), flat(outline[i]!)];
      expect(is).toHaveLength(should.length);
      // A hundredth of a unit, which no screen shows, and no more at a ribbon's end than at its start.
      is.forEach((one, k) =>
        expect(Math.abs(one - should[k]!) * UNIT).toBeLessThanOrEqual(0.0101),
      );
    });
  });

  it.each(REFUSED.filter((one) => one.text !== undefined))(
    "$name: no path, and so the letter is in print",
    ({ text }) => expect(handPath(text!)).toBeNull(),
  );
});
