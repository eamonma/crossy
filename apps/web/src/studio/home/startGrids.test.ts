// The grids a puzzle starts from, and the puzzle made with one.
import { derive, lettersOf, partnersOf, warnings } from "@crossy/studio";
import { describe, expect, it } from "vitest";
import { drawing } from "../contracts/fakes";
import { SIZES } from "./newPuzzle";
import type { NamedSize } from "./newPuzzle";
import { placed, startPuzzle } from "./startGrids";

const NAMED = Object.keys(SIZES) as NamedSize[];
const everyLength = NAMED.flatMap((size) =>
  Array.from({ length: SIZES[size] - 2 }, (_, i) => [size, i + 3] as const),
);

describe("the grids a puzzle starts from", () => {
  it.each(everyLength)(
    "%s has a sound one that holds a word of %i letters",
    (size, length) => {
      const word = "A".repeat(length);
      const document = startPuzzle(size, word);
      const side = SIZES[size];
      const { slices, entries } = derive(document);
      // The word is an entry of its own, from edge to edge.
      expect(entries.map((entry) => entry.letters)).toContain(word);
      const open = document.grid.squares.flatMap((square, i) =>
        square.kind === "open" ? [i] : [],
      );
      for (const entry of entries)
        expect(entry.squares.length).toBeGreaterThanOrEqual(3);
      for (const block of slices.pattern.blocks)
        for (const partner of partnersOf(
          { rows: side, cols: side },
          "rotational",
          block,
        ))
          expect(slices.pattern.blocks.has(partner)).toBe(true);
      // All in one piece.
      const reached = new Set([open[0]!]);
      for (const square of reached)
        for (const next of [
          square % side > 0 ? square - 1 : -1,
          square % side < side - 1 ? square + 1 : -1,
          square - side,
          square + side,
        ])
          if (document.grid.squares[next]?.kind === "open") reached.add(next);
      expect(reached.size).toBe(open.length);
      expect(entries.length).toBeLessThanOrEqual(
        { 5: 10, 15: 78, 21: 140 }[side],
      );
      expect(warnings(document)).toEqual([]);
    },
  );

  it("puts the word in, as a theme entry spelled as it was written", () => {
    const document = startPuzzle("daily", "  Goose chase ");
    expect(drawing(document).join("\n")).toContain("GOOSECHASE#");
    expect(document.answers["GOOSECHASE"]).toMatchObject({
      themeEntry: true,
      answer: "Goose chase",
    });
    expect(document.rules.symmetry).toBe("rotational");
  });

  it("starts from an open grid with no word, or one too short to be an entry", () => {
    for (const word of ["", "a", "ox"]) {
      const document = startPuzzle("mini", word);
      expect(drawing(document).join("")).not.toContain("#");
      expect(drawing(document).join("").replaceAll(".", "")).toBe(
        lettersOf(word),
      );
    }
  });

  it("shows the word in an open grid until there is a pattern to show", () => {
    const { mask, at } = placed("daily", "PIGEON", false);
    expect(mask.join("")).not.toContain("#");
    expect(at).toEqual({ row: 7, col: 4 });
    expect(placed("daily", "PIGEON", true).mask.join("")).toContain("#");
  });
});
