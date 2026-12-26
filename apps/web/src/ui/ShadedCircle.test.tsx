// A shaded circle (DESIGN.md section 7: a render variant of circles) on the solve board and the
// endgame's board, as static markup: a soft wash over the square's ground and under its number,
// ring and letter, whatever state the square is in. The contrast floors hold in every palette and
// mode the app offers; values resolve from TOKENS.md, as boardContrast.test.ts does.
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../scripts/ds-theme";
import type { Puzzle } from "../domain/types";
import { StageBoard } from "../endgame/StageBoard";
import { contrastRatio as cr } from "./checkVote/voteView";
import { CrosswordGrid } from "./CrosswordGrid";
import type { PresenceEntry } from "./CrosswordGrid";
import { IDENTITY_ROSTER } from "./identityRoster";
import { SHADE_ALPHA } from "../grid/parts/ShadedCircle";
import { PALETTES, PALETTE_MODES } from "./themeModel";

const noop = () => {};

const plain: Puzzle = {
  cols: 4,
  rows: 1,
  blocks: new Set([3]),
  numbers: new Map([[0, 1]]),
  circles: new Set([1]),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

/** Three across and a black square: a shaded square, a ringed one, and a shade on the black. */
const puzzle: Puzzle = { ...plain, shadedCircles: new Set([0, 3]) };

const ann: PresenceEntry = {
  userId: "ann",
  initial: "A",
  avatarUrl: null,
  color: "teal",
  ink: "white",
  direction: "across",
};

const grid = (props: Partial<Parameters<typeof CrosswordGrid>[0]> = {}) => (
  <CrosswordGrid
    puzzle={puzzle}
    fills={new Map([[0, "A"]])}
    selection={null}
    presence={new Map()}
    flashes={new Map()}
    onCellClick={noop}
    onFlashEnd={noop}
    {...props}
  />
);

/** The tags of the board, in paint order. */
const tags = (board: ReactElement): string[] =>
  renderToStaticMarkup(board).match(/<(?!\/)[^>]*>/g) ?? [];
const shades = (all: string[]) => all.filter((t) => t.includes("data-shaded"));
const at = (all: string[], part: string): number =>
  all.findIndex((t) => t.includes(part));

describe("a shaded circle on the solve board", () => {
  it("is a filled circle in the number's ink, on its square alone, never on a black one", () => {
    const all = shades(tags(grid()));
    expect(all).toHaveLength(1);
    expect(all[0]).toContain('data-shaded="0"');
    expect(all[0]).toContain('fill="var(--clue-number)"');
    expect(all[0]).toContain(`fill-opacity="${SHADE_ALPHA}"`);
    expect(all[0]).toContain('cx="18" cy="18"');
  });

  it("a ringed circle stays a ring", () => {
    const rings = tags(grid()).filter((t) =>
      t.includes('stroke="var(--circle)"'),
    );
    expect(rings).toHaveLength(1);
    expect(rings[0]).toContain('fill="none"');
  });

  for (const [state, props, ground] of [
    ["at rest", {}, "--cell-default"],
    [
      "under the cursor",
      { selection: { cell: 0, direction: "across" } },
      "--cell-current",
    ],
    [
      "in the active word",
      { selection: { cell: 1, direction: "across" } },
      "--cell-word",
    ],
    [
      "marked wrong by a check",
      { puzzle: { ...puzzle, wrong: new Set([0]) } },
      "--cell-wrong",
    ],
    ["cross-referenced", { xref: new Set([0]) }, "--cell-xref"],
    [
      "with a friend on it",
      { presence: new Map([[0, [ann]]]) },
      "--cell-teammate",
    ],
    ["holding a pencil letter", { pencil: new Set([0]) }, "--cell-default"],
  ] as const)
    it(`shows ${state}, over the ground and under the number and letter`, () => {
      const all = tags(grid(props));
      const shade = at(all, "data-shaded");
      expect(all.slice(0, shade).join("")).toContain(ground);
      expect(shade).toBeGreaterThan(at(all, "cell-ground"));
      expect(shade).toBeLessThan(at(all, 'fill="var(--clue-number)">'));
      expect(shade).toBeLessThan(at(all, "cell-letter"));
    });

  it("a puzzle with none draws none", () => {
    expect(shades(tags(grid({ puzzle: plain })))).toEqual([]);
  });
});

describe("a shaded circle on the endgame's board", () => {
  it("lies over the owner's wash and under the typist's ring, the number and the letter", () => {
    const all = tags(
      <StageBoard
        puzzle={puzzle}
        log={null}
        letters={new Map([[0, "A"]])}
        colorOf={() => "teal"}
        dots={new Set()}
        interactive={false}
        label="board"
      />,
    );
    expect(shades(all)).toHaveLength(1);
    const shade = at(all, 'data-shaded="0"');
    expect(shade).toBeGreaterThan(at(all, 'data-wash="0"'));
    expect(shade).toBeLessThan(at(all, 'data-ring="0"'));
    expect(shade).toBeLessThan(at(all, 'var(--clue-number)">'));
    expect(shade).toBeLessThan(at(all, 'data-letter="0"'));
  });
});

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

/** `top` at `alpha` over an opaque `under`, composited in sRGB. */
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

for (const palette of PALETTES)
  for (const mode of PALETTE_MODES[palette])
    describe(`${palette} ${mode}: a shaded circle reads, and so does its letter`, () => {
      const scope = scopeOf(decls, mode, palette);
      const hex = (name: string): string => {
        const value = scope.get(name) ?? "";
        const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
        if (ref !== undefined) return hex(ref);
        expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
        return value;
      };
      const coat = Number(scope.get("--teammate-coat"));
      const grounds = new Map<string, string>([
        ...["default", "word", "wrong", "xref", "current"].map(
          (role) => [role, hex(`--cell-${role}`)] as const,
        ),
        ...IDENTITY_ROSTER.map(
          (slot) =>
            [
              `friend ${slot.name}`,
              over(slot[mode].toLowerCase(), coat, hex("--cell-teammate")),
            ] as const,
        ),
      ]);
      const shaded = (ground: string) =>
        over(hex("--clue-number"), SHADE_ALPHA, ground);

      it("a letter keeps 4.5:1 on it, and 4:1 under the cursor", () => {
        for (const [name, ground] of grounds)
          expect(
            cr(hex("--letter"), shaded(ground)),
            name,
          ).toBeGreaterThanOrEqual(name === "current" ? 4 : 4.5);
      });

      it("the shade is a felt step off every ground, 1.15:1 or better", () => {
        for (const [name, ground] of grounds)
          expect(cr(shaded(ground), ground), name).toBeGreaterThanOrEqual(1.15);
      });
    });
