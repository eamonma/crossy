// Contrast floors computed from the TOKENS.md values, in every look (each palette, light and dark). tokens.test.ts holds
// the graph sound; this suite holds the colours legible. Each pair is one the kitchen sink
// measured failing: the destructive button's label on its own tint (rest and hover), the
// focus ring, border-strong as the only boundary of an input, and success-text.
//
// The surfaces are the ones each job sits on. A control sits on the page, a panel, the
// feature panel or the quiet fill (the kitchen sink's control surfaces). Text sits on those
// and on the gold fills, and success-text also on its own badge face (badge.tsx, green-3).
import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../scripts/ds-theme";
import { contrastRatio } from "./ui/checkVote/voteView";
import { IDENTITY_ROSTER } from "./ui/identityRoster";
import { HAND_SHARE } from "./ui/roomHands";
import { PALETTES, PALETTE_MODES, type Palette } from "./ui/themeModel";

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

// A look is a palette in a mode: every palette in each mode it offers (themeModel.ts's
// PALETTE_MODES). Every floor below holds in all of them.
type Theme = "light" | "dark";
type Look = `${Palette} ${Theme}`;
const LOOKS: Look[] = PALETTES.flatMap((palette) =>
  PALETTE_MODES[palette].map((mode): Look => `${palette} ${mode}`),
);
const scopes = Object.fromEntries(
  LOOKS.map((look) => {
    const [palette, mode] = look.split(" ") as [Palette, Theme];
    return [look, scopeOf(decls, mode, palette)];
  }),
) as Record<Look, Map<string, string>>;
const modeOf = (look: Look): Theme => look.split(" ")[1] as Theme;

/** A custom property resolved to its #rrggbb in a look, chasing var() chains. */
function hex(look: Look, name: string): string {
  const value = scopes[look].get(name);
  if (value === undefined) throw new Error(`${name} is not declared`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (ref !== undefined) return hex(look, ref);
  expect(value, `${look} ${name} is an opaque hex colour`).toMatch(
    /^#[0-9a-f]{6}$/,
  );
  return value;
}

const role = (look: Look, name: string) => hex(look, `--color-${name}`);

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
/** Everything a control can stand on: the surfaces, the fill of a chosen or a waiting thing, the track of a
 * segmented control, and the clue rail's own rows. */
const RING_SURFACES = [
  ...TEXT_SURFACES,
  "fill-waiting",
  "sand-4",
  "amber-3",
  "amber-5",
];

describe("token contrast: an invitation reads on its own ground (WCAG 1.4.3)", () => {
  for (const look of LOOKS)
    it(look, () => {
      for (const text of ["text", "text-muted"])
        expect(
          contrastRatio(role(look, text), role(look, "fill-waiting")),
          `${look} ${text} on fill-waiting`,
        ).toBeGreaterThanOrEqual(4.5);
    });
});

describe("token contrast: the destructive button's label clears 4.5:1 on its own tint (WCAG 1.4.3)", () => {
  // button.tsx: bg-destructive/10 hover:bg-destructive/20, dark:bg-destructive/20
  // dark:hover:bg-destructive/30, text-destructive.
  const tint = {
    light: { rest: 0.1, hover: 0.2 },
    dark: { rest: 0.2, hover: 0.3 },
  };
  for (const look of LOOKS)
    for (const state of ["rest", "hover"] as const)
      it(`${look}, ${state}`, () => {
        const label = hex(look, "--destructive");
        for (const surface of CONTROL_SURFACES) {
          const face = over(
            label,
            tint[modeOf(look)][state],
            role(look, surface),
          );
          expect(
            contrastRatio(label, face),
            `${look} ${state} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });
});

describe("token contrast: the focus ring clears 3:1 against every surface it is drawn on (WCAG 1.4.11, 2.4.13)", () => {
  for (const look of LOOKS)
    it(look, () => {
      for (const surface of RING_SURFACES)
        expect(
          contrastRatio(role(look, "focus-ring"), role(look, surface)),
          `${look} focus-ring on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
    });
});

describe("token contrast: border-strong, an input's only boundary, clears 3:1 (WCAG 1.4.11)", () => {
  for (const look of LOOKS)
    it(look, () => {
      for (const surface of CONTROL_SURFACES)
        expect(
          contrastRatio(role(look, "border-strong"), role(look, surface)),
          `${look} border-strong on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
      // The shadcn Input draws border-input, an alias of border-strong.
      expect(hex(look, "--input")).toBe(role(look, "border-strong"));
    });
});

describe("token contrast: success-text clears 4.5:1 on every surface it sits on (WCAG 1.4.3)", () => {
  for (const look of LOOKS)
    it(look, () => {
      for (const surface of TEXT_SURFACES)
        expect(
          contrastRatio(role(look, "success-text"), role(look, surface)),
          `${look} success-text on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      // The success badge: bg-green-3 text-success-text.
      expect(
        contrastRatio(role(look, "success-text"), role(look, "green-3")),
        `${look} success-text on the success badge`,
      ).toBeGreaterThanOrEqual(4.5);
    });
});

// border-strong is darkened for one job: a control boundary at 3:1. A frame, rule or hover
// tint drawn with it reads as a hard grey outline, so those use `border`. A new use lands
// here deliberately, with the control it bounds.
describe("border-strong is reserved for control boundaries", () => {
  const CONTROL_USES: Record<string, number> = {
    "styles.css": 1, // .field: the input's inset outline
    "ui/Home.tsx": 1, // the room card's hover border
    "reactions/Keycap.tsx": 1, // the keycap outline
    "studio/look/look.css": 3, // a slider's thumb, twice, and a paint to pick
    "studio/look/panels/PatternParts.tsx": 1, // a color to press, which can be as pale as the panel
    "plan/plan.css": 1, // a plan's squares: a puzzle to open, or an outline that is a place's only edge
    "slop/slop.css": 2, // the words' field, and the hover border of the card on home
    // The Studio: the lines that resize panels, a hidden panel's chip.
    "studio/studio.css": 3,
    "studio/clues/ClueField.tsx": 1, // the clue field's outline
    "studio/motion/replay/RunLine.tsx": 2, // a replay's slider: its played part and its marks
  };
  const root = fileURLToPath(new URL(".", import.meta.url));

  it("only the listed control sites name it (the shadcn Input reaches it through --input)", () => {
    const found: Record<string, number> = {};
    for (const entry of readdirSync(root, { recursive: true })) {
      const file = String(entry).split(sep).join("/");
      if (!/\.(tsx?|css)$/.test(file)) continue;
      if (/\.test\.tsx?$/.test(file) || file === "tokens.generated.css")
        continue;
      const count = (
        readFileSync(join(root, file), "utf8").match(/border-strong/g) ?? []
      ).length;
      if (count > 0) found[file] = count;
    }
    expect(found).toEqual(CONTROL_USES);
  });
});

// D33: a pencil letter is graphite, softer than ink and never faint. It holds 3:1 on the open
// square, the active word and the check coat in every look. The cursor coat is exempt by owner
// ruling (brand.md, 2026-12-15); it is reported, not floored.
describe("token contrast: pencil graphite clears 3:1 on the open, word and check coats, and reads softer than ink (D33)", () => {
  for (const look of LOOKS)
    it(look, () => {
      const graphite = hex(look, "--letter-pencil");
      for (const coat of ["--cell-default", "--cell-word", "--cell-wrong"])
        expect(
          contrastRatio(graphite, hex(look, coat)),
          `${look} letter-pencil on ${coat}`,
        ).toBeGreaterThanOrEqual(3);
      const open = hex(look, "--cell-default");
      expect(
        contrastRatio(graphite, open),
        `${look} graphite reads softer than ink`,
      ).toBeLessThan(contrastRatio(hex(look, "--letter"), open) / 2);
    });
});

describe("token contrast: a friend's handwriting stands on its square in every color there is (D54, WCAG 1.4.11)", () => {
  for (const look of LOOKS)
    it(look, () => {
      for (const slot of IDENTITY_ROSTER) {
        // friendsInk's own mix.
        const ink = over(slot[modeOf(look)], HAND_SHARE, hex(look, "--letter"));
        expect(
          contrastRatio(ink, hex(look, "--cell-default")),
          `${look} ${slot.name}`,
        ).toBeGreaterThanOrEqual(3);
      }
    });
});
