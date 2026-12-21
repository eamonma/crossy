// A rebus square on the board (design/solve/REBUS.md R7, R20 to R23), as static markup: the type
// ladder sets its letters, two lines from five, and the square being composed draws the entry's
// letters in place of its value, outlined.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CrosswordGrid } from "./CrosswordGrid";
import type { PresenceEntry } from "./CrosswordGrid";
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
  fills: [number, string][],
  extra: {
    rebus?: { cell: number; letters: string } | null;
    presence?: ReadonlyMap<number, readonly PresenceEntry[]>;
    pencil?: ReadonlySet<number>;
  } = {},
): string {
  return renderToStaticMarkup(
    <CrosswordGrid
      puzzle={puzzle}
      fills={new Map(fills)}
      selection={{ cell: 2, direction: "across" }}
      presence={extra.presence ?? new Map()}
      flashes={new Map()}
      onCellClick={() => {}}
      onFlashEnd={() => {}}
      rebus={extra.rebus ?? null}
      pencil={extra.pencil ?? new Set()}
    />,
  );
}

const lettersOf = (html: string, cell: number): string[] => {
  const group = html.match(
    new RegExp(`<text[^>]*data-letters="${cell}"[^>]*>(.*?)</text>`),
  );
  if (group === null) return [];
  return [...group[1]!.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(
    (m) => m[1]!,
  );
};

describe("R20 the board sets a rebus square on the ladder", () => {
  it("a single letter keeps its glyph at 24 units", () => {
    const html = render([[0, "A"]]);
    expect(lettersOf(html, 0)).toEqual(["A"]);
    expect(html).toMatch(/data-letters="0"[^>]*font-size="24"/);
  });

  it("three letters stay on one line, smaller", () => {
    const html = render([[0, "CAT"]]);
    expect(lettersOf(html, 0)).toEqual(["CAT"]);
    expect(html).toMatch(/data-letters="0"[^>]*font-size="14"/);
  });

  it("five letters break onto two lines", () => {
    expect(lettersOf(render([[0, "HEART"]]), 0)).toEqual(["HEA", "RT"]);
  });

  it("ten letters break five over five", () => {
    expect(lettersOf(render([[0, "ABCDEFGHIJ"]]), 0)).toEqual([
      "ABCDE",
      "FGHIJ",
    ]);
  });

  it("R23 a pencil rebus keeps the ladder and turns graphite", () => {
    const html = render([[0, "HEART"]], { pencil: new Set([0]) });
    expect(html).toMatch(/data-letters="0"[^>]*fill="var\(--letter-pencil\)"/);
  });
});

describe("R7 the square being composed previews the entry, outlined", () => {
  it("draws the entry's letters in place of the square's value", () => {
    const html = render([[1, "X"]], { rebus: { cell: 1, letters: "HEART" } });
    expect(lettersOf(html, 1)).toEqual(["HEA", "RT"]);
    expect(html).toContain('data-rebus-square="1"');
  });

  it("an empty entry draws an empty square, outlined", () => {
    const html = render([[1, "X"]], { rebus: { cell: 1, letters: "" } });
    expect(lettersOf(html, 1)).toEqual([]);
    expect(html).toContain('data-rebus-square="1"');
  });
});
