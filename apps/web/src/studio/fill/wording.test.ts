import type {
  BuildResult,
  FillResult,
  Place,
  SuggestedFix,
} from "@crossy/fill";
import { describe, expect, test } from "vitest";
import { buildText, endingText, fixText, troubleText } from "./wording";

const down: Place = { dir: "down", row: 0, col: 3 };
const across: Place = { dir: "across", row: 4, col: 0 };
const nameEntry = (p: Place) => (p.dir === "down" ? "51 Down" : "14 Across");
const result = (more: Partial<FillResult>): FillResult => ({
  type: "result",
  requestId: "r",
  ending: "filled",
  squares: [],
  filled: 61,
  entries: 78,
  trouble: null,
  hardest: [],
  ms: 0,
  ...more,
});

describe("autofill's endings", () => {
  test("filled", () => {
    const squares = Array.from({ length: 34 }, (_, i) => [i, "A"] as const);
    expect(endingText(result({ squares }), nameEntry, true)).toBe(
      "Autofill filled 34 squares. Accept the words you want to keep.",
    );
    expect(endingText(result({}), nameEntry, false)).toBe(
      "There are no empty squares to fill.",
    );
  });

  test("ran out of time never says it can't be filled", () => {
    expect(
      endingText(result({ ending: "ranOutOfTime" }), nameEntry, false),
    ).toBe("Autofill ran out of time with 61 of 78 entries filled.");
  });

  test("cannot be filled names what is wrong when it is one entry, and the grid when it is not", () => {
    const say = (trouble: FillResult["trouble"]) =>
      endingText(
        result({ ending: "cannotBeFilled", trouble }),
        nameEntry,
        false,
      );
    expect(say({ kind: "noWords", entry: down, letters: "??TL?N" })).toBe(
      "51 Down can’t be filled. No word matches ??TL?N. Change a letter in 51 Down.",
    );
    expect(say({ kind: "tried", entry: down })).toBe(
      "This grid can’t be filled. Every entry has words that fit, but they don’t work together.",
    );
  });

  test("a repeated word names the entry that is stuck, then the one that has it", () => {
    expect(
      troubleText(
        { kind: "repeated", entries: [across, down], word: "OREO" },
        nameEntry,
      ),
    ).toBe(
      "OREO is the only word that fits 51 Down, and 14 Across is already OREO. Change a letter in one of them.",
    );
  });
});

describe("a build that found no grid", () => {
  const say = (more: Partial<BuildResult>) =>
    buildText(
      {
        type: "result",
        requestId: "",
        symmetry: "quarterTurn",
        ending: "cannotBeFilled",
        pattern: null,
        places: null,
        arrangements: 0,
        patterns: 0,
        ms: 1,
        ...more,
      },
      false,
    );

  test("names the symmetry that will not hold the theme entries, and one that will", () => {
    expect(say({ fitsWith: "leftRight" })).toBe(
      "No grid of this size with quarter-turn symmetry can hold these theme entries. These theme entries fit with left-right symmetry.",
    );
    expect(say({ ending: "ranOutOfTime", fitsWith: "rotational" })).toBe(
      "No grid with quarter-turn symmetry was found. These theme entries fit with half-turn symmetry.",
    );
  });

  test("with no symmetry to offer, says what else to change", () => {
    expect(say({})).toBe(
      "No grid of this size with quarter-turn symmetry can hold these theme entries. Remove a theme entry, or try a larger grid.",
    );
    expect(say({ symmetry: "none" })).toBe(
      "No grid of this size can hold these theme entries. Remove a theme entry, or try a larger grid.",
    );
    expect(say({ ending: "ranOutOfTime" })).toBe(
      "No grid was found in time. Try again, or remove a theme entry.",
    );
  });
});

describe("a build round letters that are in the grid, that found none", () => {
  const say = (more: Partial<BuildResult>) =>
    buildText(
      {
        type: "result",
        requestId: "",
        symmetry: "rotational",
        ending: "cannotBeFilled",
        pattern: null,
        places: null,
        arrangements: 0,
        patterns: 0,
        ms: 1,
        fixed: 9,
        ...more,
      },
      false,
    );

  test("says that the letters are in the way when they are, and never that they went anywhere", () => {
    expect(say({ blockedBy: "fixedSquares" })).toBe(
      "No grid with half-turn symmetry was found that keeps the letters in this grid. Clear a theme entry or other letters, then build again.",
    );
    expect(say({ blockedBy: "fixedSquares", fitsWith: "none" })).toBe(
      "No grid with half-turn symmetry was found that keeps the letters in this grid. The letters fit in a grid with no symmetry.",
    );
    expect(say({ blockedBy: "fixedSquares", symmetry: "none" })).toBe(
      "No grid was found that keeps the letters in this grid. Clear a theme entry or other letters, then build again.",
    );
  });

  test("names the black squares when they are enough", () => {
    expect(say({ blockedBy: "blackSquares" })).toBe(
      "No grid with half-turn symmetry can keep the black squares in this grid. Remove a black square or clear a theme entry, then build again.",
    );
  });

  test("does not blame the letters alone when theme entries have still to go in", () => {
    expect(say({})).toBe(
      "No grid with half-turn symmetry was found that holds every theme entry and keeps the letters in this grid. Remove a theme entry or clear some letters, then build again.",
    );
  });

  test("says that time ran out", () => {
    expect(say({ ending: "ranOutOfTime" })).toBe(
      "No grid that keeps the letters in this grid was found in time. Try again, or clear some letters.",
    );
  });
});

describe("a suggested fix", () => {
  const fix: SuggestedFix = {
    change: "clearEntry",
    squares: [1, 2],
    entry: across,
    word: "TEMPO",
    minScore: null,
    frees: down,
    wordsThatFit: 12,
    works: "notSure",
  };
  const say = (more: Partial<SuggestedFix>) =>
    fixText({ ...fix, ...more }, nameEntry, () => "Q");

  test("says the grid can be filled only when that was found", () => {
    expect(say({})).toBe("Clear TEMPO. 12 words would then fit 51 Down.");
    expect(say({ works: "yes" })).toBe(
      "Clear TEMPO. The grid can then be filled.",
    );
  });

  test("every kind of change has words", () => {
    expect(say({ change: "clearSquare", squares: [4], wordsThatFit: 1 })).toBe(
      "Clear the Q in 14 Across. 1 word would then fit 51 Down.",
    );
    expect(
      say({ change: "lowerMinScore", minScore: 50, works: "yes" }),
    ).toContain("Lower the minimum score to 50.");
    expect(say({ change: "addBlackSquares", frees: null })).toBe(
      "Add 2 black squares, one of them in 14 Across.",
    );
  });
});
