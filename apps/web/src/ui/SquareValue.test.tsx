// Every React board's letters (design/solve/REBUS.md R20, R21, R24), as static markup: a rebus sets
// on the one ladder, tracked, and a single letter is exactly the glyph it always was. One table
// over the solve board, the finish bloom and the endgame's board; the TV's lifted word, which the
// ui folder cannot import, pins the same in LiftedWord.test.tsx.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Puzzle } from "../domain/types";
import { StageBoard } from "../endgame/StageBoard";
import { ContributionMosaic } from "./ContributionMosaic";
import { CrosswordGrid } from "./CrosswordGrid";
import { rebusFace } from "../grid/parts/rebusFace";

const noop = () => {};

/** Two squares, the value in the second: its corner is at x 36. */
const puzzle: Puzzle = {
  cols: 2,
  rows: 1,
  blocks: new Set(),
  numbers: new Map(),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

const BOARDS: readonly (readonly [string, (value: string) => ReactElement])[] =
  [
    [
      "the solve board",
      (value) => (
        <CrosswordGrid
          puzzle={puzzle}
          fills={new Map([[1, value]])}
          selection={null}
          presence={new Map()}
          flashes={new Map()}
          onCellClick={noop}
          onFlashEnd={noop}
        />
      ),
    ],
    [
      "the finish bloom",
      (value) => (
        <ContributionMosaic
          puzzle={puzzle}
          letters={new Map([[1, value]])}
          ownerMap={{}}
          roster={{}}
          behavior={{ kind: "static", state: "settled" }}
          ariaLabel="board"
        />
      ),
    ],
    [
      "the endgame's board",
      (value) => (
        <StageBoard
          puzzle={puzzle}
          log={null}
          letters={new Map([[1, value]])}
          colorOf={() => "gray"}
          dots={new Set()}
          interactive={false}
          label="board"
        />
      ),
    ],
  ];

const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]),
  );

/** The one text on the board that holds letters: its attributes and its lines. */
function drawn(html: string) {
  for (const m of html.matchAll(/<text([^>]*)>(.*?)<\/text>/g)) {
    const spans = [...m[2]!.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)];
    const lines = spans.length > 0 ? spans.map((s) => s[1]!) : [m[2]!];
    if (lines.join("") !== "") return { attrs: attrsOf(m[1]!), lines };
  }
  throw new Error("no letters drawn");
}

for (const [name, board] of BOARDS)
  describe(`R24 ${name}`, () => {
    const draw = (value: string) => drawn(renderToStaticMarkup(board(value)));

    it("a single letter is the 24-unit glyph on the 32 baseline, untracked", () => {
      for (const letter of ["A", "I", "W", "7"]) {
        const { attrs, lines } = draw(letter);
        expect(lines).toEqual([letter]);
        expect(attrs).toMatchObject({
          x: "54",
          y: "32",
          "font-size": "24",
          "text-anchor": "middle",
        });
        expect(attrs["letter-spacing"]).toBeUndefined();
      }
    });

    it("a rebus takes the ladder's lines, size and tracking", () => {
      for (const value of ["MOON", "WWWW", "HEART", "WATERMELON"]) {
        const face = rebusFace(value);
        const { attrs, lines } = draw(value);
        expect(lines, value).toEqual(face.lines);
        expect(Number(attrs["font-size"]), value).toBeCloseTo(face.size);
        expect(Number(attrs["y"]), value).toBeCloseTo(face.baselines[0]!);
        expect(Number(attrs["letter-spacing"]), value).toBeCloseTo(
          face.size * 0.03,
        );
      }
    });
  });
