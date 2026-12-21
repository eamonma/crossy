// The flare's two marks and the duck keep every letter legible (design/solve/FLARE.md F8, F9): a
// letter holds 4.5:1 against the called word's wash, against the called square's solid colour
// (in the ink the square picks), and against every ground the duck dims, in every palette and
// mode the app offers and for every roster slot. Values resolve from TOKENS.md, as
// boardContrast.test.ts does; colours composite in sRGB, as color-mix in srgb lands.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { contrastRatio as cr } from "./checkVote/voteView";
import { IDENTITY_ROSTER } from "./identityRoster";
import { PALETTES, PALETTE_MODES } from "./themeModel";
import type { Palette, Theme } from "./themeModel";
import { DUCK_VEIL, FLARE_WASH, flareInk, solidDeepen } from "./flareMarks";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

function hexIn(palette: Palette, mode: Theme, name: string): string {
  const scope = scopeOf(decls, mode, palette);
  let value = scope.get(name);
  for (let i = 0; i < 8 && value !== undefined; i += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    if (ref === undefined) break;
    value = scope.get(ref);
  }
  if (value === undefined || !/^#[0-9a-f]{6}$/i.test(value))
    throw new Error(`${palette} ${mode} ${name} is not a hex colour: ${value}`);
  return value.toLowerCase();
}

/** `top` at `alpha` over an opaque `under`, the way color-mix in srgb lands. */
function over(top: string, alpha: number, under: string): string {
  const ch = (h: string, i: number) =>
    parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(ch(top, i) * alpha + ch(under, i) * (1 - alpha))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const INK_TOKEN = { light: "--presence-avatar-fg", dark: "--cell-block" };

for (const palette of PALETTES) {
  for (const mode of PALETTE_MODES[palette]) {
    const hex = (name: string) => hexIn(palette, mode, name);
    const slots = IDENTITY_ROSTER.map((s) =>
      mode === "dark" ? s.dark : s.light,
    );

    describe(`${palette} ${mode}: the flare's marks keep letters legible`, () => {
      it("F8: a letter keeps 4.5:1 on the called word's wash, for every roster slot", () => {
        for (const slot of slots) {
          const wash = over(slot, FLARE_WASH[mode], hex("--cell-default"));
          expect(cr(hex("--letter"), wash), slot).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("F8: the wash reads as a mark on the square, a felt step of 1.15:1 or more", () => {
        for (const slot of slots) {
          const wash = over(slot, FLARE_WASH[mode], hex("--cell-default"));
          expect(cr(wash, hex("--cell-default")), slot).toBeGreaterThanOrEqual(
            1.15,
          );
        }
      });

      it("F8: the called square's letter, in the ink it picks, keeps 4.5:1 on the solid colour", () => {
        for (const slot of slots) {
          const solid = over(
            hex("--cell-block"),
            solidDeepen(slot, mode === "dark"),
            slot.toLowerCase(),
          );
          const ink = hex(INK_TOKEN[flareInk(slot, mode === "dark")]);
          expect(cr(ink, solid), slot).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("F9: a letter keeps 4.5:1 on every ground the duck dims", () => {
        const grounds = [
          hex("--cell-default"),
          hex("--cell-word"),
          hex("--cell-xref"),
          hex("--cell-wrong"),
          hex("--cell-current"),
        ];
        const coat = Number(
          scopeOf(decls, mode, palette).get("--teammate-coat") ?? "0",
        );
        for (const slot of slots)
          grounds.push(over(slot, coat, hex("--cell-teammate")));
        for (const ground of grounds) {
          const dimmed = over(hex("--color-background"), DUCK_VEIL, ground);
          expect(cr(hex("--letter"), dimmed), ground).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      });
    });
  }
}
