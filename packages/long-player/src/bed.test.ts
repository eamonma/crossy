// What only a picture has: a slab with the finished board on it, over a record that lies on the table. The back of a
// puzzle is the same bed, and is bake.test.ts's and the vectors'.
import { describe, expect, it } from "vitest";
import { Bed } from "./bed";
import type { Glazed } from "./bed";
import { NUMBERS } from "./numbers";

const { day } = NUMBERS.colours;
const SIDE = 400;
/** Two by two: the first person has the top left, nobody the top right, and the bottom right is black. */
const BOARD: Glazed = {
  ...{ rows: 2, cols: 2, mask: ["..", ".#"] },
  squares: [0, null, 1, null],
  slots: [2, null],
};
function bedOf(table?: string): Bed {
  return new Bed({
    ...{ wide: SIDE, tall: SIDE, k: 1, from: [0, 0], dark: false, table },
  });
}
const pictureOf = (bed: Bed) => {
  const { coat, shape } = bed.baked();
  const at = (x: number, y: number): number => (y * SIDE + x) * 4;
  return {
    colour: (x: number, y: number): string =>
      `#${Buffer.from(coat.subarray(at(x, y), at(x, y) + 3)).toString("hex")}`.toUpperCase(),
    sheen: (x: number, y: number): number => coat[at(x, y) + 3]! / 255,
    high: (x: number, y: number): number =>
      shape[at(x, y) + 2]! / NUMBERS.baked.high.times -
      NUMBERS.baked.high.under,
  };
};
const channels = (hex: string): number[] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("a sleeve", () => {
  const bed = bedOf();
  const pin = bed.record({
    ...{ x: 200, y: 200, loose: true },
    winding: { half: 280, rings: 1, placed: 3, unknown: 0 },
    pieces: [{ slot: 5, from: 0, to: 3 }],
  });
  bed.sleeve({
    ...{ x: 20, y: 20, wide: 180, tall: 360, up: 14 },
    ...{ board: BOARD, at: [110, 200], side: 120 },
  });
  const picture = pictureOf(bed);

  it("stands over the record that is half out of it", () => {
    expect(picture.high(110, 60)).toBe(14);
    expect(picture.colour(110, 60)).toBe(day.clay);
    expect(picture.high(210, 100)).toBeLessThan(10);
    expect(picture.colour(215, 210)).toBe(day.label);
    expect(pin).not.toBeNull();
  });
  it("has each square in the colour of whoever placed it, and leaves bare what nobody did", () => {
    const [a, b] = [
      channels(picture.colour(80, 170)),
      channels(day.people[2]!),
    ];
    a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(40));
    expect(picture.colour(140, 170)).toBe(day.clay);
    expect(picture.colour(140, 230)).toBe(day.disc);
    // Somebody whose colour nobody remembers has the thirteenth.
    const nobody = channels(day.people[12]!);
    channels(picture.colour(80, 230)).forEach((v, i) =>
      expect(Math.abs(v - nobody[i]!)).toBeLessThan(40),
    );
  });
  it("lends no black to the colour beside a black square", () => {
    const near = channels(picture.colour(107, 230));
    const own = channels(picture.colour(80, 230));
    near.forEach((v, i) => expect(Math.abs(v - own[i]!)).toBeLessThan(4));
  });
});

describe("a record that lies on the table", () => {
  const picture = pictureOf(
    (() => {
      const bed = bedOf("#121118");
      bed.record({
        ...{ x: 200, y: 200, loose: true, pieces: [] },
        winding: { half: 280, rings: 1, placed: 0, unknown: 9 },
      });
      return bed;
    })(),
  );
  it("has no trench about it, and comes up from the table without a wall", () => {
    const edge = 200 + 280 - NUMBERS.names.edge - NUMBERS.disc.under;
    expect(picture.high(edge + 3, 200)).toBe(0);
    expect(picture.high(edge - 1, 200)).toBeLessThan(1);
    expect(picture.high(edge - 20, 200)).toBeGreaterThan(4);
  });
  it("lies on a table of any colour, and that one is matt", () => {
    expect(picture.colour(4, 4)).toBe("#121118");
    expect(picture.sheen(4, 4)).toBe(0);
  });
});

describe("a picture let in", () => {
  it("is as much there as it says, a point to a point, and cut short at the edge", () => {
    const bed = bedOf();
    const rgba = Uint8Array.from(
      { length: 16 },
      (_, i) => [200, 10, 20, 255][i % 4]!,
    );
    rgba[7] = 0;
    bed.inlay(10, 10, { wide: 2, tall: 2, rgba }, 2);
    bed.inlay(SIDE - 1, SIDE - 1, { wide: 2, tall: 2, rgba }, 2);
    const picture = pictureOf(bed);
    expect(picture.colour(10, 10)).toBe("#C80A14");
    expect(picture.colour(11, 10)).toBe(day.clay);
    expect(picture.high(10, 11)).toBe(-2);
    expect(picture.colour(SIDE - 1, SIDE - 1)).toBe("#C80A14");
  });
});
