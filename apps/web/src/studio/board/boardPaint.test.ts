// The Studio's own board paints, in every look the app offers (WCAG 1.4.3 and 1.4.11): letters read
// on every ground, each ground is a felt step off the open square, and each mark reads where it
// stands. The values are TOKENS.md's.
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

describe.each(LOOKS)("the Studio's board in $look", ({ look, scope }) => {
  const hex = (name: string): string => {
    const value = scope.get(name) ?? "";
    const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    if (ref !== undefined) return hex(ref);
    expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    return value;
  };
  const ratio = (a: string, b: string) => contrastRatio(hex(a), hex(b));
  const OPEN = "--cell-default";
  const GROUNDS = [
    "--cell-theme",
    "--cell-shaded",
    "--cell-area",
    "--cell-error",
  ];

  it.each(GROUNDS)("a letter clears 4.5:1 on %s", (ground) => {
    expect(ratio("--letter", ground)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GROUNDS)("%s is a felt step off the open square", (ground) => {
    expect(ratio(ground, OPEN)).toBeGreaterThanOrEqual(1.1);
  });

  it("a suggestion clears 3:1 on every ground it stands on (large type)", () => {
    for (const ground of [OPEN, "--cell-theme", "--cell-area"])
      expect(ratio("--letter-pencil", ground), ground).toBeGreaterThanOrEqual(
        3,
      );
  });

  it("a letter being tried reads fainter than a suggestion, and still clears 2.7:1", () => {
    const tried = ratio("--letter-preview", OPEN);
    expect(tried).toBeGreaterThanOrEqual(2.7);
    expect(tried).toBeLessThan(ratio("--letter-pencil", OPEN));
  });

  it("each mark clears 3:1 where it stands (WCAG 1.4.11)", () => {
    const floor = (mark: string, ground: string) =>
      expect(
        ratio(mark, ground),
        `${mark} on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
    for (const mark of ["--lock", "--warning", "--note", "--area-edge"])
      floor(mark, OPEN);
    floor("--lock", "--cell-theme");
    floor("--error-ink", "--cell-error");
  });

  it("in Review an error's line and the ring for what is to finish read on every ground", () => {
    for (const mark of ["--color-danger-border", "--letter"])
      for (const ground of [
        OPEN,
        "--cell-theme",
        "--cell-word",
        "--cell-current",
        "--cell-area",
        "--cell-shaded",
      ])
        expect(
          ratio(mark, ground),
          `${mark} on ${ground}`,
        ).toBeGreaterThanOrEqual(3);
  });

  it("a black square that is a suggestion reads as one: off the paper as any black square is, and by day off those too", () => {
    const SUGGESTED = "--block-suggested";
    if (look.endsWith("dark")) {
      // Its size tells it from the rest (BlackSquares.tsx).
      expect(hex(SUGGESTED)).toBe(hex("--cell-block"));
      expect(ratio(SUGGESTED, OPEN)).toBeGreaterThanOrEqual(1.6);
      return;
    }
    expect(ratio(SUGGESTED, OPEN)).toBeGreaterThanOrEqual(3);
    expect(ratio(SUGGESTED, "--cell-block")).toBeGreaterThanOrEqual(2);
  });

  it("a low count is type: 4.5:1 on the open square and in the cursor's entry", () => {
    for (const ground of [OPEN, "--cell-word"])
      expect(ratio("--warning-ink", ground), ground).toBeGreaterThanOrEqual(
        4.5,
      );
  });
});
