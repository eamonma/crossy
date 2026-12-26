// The ink a person's initial wears on their own colour: legible for all twelve, by day and by night,
// on every palette. The TV's own are held in party/tv/tvColor.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { contrastRatio } from "./checkVote/voteView";
import { IDENTITY_ROSTER } from "./identityRoster";
import { INITIAL_FLOOR, INITIAL_INK, initialInk } from "./initialInk";
import { PALETTES, PALETTE_MODES } from "./themeModel";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

for (const palette of PALETTES)
  for (const mode of PALETTE_MODES[palette])
    describe(`${palette} ${mode}: an initial on its person's colour`, () => {
      const scope = scopeOf(decls, mode, palette);
      /** The hex an ink's token stands for here. */
      const hexOf = (ink: string): string => {
        let value: string | undefined = ink;
        for (
          let ref;
          (ref = /^var\((--[\w-]+)\)$/.exec(value ?? "")?.[1]) !== undefined;
        )
          value = scope.get(ref);
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
        return value!;
      };
      const isDark = mode === "dark";
      it(`reads at ${isDark ? 4.5 : INITIAL_FLOOR}:1 or better on all twelve`, () => {
        for (const slot of IDENTITY_ROSTER)
          expect(
            contrastRatio(hexOf(initialInk(slot[mode], isDark)), slot[mode]),
            slot.name,
          ).toBeGreaterThanOrEqual(isDark ? 4.5 : INITIAL_FLOOR);
      });
    });

describe("which ink", () => {
  it("by day white, but for the three colours too light for it", () => {
    expect(
      IDENTITY_ROSTER.filter(
        (s) => initialInk(s.light, false) === INITIAL_INK.dark,
      ).map((s) => s.name),
    ).toEqual(["orange", "gold", "sky"]);
  });

  it("by night dark ink on everyone", () => {
    for (const s of IDENTITY_ROSTER)
      expect(initialInk(s.dark, true), s.name).toBe(INITIAL_INK.dark);
  });
});
