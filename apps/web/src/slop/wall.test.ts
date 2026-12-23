// The floors of Slop's own colours (TOKENS.md, `slop`), by day and by night: what is written on the wall
// and on the paper (WCAG 1.4.3), and the mascot, who is a picture and has to be seen (1.4.11).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import { contrastRatio } from "../ui/checkVote/voteView";
import { PALETTES, PALETTE_MODES } from "../ui/themeModel";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

// By night the paper is a palette's own panel, so every palette is held to them.
const LOOKS = PALETTES.flatMap((palette) =>
  PALETTE_MODES[palette].map((mode) => [palette, mode] as const),
);
describe.each(LOOKS)("Slop's colours, %s %s", (palette, mode) => {
  const scope = scopeOf(decls, mode, palette);
  const hex = (name: string): string => {
    const value = scope.get(`--color-${name}`)!;
    const ref = /^var\(--color-([\w-]+)\)$/.exec(value)?.[1];
    return ref === undefined ? value : hex(ref);
  };
  /** As slop.css mixes the wall's quiet text. */
  const mixed = (share: number): string => {
    const part = (name: string, i: number) =>
      parseInt(hex(name).slice(1 + i * 2, 3 + i * 2), 16);
    return `#${[0, 1, 2]
      .map((i) =>
        Math.round(
          part("slop-cream", i) * share + part("slop-wall", i) * (1 - share),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  };

  it("reads on the wall, and half lit while he reads the words", () => {
    for (const wall of ["slop-wall", "slop-wall-deep"]) {
      expect(contrastRatio(hex("slop-cream"), hex(wall))).toBeGreaterThan(7);
      expect(contrastRatio(mixed(0.82), hex(wall))).toBeGreaterThan(4.5);
    }
    // Text this large needs 3:1.
    expect(contrastRatio(mixed(0.5), hex("slop-wall"))).toBeGreaterThan(3);
  });

  it("reads on the paper", () => {
    for (const ink of ["text", "text-muted", "danger-text"])
      expect(
        contrastRatio(hex(ink), hex("slop-paper")),
        ink,
      ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(hex("border-strong"), hex("slop-paper")),
    ).toBeGreaterThanOrEqual(3);
  });

  it("shows the mascot on the wall", () => {
    for (const part of ["slop-body", "slop-limb", "slop-load"])
      expect(
        contrastRatio(hex(part), hex("slop-wall")),
        part,
      ).toBeGreaterThanOrEqual(3);
  });
});
