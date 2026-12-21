// The grid's pencil rendering (D33), as static markup: a pencil letter is graphite in the same
// face, size and place as ink, never a tint, italic or box; pencil mode underlines the current
// square in graphite.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CrosswordGrid } from "./CrosswordGrid";
import type { Puzzle } from "../domain/types";

const puzzle: Puzzle = {
  cols: 3,
  rows: 1,
  blocks: new Set(),
  numbers: new Map([[0, 1]]),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

function render(
  props: { pencil?: ReadonlySet<number>; pencilMode?: boolean } = {},
): string {
  return renderToStaticMarkup(
    <CrosswordGrid
      puzzle={puzzle}
      fills={
        new Map([
          [0, "A"],
          [1, "B"],
        ])
      }
      selection={{ cell: 2, direction: "across" }}
      presence={new Map()}
      flashes={new Map()}
      onCellClick={() => {}}
      onFlashEnd={() => {}}
      {...props}
    />,
  );
}

/** The <text> element that draws one letter (its one line rides a tspan, REBUS.md R20). */
function letter(html: string, value: string): string {
  const match = new RegExp(
    `<text[^>]*>(?:<tspan[^>]*>)?${value}(?:</tspan>)?</text>`,
  ).exec(html);
  if (match === null) throw new Error(`no letter ${value}`);
  return match[0];
}

describe("pencil letters render in graphite, otherwise exactly as ink (D33)", () => {
  it("a pencil letter takes graphite; its ink neighbour keeps the ink colour", () => {
    const html = render({ pencil: new Set([1]) });
    expect(letter(html, "A")).toContain('fill="var(--letter)"');
    expect(letter(html, "B")).toContain('fill="var(--letter-pencil)"');
  });

  it("only the colour moves: same position and size, no italic, no tint on the square", () => {
    const ink = letter(render(), "B");
    const pencil = letter(render({ pencil: new Set([1]) }), "B");
    expect(pencil.replace("var(--letter-pencil)", "var(--letter)")).toBe(ink);
    expect(pencil).not.toContain("italic");
  });

  it("pencil mode underlines the current square in graphite, and only while on", () => {
    expect(render({ pencilMode: true })).toContain('data-pencil-underline="2"');
    expect(render({ pencilMode: true })).toMatch(
      /data-pencil-underline="2"[^>]*fill="var\(--letter-pencil\)"|fill="var\(--letter-pencil\)"[^>]*data-pencil-underline="2"/,
    );
    expect(render()).not.toContain("data-pencil-underline");
  });
});
