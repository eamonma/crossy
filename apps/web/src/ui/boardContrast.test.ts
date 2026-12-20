// The dark solving board must read by tone (the Moonlight board, owner 2026-12-15), in every
// palette: each night board holds every floor the Moonlight board does. The web twin
// of iOS and Android BoardContrastTests: the same paper floors, resolved from the TOKENS.md
// values, plus two steps the Moonlight study added. Your word must sit a felt step off the
// square, and the selected square (the gold lamp) a felt step off your word, or the marks read
// as one wash. A friend's square takes a coat of their own roster colour, so ink holds its text
// floor on every one and every coat still reads as light on the square.
//
// Dark only: the light board is the paper the app has always painted, and these floors were
// set for the dark ground. Math is WCAG 2.x (voteView's contrastRatio); coats composite in sRGB.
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
import { PALETTES as ALL, PALETTE_MODES, type Palette } from "./themeModel";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

// Every night board holds the same floors: the Moonlight board and each palette's that offers
// the night.
const PALETTES = ALL.filter((p) => PALETTE_MODES[p].includes("dark"));
const darkOf = (palette: Palette) => scopeOf(decls, "dark", palette);

/** A custom property's dark value, chasing var() chains to the literal. */
function raw(palette: Palette, name: string): string {
  const value = darkOf(palette).get(name);
  if (value === undefined) throw new Error(`${name} is not declared`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return ref === undefined ? value : raw(palette, ref);
}

function hexIn(palette: Palette, name: string): string {
  const value = raw(palette, name);
  expect(value, `${palette} dark ${name} is an opaque hex colour`).toMatch(
    /^#[0-9a-f]{6}$/,
  );
  return value;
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

const cr = contrastRatio;

for (const palette of PALETTES) {
  const hex = (name: string) => hexIn(palette, name);
  const square = () => hex("--cell-default");
  const letter = () => hex("--letter");

  describe(`${palette}: dark board paper holds the iOS and Android BoardContrast floors (ID-6)`, () => {
    it("open squares separate from blocks at 1.6:1 or better", () => {
      expect(cr(square(), hex("--cell-block"))).toBeGreaterThanOrEqual(1.6);
    });

    it("letters stay above 10:1 on the square", () => {
      expect(cr(letter(), square())).toBeGreaterThan(10);
    });

    it("the lattice reads as lines, not a pattern: 1.35 to 1.8:1 on the square", () => {
      const ratio = cr(hex("--stroke"), square());
      expect(ratio).toBeGreaterThanOrEqual(1.35);
      expect(ratio).toBeLessThanOrEqual(1.8);
    });

    it("clue numbers hold 3.5:1 or better on the square", () => {
      expect(cr(hex("--clue-number"), square())).toBeGreaterThanOrEqual(3.5);
    });

    it("the check coat reads off the square and keeps letters at 7:1 (PROTOCOL 10)", () => {
      const wrong = hex("--cell-wrong");
      expect(cr(wrong, square())).toBeGreaterThanOrEqual(1.15);
      expect(cr(letter(), wrong)).toBeGreaterThanOrEqual(7);
    });

    it("the board lifts off the room at 1.3:1 or better", () => {
      expect(cr(square(), hex("--color-background"))).toBeGreaterThanOrEqual(
        1.3,
      );
    });
  });

  describe(`${palette}: dark board marks: letters read on every mark, and each mark is a felt step (ID-6)`, () => {
    it("letters clear 4.5:1 on the selected square, your word and a cross-reference", () => {
      for (const role of ["--cell-current", "--cell-word", "--cell-xref"]) {
        expect(cr(letter(), hex(role)), role).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("your word sits a felt step off the square, 1.15:1 or better", () => {
      expect(cr(hex("--cell-word"), square())).toBeGreaterThanOrEqual(1.15);
    });

    it("the selected square sits a felt step off your word, 1.15:1 or better", () => {
      expect(
        cr(hex("--cell-current"), hex("--cell-word")),
      ).toBeGreaterThanOrEqual(1.15);
    });
  });

  describe(`${palette}: dark board: a friend's square wears their own colour, legibly (ID-6)`, () => {
    const coat = () => Number(raw(palette, "--teammate-coat"));

    it("a friend's square takes a coat of their colour, not one house tone", () => {
      expect(coat()).toBeGreaterThan(0);
      expect(coat()).toBeLessThan(1);
    });

    it("letters clear 4.5:1 on every roster colour's coat", () => {
      for (const slot of IDENTITY_ROSTER) {
        const tinted = over(slot.dark.toLowerCase(), coat(), square());
        expect(cr(letter(), tinted), slot.name).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("every roster colour's coat reads as light on the square, 1.15:1 or better", () => {
      for (const slot of IDENTITY_ROSTER) {
        const tinted = over(slot.dark.toLowerCase(), coat(), square());
        expect(cr(tinted, square()), slot.name).toBeGreaterThanOrEqual(1.15);
      }
    });

    it("every roster colour's arrow clears 3:1 on the square (WCAG 1.4.11)", () => {
      for (const slot of IDENTITY_ROSTER) {
        expect(
          cr(slot.dark.toLowerCase(), square()),
          slot.name,
        ).toBeGreaterThanOrEqual(3);
      }
    });
  });

  describe(`${palette}: dark clue rail speaks the board's language, legibly (ID-6)`, () => {
    // Clues.tsx: your clue's row is amber-5 (the lamp), the crossing clue's amber-3, and a
    // hovered row amber-3 under a muted number.
    it("your clue's row is the board's selected square", () => {
      expect(hex("--color-amber-5")).toBe(hex("--cell-current"));
    });

    it("letters clear 4.5:1 on both active rows, and muted numbers on a hovered row", () => {
      const text = hex("--color-text");
      expect(cr(text, hex("--color-amber-5"))).toBeGreaterThanOrEqual(4.5);
      expect(cr(text, hex("--color-amber-3"))).toBeGreaterThanOrEqual(4.5);
      expect(
        cr(hex("--color-text-muted"), hex("--color-amber-3")),
      ).toBeGreaterThanOrEqual(4.5);
    });
  });
}
