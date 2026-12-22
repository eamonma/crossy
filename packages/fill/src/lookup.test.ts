import { describe, expect, test } from "vitest";
import { shippedList } from "../scripts/shippedList";
import { Lexicon } from "./lexicon";
import { findWords, scoresOf } from "./lookup";
import type { WordsRequest } from "./types";

const lex = Lexicon.fromEntries(
  [
    ["CAT", 60],
    ["COT", 90],
    ["CUT", 90],
    ["CAST", 80],
    ["CARROT", 90],
    ["DOG", 50],
  ],
  new Set(["CUT"]),
);
const ask = (pattern: string, more: Partial<WordsRequest> = {}) => {
  const { total, words } = findWords(lex, {
    requestId: "r",
    pattern,
    minScore: 50,
    excluded: [],
    limit: 10,
    ...more,
  });
  return [total, words.map(({ word }) => word).join(" ")];
};

describe("findWords", () => {
  test("a ? is any one letter, and the best score comes first", () => {
    expect(ask("C?T")).toEqual([2, "COT CAT"]);
    expect(ask("???")).toEqual([3, "COT CAT DOG"]);
    expect(ask("DOG")).toEqual([1, "DOG"]);
    expect(ask("X??")).toEqual([0, ""]);
  });

  test("a * is any number of letters, none too, and shorter words come first", () => {
    expect(ask("C*T")).toEqual([4, "COT CARROT CAST CAT"]);
    expect(ask("CA*T")).toEqual([3, "CARROT CAST CAT"]);
    expect(ask("*R?T*")).toEqual([1, "CARROT"]);
    expect(ask("*")[0]).toBe(5);
    expect(ask("CAT*")).toEqual([1, "CAT"]);
  });

  test("leaves out low scores, excluded words and crude ones, unless they are allowed", () => {
    expect(ask("???", { minScore: 60 })).toEqual([2, "COT CAT"]);
    expect(ask("C?T", { excluded: ["COT"] })).toEqual([1, "CAT"]);
    expect(ask("C?T", { crude: true })).toEqual([3, "COT CUT CAT"]);
  });

  test("counts them all however few it gives", () => {
    expect(ask("C*", { limit: 1 })).toEqual([4, "COT"]);
  });

  test("refuses what is not a pattern", () => {
    expect(() => ask("c?t")).toThrow();
    expect(() => ask("")).toThrow();
  });

  test("the whole shipped list takes a moment, not a wait", () => {
    const { lexicon } = shippedList();
    const from = performance.now();
    const found = findWords(lexicon, {
      requestId: "r",
      pattern: "*A*E*",
      minScore: 50,
      excluded: [],
      limit: 60,
    });
    expect(found.total).toBeGreaterThan(50_000);
    expect(performance.now() - from).toBeLessThan(1000);
  });
});

test("scoresOf: a word's score, or null when the list lacks it", () => {
  expect(scoresOf(lex, ["CAT", "ZEBRA", "CUT"])).toEqual([60, null, 90]);
});
