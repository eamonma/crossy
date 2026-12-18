// The titles prototype's reader for a title line (`?demo=titles`): a key under `endgame.title.`
// looked up in the copy catalog, each value formatted by its type (PROTOCOL.md section 12,
// `titles`). Written before say.ts. INV-6: the values are clues, spans and counts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sayClosing, sayTitle } from "./say";

describe("sayTitle reads a title line from the catalog", () => {
  it("writes a numeral under ten as a word and ten up in digits", () => {
    expect(
      sayTitle({
        key: "proofreader.line",
        args: { count: { count: 6 }, amount: { numeral: 6 } },
      }),
    ).toBe("For putting six wrong letters right in one pass.");
    expect(
      sayTitle({
        key: "sprinter.line",
        args: {
          count: { count: 14 },
          amount: { numeral: 14 },
          span: { duration: 28.4 },
        },
      }),
    ).toBe("For 14 squares in 28 seconds.");
  });

  it("writes a span in words and a clue by its number", () => {
    expect(
      sayTitle({
        key: "iceBreaker.line",
        args: {
          clue: { clue: { number: 48, direction: "across" } },
          span: { duration: 392.4 },
        },
      }),
    ).toBe(
      "For the right letter in 48 Across that ended seven minutes without one.",
    );
    expect(
      sayTitle({
        key: "blitz.line",
        args: { squares: { number: 186 }, span: { duration: 540 } },
      }),
    ).toBe("All 186 squares in nine minutes.");
  });

  it("says a name with no arguments", () => {
    expect(sayTitle({ key: "safecracker.name", args: {} })).toBe(
      "The safecracker",
    );
  });

  it("says nothing for a key or a value type this build does not know", () => {
    expect(sayTitle({ key: "unheardOf.name", args: {} })).toBeNull();
    expect(
      sayTitle({ key: "closer.line", args: { clue: { colour: 1 } } }),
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
          key: "secondWind.line",
          args: { span: { duration: seconds } },
        }),
      ).toBe(`We came back ${span} later and finished it.`);
      expect(
        sayTitle({
          key: "referee.line",
          args: {
            time: { time: seconds },
            count: { count: 3 },
            amount: { numeral: 3 },
          },
        }),
      ).toBe(`For calling a check ${span} in. It caught three wrong squares.`);
    },
  );

  it("says a moment on the solve clock in prose", () => {
    expect(
      sayTitle({
        key: "cavalry.line",
        args: {
          time: { time: 720 },
          count: { count: 23 },
          amount: { numeral: 23 },
        },
      }),
    ).toBe("For turning up 12 minutes in and solving 23 squares.");
  });
});

describe("the reveal's closing line", () => {
  it("closes a shared solve with the room's line and a solo with the solver's", () => {
    expect(sayClosing(false)).toBe("We solved it.");
    expect(sayClosing(true)).toBe("You solved it.");
  });
});
