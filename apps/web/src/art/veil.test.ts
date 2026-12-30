// The veil over a picture, held to every palette's own board, by day and by night, as TOKENS.md has them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { PALETTES, PALETTE_MODES } from "../ui/themeModel";
import {
  FULL_VEIL,
  coloursOf,
  contrast,
  over,
  veilFor,
  type Rgb,
} from "./veil";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));
const boards = PALETTES.flatMap((palette) =>
  PALETTE_MODES[palette].map((mode) => {
    const scope = scopeOf(decls, mode, palette);
    const read = (name: string): Rgb => {
      const value = scope.get(name)!;
      const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
      if (ref !== undefined) return read(ref);
      const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
      if (hex === undefined) throw new Error(`${name}: ${value}`);
      return [0, 2, 4].map((i) =>
        parseInt(hex.slice(i, i + 2), 16),
      ) as unknown as Rgb;
    };
    return {
      name: `${palette}, ${mode}`,
      mode,
      square: read("--cell-default"),
      letter: read("--letter"),
    };
  }),
);

/** The pictures the board has to bear: near black, near white, deep and bright colours, and all of them. */
const DARK: Rgb[] = [
  [12, 12, 16],
  [40, 30, 30],
];
const COLOURED: Rgb[] = [
  [190, 20, 30],
  [20, 120, 60],
  [30, 60, 200],
  [250, 210, 40],
];
const BRIGHT: Rgb[] = [
  [255, 255, 255],
  [255, 244, 200],
];
const PICTURES = {
  dark: DARK,
  coloured: COLOURED,
  bright: BRIGHT,
  everything: [...DARK, ...COLOURED, ...BRIGHT],
};

describe("letters over a picture keep their contrast", () => {
  for (const { name, square, letter } of boards)
    for (const [picture, colours] of Object.entries(PICTURES))
      it(`${name}: over a picture that is ${picture}`, () => {
        for (const veil of [veilFor(colours, square, letter), FULL_VEIL])
          for (const colour of colours)
            expect(
              contrast(letter, over(square, veil, colour)),
            ).toBeGreaterThanOrEqual(4.5);
      });
});

describe("a picture is held back no more than it must be", () => {
  const day = boards.find(({ mode }) => mode === "light")!;
  const night = boards.find(({ mode }) => mode === "dark")!;
  const veilOn = ({ square, letter }: typeof day, colours: Rgb[]) =>
    veilFor(colours, square, letter);

  it("a bare square, a pale tint by day and a dim one by night are not veiled", () => {
    expect(veilOn(day, [])).toBe(0);
    expect(veilOn(day, [day.square, [225, 240, 225]])).toBe(0);
    expect(veilOn(night, [night.square, [40, 30, 34]])).toBe(0);
  });

  it("one picture can need a veil by day and none by night", () => {
    expect(veilOn(day, DARK)).toBeGreaterThan(0.3);
    expect(veilOn(night, DARK)).toBe(0);
    expect(veilOn(night, BRIGHT)).toBeGreaterThan(0.3);
    expect(veilOn(day, BRIGHT)).toBe(0);
  });

  it("near colours are counted once, and only where they are asked for", () => {
    const pixels = new Uint8ClampedArray([
      ...[10, 10, 10, 255],
      ...[11, 12, 13, 255],
      ...[200, 10, 10, 255],
    ]);
    expect(coloursOf(pixels, () => true)).toHaveLength(2);
    expect(coloursOf(pixels, (at) => at === 2)).toEqual([[200, 10, 10]]);
  });

  it("a colour that is hardly there does not count, however bright", () => {
    const sky = (stars: number) => {
      const pixels = new Uint8ClampedArray(400).fill(20);
      pixels.fill(255, 0, stars * 4);
      return coloursOf(pixels, () => true);
    };
    expect(sky(2)).toEqual([[20, 20, 20]]);
    expect(sky(3)).toHaveLength(2);
  });
});
