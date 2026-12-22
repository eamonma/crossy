// The floors of a board that has stepped back (design/solve/SALIENCE.md Y9 to Y11), in every palette
// and mode and for every roster colour. Values resolve from TOKENS.md; colours composite in sRGB, as
// color-mix in srgb and opacity land; distances are OKLab times 100, as the rule measures them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { PLACE } from "../grid/corners";
import { UNIT } from "../grid/units";
import { contrastRatio } from "./checkVote/voteView";
import { IDENTITY_ROSTER } from "./identityRoster";
import { STEP_BACK } from "./salience";
import { PALETTES, PALETTE_MODES } from "./themeModel";

type RGB = readonly [number, number, number];

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

const rgb = (hex: string): RGB => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a colour: ${hex}`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
};
const hexOf = (c: RGB): string =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (top: RGB, share: number, under: RGB): RGB =>
  [0, 1, 2].map(
    (i) => top[i]! * share + under[i]! * (1 - share),
  ) as unknown as RGB;
const contrast = (a: RGB, b: RGB) => contrastRatio(hexOf(a), hexOf(b));

function oklab(c: RGB): RGB {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as unknown as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const distance = (a: RGB, b: RGB): number => {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/** The share of a square its largest puck and its arrow cover. */
const MARKS =
  (Math.PI * PLACE.photo.radius ** 2 + (12 * PLACE.arrow.scale) ** 2 / 2) /
  UNIT ** 2;

for (const palette of PALETTES)
  for (const mode of PALETTE_MODES[palette]) {
    const scope = scopeOf(decls, mode, palette);
    const raw = (name: string): string => {
      const value = scope.get(name);
      if (value === undefined) throw new Error(`${name} is not declared`);
      const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
      return ref === undefined ? value : raw(ref);
    };
    const paint = (name: string) => rgb(raw(name));
    const plain = paint("--cell-default");
    const linked = mix(
      paint("--cell-current"),
      Number(raw("--linked-lamp")),
      plain,
    );
    const roster = IDENTITY_ROSTER.map((s) => ({
      name: s.name,
      color: rgb(mode === "dark" ? s.dark : s.light),
    }));
    /** A friend's square's weight when it gives up `share`. */
    const weight = (color: RGB, share: number): number => {
      const full = mix(
        color,
        Number(raw("--teammate-coat")),
        paint("--cell-teammate"),
      );
      const coat = mix(plain, share, full);
      const mark = mix(color, 1 - share, coat);
      return (
        (1 - MARKS) * distance(coat, plain) + MARKS * distance(mark, plain)
      );
    };

    describe(`${palette} ${mode}: a board that has stepped back`, () => {
      it("Y11.1: a linked square weighs at least as much as any friend's square that stepped back", () => {
        for (const { name, color } of roster)
          expect(
            distance(linked, plain) / weight(color, STEP_BACK),
            name,
          ).toBeGreaterThanOrEqual(1);
      });

      it("Y7: at rest it weighed at most three fifths of one, so stepping back alone was not enough", () => {
        const heaviest = Math.max(...roster.map((r) => weight(r.color, 0)));
        expect(distance(paint("--cell-xref"), plain) / heaviest).toBeLessThan(
          0.6,
        );
      });

      it("Y11.2: a linked square is never mistaken for your word", () => {
        expect(distance(linked, paint("--cell-word"))).toBeGreaterThanOrEqual(
          2,
        );
      });

      it("Y11.3: your own square is still the strongest, and apart from a linked one", () => {
        const current = paint("--cell-current");
        expect(distance(linked, current)).toBeGreaterThanOrEqual(2);
        expect(distance(linked, plain)).toBeLessThan(distance(current, plain));
      });

      it("Y11.4: a letter keeps 4.5:1 on a linked square, in ink and in pencil", () => {
        expect(contrast(paint("--letter"), linked)).toBeGreaterThanOrEqual(4.5);
        const pencil = mix(
          paint("--letter"),
          Number(raw("--linked-pencil")),
          paint("--letter-pencil"),
        );
        expect(contrast(pencil, linked)).toBeGreaterThanOrEqual(4.5);
        // And it is still pencil: lighter than ink on the same square.
        expect(contrast(pencil, linked)).toBeLessThan(
          contrast(paint("--letter"), linked) * 0.85,
        );
      });

      it("Y11.4: a friend's square that stepped back only ever gains contrast", () => {
        for (const { name, color } of roster) {
          const full = mix(
            color,
            Number(raw("--teammate-coat")),
            paint("--cell-teammate"),
          );
          for (const ink of ["--letter", "--letter-pencil"])
            expect(
              contrast(paint(ink), mix(plain, STEP_BACK, full)),
              `${name} ${ink}`,
            ).toBeGreaterThanOrEqual(contrast(paint(ink), full) - 0.01);
        }
      });

      it("Y10: a friend's puck at half strength is still plain to see", () => {
        for (const { name, color } of roster)
          expect(
            distance(mix(color, 1 - STEP_BACK, plain), plain),
            name,
          ).toBeGreaterThanOrEqual(15);
      });
    });
  }

describe("the stylesheet and the rule agree", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  it("Y9: the board's half is one number, in the rule and in the paint", () => {
    expect(/--step-back:\s*([\d.]+);/.exec(css)?.[1]).toBe(String(STEP_BACK));
  });
});
