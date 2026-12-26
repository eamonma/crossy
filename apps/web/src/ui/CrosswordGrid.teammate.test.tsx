// A friend's square wears their own colour (the Moonlight board, owner 2026-12-15): gold is the
// lamp on your selected square, so a teammate's square is no longer one house gold. The coat is
// their colour at --teammate-coat over --cell-teammate; where the coat is 0 (the light theme) the
// square is --cell-teammate as before. boardContrast.test.ts holds the dark coat's floors.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CrosswordGrid } from "./CrosswordGrid";
import type { PresenceEntry } from "./CrosswordGrid";
import type { Puzzle } from "../domain/types";

const PUZZLE: Puzzle = {
  cols: 3,
  rows: 3,
  blocks: new Set([4]),
  numbers: new Map(),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

const friend = (color: string): PresenceEntry => ({
  userId: "p1",
  initial: "A",
  avatarUrl: null,
  color,
  ink: "var(--cell-block)",
  direction: "across",
});

function rects(presence: Map<number, PresenceEntry[]>, selectionCell = 0) {
  const html = renderToStaticMarkup(
    <CrosswordGrid
      puzzle={PUZZLE}
      selection={{ cell: selectionCell, direction: "across" }}
      fills={new Map()}
      presence={presence}
      flashes={new Map()}
      onCellClick={() => {}}
      onFlashEnd={() => {}}
    />,
  );
  return [...html.matchAll(/<rect [^>]*>/g)].map((m) => m[0]);
}

describe("CrosswordGrid: a friend's square takes a coat of their own colour (ID-6)", () => {
  it("paints the friend's colour at --teammate-coat over --cell-teammate", () => {
    const cells = rects(new Map([[8, [friend("#16C2A5")]]]));
    const square = cells[8]!;
    expect(square).toContain('fill="var(--cell-teammate)"');
    expect(square).toContain(
      "color-mix(in srgb, #16C2A5 calc(var(--teammate-coat) * 100%), var(--cell-teammate))",
    );
  });

  it("two friends in two squares wear two colours", () => {
    const cells = rects(
      new Map([
        [6, [friend("#C0A8FF")]],
        [8, [friend("#16C2A5")]],
      ]),
    );
    expect(cells[6]).toContain("#C0A8FF calc(");
    expect(cells[8]).toContain("#16C2A5 calc(");
  });

  it("leaves every other square to its role's token", () => {
    const cells = rects(new Map([[8, [friend("#16C2A5")]]]));
    // Square 1 is in your word, 7 is plain paper: no coat on either.
    expect(cells[1]).toContain('fill="var(--cell-word)"');
    expect(cells[7]).toContain('fill="var(--cell-default)"');
    for (const cell of [0, 1, 7])
      expect(cells[cell]).not.toContain("color-mix");
  });

  it("a friend inside your word keeps your word's paint: the mark you own wins", () => {
    const cells = rects(new Map([[2, [friend("#16C2A5")]]]));
    expect(cells[2]).toContain('fill="var(--cell-word)"');
    expect(cells[2]).not.toContain("color-mix");
  });
});
