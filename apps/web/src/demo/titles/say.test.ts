// The titles prototype's reader for a title line (`?demo=titles`): a key under `endgame.title.`
// looked up in the copy catalog, each value formatted by its type (PROTOCOL.md section 12,
// `titles`). Written before say.ts. INV-6: the values are regions, clues, spans and counts.
import { describe, expect, it } from "vitest";
import { sayTitle } from "./say";

describe("sayTitle reads a title line from the catalog", () => {
  it("passes a region to the name's select", () => {
    expect(
      sayTitle({
        key: "name.tookRegion.a",
        args: { region: { region: "southeast" } },
      }),
    ).toBe("Mayor of the southeast");
  });

  it("writes a numeral under ten as a word and ten up in digits", () => {
    expect(
      sayTitle({
        key: "credit.fixedIn",
        args: {
          count: { count: 3 },
          amount: { numeral: 3 },
          clue: { clue: { number: 23, direction: "down" } },
        },
      }),
    ).toBe("Fixed three wrong squares in 23 Down.");
    expect(
      sayTitle({
        key: "credit.tookRegion",
        args: { count: { count: 17 }, amount: { numeral: 17 } },
      }),
    ).toBe("Solved 17 squares there.");
  });

  it("formats a span as clock digits and keeps a room title's digits", () => {
    expect(
      sayTitle({
        key: "credit.brokeQuiet",
        args: {
          clue: { clue: { number: 48, direction: "across" } },
          span: { duration: 92.4 },
        },
      }),
    ).toBe("Broke open 48 Across after 1:32 of quiet.");
    expect(
      sayTitle({
        key: "room.backIn",
        args: { squares: { number: 10 }, count: { count: 9 } },
      }),
    ).toBe("10 Back in 9 Seconds");
  });

  it("says a name with no arguments", () => {
    expect(sayTitle({ key: "name.lastSquare.b", args: {} })).toBe(
      "The last word",
    );
  });

  it("says nothing for a key or a value type this build does not know", () => {
    expect(sayTitle({ key: "name.unheardOf.a", args: {} })).toBeNull();
    expect(
      sayTitle({ key: "credit.lastSquare", args: { clue: { colour: 1 } } }),
    ).toBeNull();
  });
});
