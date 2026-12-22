// Autofill's own paints, in every look the app offers: the light on an entry is seen, reads under a
// letter, and is not taken for the cursor or a theme entry; the heat map is not taken for a warning.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../../scripts/ds-theme";
import { contrastRatio } from "../../ui/checkVote/voteView";
import { PALETTES, PALETTE_MODES } from "../../ui/themeModel";

const tokens = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));
const LOOKS = PALETTES.flatMap((palette) =>
  PALETTE_MODES[palette].map((mode) => ({
    look: `${palette} ${mode}`,
    scope: scopeOf(tokens, mode, palette),
  })),
);

/** How far apart two colours look, about 100 from black to white (OKLab). */
function apart(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    const l = Math.cbrt(
      0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl,
    );
    const m = Math.cbrt(
      0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl,
    );
    const s = Math.cbrt(
      0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl,
    );
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [x, y] = [lab(a), lab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]!));
}

describe.each(LOOKS)("autofill's paints in $look", ({ scope }) => {
  const hex = (name: string): string => {
    const value = scope.get(name) ?? "";
    const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    if (ref !== undefined) return hex(ref);
    expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    return value;
  };
  const LIGHT = "--autofill-light";
  const far = (a: string, b: string) => apart(hex(a), hex(b));

  it("a letter clears 4.5:1 on the light", () => {
    expect(contrastRatio(hex("--letter"), hex(LIGHT))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("the light is seen on an open square, and is no other ground of the board's", () => {
    expect(far(LIGHT, "--cell-default")).toBeGreaterThan(6);
    for (const other of [
      "--cell-current",
      "--cell-theme",
      "--cell-word",
      "--cell-error",
    ])
      expect(far(LIGHT, other), other).toBeGreaterThan(6);
  });

  it("the heat map is no colour the board gives another meaning", () => {
    for (const other of [
      "--cell-default",
      "--cell-current",
      "--cell-theme",
      "--cell-error",
      "--warning",
      LIGHT,
    ])
      expect(far("--autofill-heat", other), other).toBeGreaterThan(8);
    expect(
      contrastRatio(hex("--autofill-ring"), hex("--cell-default")),
    ).toBeGreaterThanOrEqual(3);
  });
});
