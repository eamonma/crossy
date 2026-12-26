// Crossy pink lets a theme carry a hue, and holds the rest of "people are the only colour"
// (apps/ios/DESIGN.md section 1): a player's colour stays the loudest thing on the board and
// stays distinct from the pink, and the gold still reads. tokenContrast and boardContrast hold
// pink to every floor the default look has; this suite measures what pink adds, against the
// Studio look as the baseline, in both modes.
//
// Distance is OKLab's Euclidean distance (the perceptual one; WCAG luminance cannot see hue),
// and loudness is OKLCH chroma. Coats composite in sRGB, as color-mix does.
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

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));
type Mode = "light" | "dark";
type Palette = "studio" | "pink";
const MODES: Mode[] = ["light", "dark"];

function hex(palette: Palette, mode: Mode, name: string): string {
  const scope = scopeOf(decls, mode, palette);
  let value = scope.get(name);
  for (let ref; (ref = /^var\((--[\w-]+)\)$/.exec(value ?? "")?.[1]);)
    value = scope.get(ref);
  if (value === undefined || !/^#[0-9a-f]{6}$/.test(value))
    throw new Error(
      `${palette} ${mode} ${name} is not an opaque hex: ${value}`,
    );
  return value;
}

function oklab(h: string): [number, number, number] {
  const lin = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const [r, g, b] = lin;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const distance = (x: string, y: string): number => {
  const [a, b] = [oklab(x), oklab(y)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
const chroma = (x: string): number => Math.hypot(oklab(x)[1], oklab(x)[2]);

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

const paper = (p: Palette, mode: Mode) => hex(p, mode, "--cell-default");
const ground = (p: Palette, mode: Mode) => hex(p, mode, "--color-background");
const player = (mode: Mode) =>
  IDENTITY_ROSTER.map((slot) => ({
    name: slot.name,
    colour: slot[mode].toLowerCase(),
  }));

describe("Crossy pink: player colours stay the loudest thing on the board", () => {
  for (const mode of MODES)
    it(`${mode}: every roster colour is more vivid than the pink paper and the pink ground`, () => {
      for (const { name, colour } of player(mode)) {
        expect(chroma(colour), `${name} vs paper`).toBeGreaterThan(
          chroma(paper("pink", mode)),
        );
        expect(chroma(colour), `${name} vs ground`).toBeGreaterThan(
          chroma(ground("pink", mode)),
        );
      }
    });

  it("the pink stays a ground: no pink paper, ground or panel passes OKLCH chroma 0.05", () => {
    for (const mode of MODES)
      for (const name of [
        "--cell-default",
        "--color-background",
        "--color-panel",
        "--color-fill-quiet",
        "--color-border",
      ])
        expect(chroma(hex("pink", mode, name)), `${mode} ${name}`).toBeLessThan(
          0.05,
        );
  });
});

describe("Crossy pink: player colours stay distinct from the paper's pink, pink and plum included", () => {
  for (const mode of MODES)
    it(`${mode}: every roster colour keeps 90% of its distance from the paper`, () => {
      for (const { name, colour } of player(mode))
        expect(
          distance(colour, paper("pink", mode)),
          `${mode} ${name}`,
        ).toBeGreaterThanOrEqual(0.9 * distance(colour, paper("studio", mode)));
    });

  it("dark: a friend's coat keeps 90% of its distance from the square", () => {
    const coat = Number(scopeOf(decls, "dark", "pink").get("--teammate-coat"));
    for (const { name, colour } of player("dark")) {
      const pink = paper("pink", "dark");
      const studio = paper("studio", "dark");
      expect(
        distance(over(colour, coat, pink), pink),
        name,
      ).toBeGreaterThanOrEqual(
        0.9 * distance(over(colour, coat, studio), studio),
      );
    }
  });

  it("light: a roster arrow that clears 3:1 on the Studio paper clears it on pink, and none loses more than 5%", () => {
    for (const { name, colour } of player("light")) {
      const studio = contrastRatio(colour, paper("studio", "light"));
      const pink = contrastRatio(colour, paper("pink", "light"));
      if (studio >= 3) expect(pink, name).toBeGreaterThanOrEqual(3);
      expect(pink, name).toBeGreaterThanOrEqual(0.95 * studio);
    }
  });
});

describe("Crossy pink: the gold still reads", () => {
  for (const mode of MODES) {
    it(`${mode}: the gold cursor keeps 95% of its distance from the paper`, () => {
      expect(
        distance(hex("pink", mode, "--cell-current"), paper("pink", mode)),
      ).toBeGreaterThanOrEqual(
        0.95 *
          distance(
            hex("studio", mode, "--cell-current"),
            paper("studio", mode),
          ),
      );
    });

    it(`${mode}: the gold primary stands off the pink ground at 3:1 or better (WCAG 1.4.11)`, () => {
      for (const fill of ["--color-solid", "--color-solid-hover"])
        expect(
          contrastRatio(hex("pink", mode, fill), ground("pink", mode)),
          fill,
        ).toBeGreaterThanOrEqual(3);
    });
  }
});

describe("Crossy pink: the board's marks still read on the blush paper", () => {
  it("light: your word, the check coat, a cross-reference and a teammate's square keep 80% of their distance from the paper", () => {
    for (const mark of [
      "--cell-word",
      "--cell-wrong",
      "--cell-xref",
      "--cell-teammate",
    ])
      expect(
        distance(hex("pink", "light", mark), paper("pink", "light")),
        mark,
      ).toBeGreaterThanOrEqual(
        0.8 * distance(hex("studio", "light", mark), paper("studio", "light")),
      );
  });
});
