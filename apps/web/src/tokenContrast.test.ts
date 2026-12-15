// Contrast floors computed from the TOKENS.md values, in both themes. tokens.test.ts holds
// the graph sound; this suite holds the colours legible. Each pair is one the kitchen sink
// measured failing: the destructive button's label on its own tint (rest and hover), the
// focus ring, border-strong as the only boundary of an input, and success-text.
//
// The surfaces are the ones each job sits on. A control sits on the page, a panel, the
// feature panel or the quiet fill (the kitchen sink's control surfaces). Text sits on those
// and on the gold fills, and success-text also on its own badge face (badge.tsx, green-3).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOKENS_PATH, declarations, parseTokens } from "../scripts/ds-theme";
import { contrastRatio } from "./ui/checkVote/voteView";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

type Theme = "light" | "dark";
const THEMES: Theme[] = ["light", "dark"];
const light = new Map([...decls.theme, ...decls.root]);
const scopes: Record<Theme, Map<string, string>> = {
  light,
  dark: new Map([...light, ...decls.dark]),
};

/** A custom property resolved to its #rrggbb in a theme, chasing var() chains. */
function hex(theme: Theme, name: string): string {
  const value = scopes[theme].get(name);
  if (value === undefined) throw new Error(`${name} is not declared`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (ref !== undefined) return hex(theme, ref);
  expect(value, `${theme} ${name} is an opaque hex colour`).toMatch(
    /^#[0-9a-f]{6}$/,
  );
  return value;
}

const role = (theme: Theme, name: string) => hex(theme, `--color-${name}`);

/** `top` at `alpha` over an opaque `under`, the way Tailwind's `bg-x/10` composites. */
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

const CONTROL_SURFACES = ["background", "panel", "panel-feature", "fill-quiet"];
const TEXT_SURFACES = [...CONTROL_SURFACES, "fill-gold", "fill-gold-strong"];

describe("token contrast: the destructive button's label clears 4.5:1 on its own tint (WCAG 1.4.3)", () => {
  // button.tsx: bg-destructive/10 hover:bg-destructive/20, dark:bg-destructive/20
  // dark:hover:bg-destructive/30, text-destructive.
  const tint = {
    light: { rest: 0.1, hover: 0.2 },
    dark: { rest: 0.2, hover: 0.3 },
  };
  for (const theme of THEMES)
    for (const state of ["rest", "hover"] as const)
      it(`${theme}, ${state}`, () => {
        const label = hex(theme, "--destructive");
        for (const surface of CONTROL_SURFACES) {
          const face = over(label, tint[theme][state], role(theme, surface));
          expect(
            contrastRatio(label, face),
            `${theme} ${state} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });
});

describe("token contrast: the focus ring clears 3:1 against every surface it is drawn on (WCAG 1.4.11, 2.4.13)", () => {
  for (const theme of THEMES)
    it(theme, () => {
      for (const surface of CONTROL_SURFACES)
        expect(
          contrastRatio(role(theme, "focus-ring"), role(theme, surface)),
          `${theme} focus-ring on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
    });
});

describe("token contrast: border-strong, an input's only boundary, clears 3:1 (WCAG 1.4.11)", () => {
  for (const theme of THEMES)
    it(theme, () => {
      for (const surface of CONTROL_SURFACES)
        expect(
          contrastRatio(role(theme, "border-strong"), role(theme, surface)),
          `${theme} border-strong on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
      // The shadcn Input draws border-input, an alias of border-strong.
      expect(hex(theme, "--input")).toBe(role(theme, "border-strong"));
    });
});

describe("token contrast: success-text clears 4.5:1 on every surface it sits on (WCAG 1.4.3)", () => {
  for (const theme of THEMES)
    it(theme, () => {
      for (const surface of TEXT_SURFACES)
        expect(
          contrastRatio(role(theme, "success-text"), role(theme, surface)),
          `${theme} success-text on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      // The success badge: bg-green-3 text-success-text.
      expect(
        contrastRatio(role(theme, "success-text"), role(theme, "green-3")),
        `${theme} success-text on the success badge`,
      ).toBeGreaterThanOrEqual(4.5);
    });
});
