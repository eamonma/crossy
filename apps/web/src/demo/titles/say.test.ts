// The titles prototype's reader for a title line (`?demo=titles`): a key under `endgame.title.`
// looked up in the copy catalog, each value formatted by its type (PROTOCOL.md section 12,
// `titles`). Written before say.ts. INV-6: the values are regions, clues, spans and counts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sayClosing, sayTitle } from "./say";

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
    ).toBe("They fixed three wrong letters in 23 Down.");
    expect(
      sayTitle({
        key: "credit.tookRegion",
        args: { count: { count: 17 }, amount: { numeral: 17 } },
      }),
    ).toBe("They solved 17 squares there.");
  });

  it("writes a span in words and keeps a room title's digits", () => {
    expect(
      sayTitle({
        key: "credit.brokeQuiet",
        args: {
          clue: { clue: { number: 48, direction: "across" } },
          span: { duration: 92.4 },
        },
      }),
    ).toBe(
      "Nobody typed for two minutes. Then they got a letter right in 48 Across.",
    );
    expect(
      sayTitle({
        key: "room.backIn",
        args: { squares: { number: 10 }, count: { count: 9 } },
      }),
    ).toBe("10 Squares Back in 9 Seconds");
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

const { cases } = JSON.parse(
  readFileSync(
    new URL(
      "../../../../../vectors/endgame/titles/durations.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { cases: { seconds: number; unit: string; amount: number }[] };

describe("title durations and solve moments", () => {
  it.each(cases)(
    "says $seconds seconds in prose",
    ({ seconds, unit, amount }) => {
      const words = [
        "zero",
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
        "nine",
      ];
      const span =
        unit === "underSecond"
          ? "under a second"
          : `${words[amount] ?? amount} ${unit}${amount === 1 ? "" : "s"}`;
      expect(
        sayTitle({
          key: "room.intermissionDetail",
          args: { span: { duration: seconds } },
        }),
      ).toBe(`We took a break for ${span}.`);
      expect(
        sayTitle({
          key: "credit.calledCheck",
          args: {
            time: { time: seconds },
            count: { count: 3 },
            amount: { numeral: 3 },
          },
        }),
      ).toBe(
        `They asked for a check ${span} in. It caught three wrong squares.`,
      );
    },
  );

  it("keeps both moments of the hunt in order", () => {
    expect(
      sayTitle({
        key: "room.huntDetail",
        args: { full: { time: 1862 }, done: { time: 2059 } },
      }),
    ).toBe(
      "We filled the grid 31 minutes in. We got the last letter right 34 minutes in.",
    );
  });
});

describe("the reveal's closing line", () => {
  it("closes a shared solve with the room's line and a solo with the solver's", () => {
    expect(sayClosing(false)).toBe("We solved it.");
    expect(sayClosing(true)).toBe("You solved it.");
  });
});
