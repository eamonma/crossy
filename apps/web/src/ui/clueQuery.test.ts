// Go to clue's search: a clue reference ("14a", "14 across", "14A", "14") names clues by number
// and direction, and anything else matches words from the clue's own text. Casing folds ASCII
// only (INV-1).
import { describe, expect, it } from "vitest";
import { clueWords, matchClue, parseClueRef } from "./clueQuery";
import type { Clue } from "../domain/types";

const words = clueWords();

const fourteenAcross: Clue = {
  number: 14,
  direction: "across",
  cells: [0, 1, 2],
  text: "River through Paris",
};
const fourteenDown: Clue = {
  number: 14,
  direction: "down",
  cells: [0, 15, 30],
  text: "Opposite of west",
};
const oneAcross: Clue = {
  number: 1,
  direction: "across",
  cells: [3, 4],
  text: "Café order",
};

describe("parseClueRef (INV-1)", () => {
  it("reads the short label, in either case", () => {
    expect(parseClueRef("14a", words)).toEqual({
      number: 14,
      direction: "across",
    });
    expect(parseClueRef("14A", words)).toEqual({
      number: 14,
      direction: "across",
    });
    expect(parseClueRef("14d", words)).toEqual({
      number: 14,
      direction: "down",
    });
  });

  it("reads the direction's name and a prefix of it, spaced or not", () => {
    expect(parseClueRef("14 across", words)).toEqual({
      number: 14,
      direction: "across",
    });
    expect(parseClueRef("14 Across", words)).toEqual({
      number: 14,
      direction: "across",
    });
    expect(parseClueRef("14acr", words)).toEqual({
      number: 14,
      direction: "across",
    });
    expect(parseClueRef("  14 down ", words)).toEqual({
      number: 14,
      direction: "down",
    });
  });

  it("reads a bare number as both directions", () => {
    expect(parseClueRef("14", words)).toEqual({ number: 14, direction: null });
  });

  it("is not a reference when the words are anything else", () => {
    expect(parseClueRef("river", words)).toBeNull();
    expect(parseClueRef("14 rivers", words)).toBeNull();
    expect(parseClueRef("", words)).toBeNull();
  });
});

describe("matchClue", () => {
  it("matches a reference by number and direction", () => {
    expect(matchClue(fourteenAcross, "14a", words)).toBe(true);
    expect(matchClue(fourteenDown, "14a", words)).toBe(false);
    expect(matchClue(fourteenAcross, "14 across", words)).toBe(true);
    expect(matchClue(fourteenAcross, "14A", words)).toBe(true);
    expect(matchClue(oneAcross, "14a", words)).toBe(false);
  });

  it("matches a bare number in both directions", () => {
    expect(matchClue(fourteenAcross, "14", words)).toBe(true);
    expect(matchClue(fourteenDown, "14", words)).toBe(true);
    expect(matchClue(oneAcross, "14", words)).toBe(false);
  });

  it("matches words from the clue's text, every word, in any order and case", () => {
    expect(matchClue(fourteenAcross, "paris", words)).toBe(true);
    expect(matchClue(fourteenAcross, "PARIS riv", words)).toBe(true);
    expect(matchClue(fourteenAcross, "paris west", words)).toBe(false);
    expect(matchClue(fourteenDown, "paris", words)).toBe(false);
  });

  it("folds ASCII only, so a non-ASCII letter matches itself and nothing else (INV-1)", () => {
    expect(matchClue(oneAcross, "café", words)).toBe(true);
    expect(matchClue(oneAcross, "CAFé", words)).toBe(true);
    expect(matchClue(oneAcross, "CAFÉ", words)).toBe(false);
  });
});
