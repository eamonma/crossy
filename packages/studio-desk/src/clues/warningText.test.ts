import { describe, expect, it } from "vitest";
import { entriesOf } from "@crossy/clues/testing";
import { warningTarget, warningText } from "./warningText";

const entries = entriesOf(["STAR", "TOES", "ODDS", "ARMS"]);

describe("a warning in words", () => {
  it("names the entries and the word", () => {
    const repeated = {
      code: "repeatedWord",
      word: "deck",
      entries: [1, 2],
      crosses: false,
    } as const;
    expect(warningText({ ...repeated, entries: [1, 2] }, entries)).toBe(
      "5 Across and 6 Across also use “deck” in their clues.",
    );
    expect(
      warningText({ ...repeated, entries: [4], crosses: true }, entries),
    ).toBe("1 Down also uses “deck” in its clue, and crosses this entry.");
  });

  it("cuts a long list short", () => {
    expect(
      warningText({ code: "sameClue", entries: [1, 2, 3, 4, 5] }, entries),
    ).toBe("5 Across, 6 Across, 7 Across, and 2 more have the same clue.");
  });

  it("asks for credit only for Wiktionary's text", () => {
    const copied = {
      code: "copiesDefinition",
      count: 4,
      words: "a long thin piece",
    } as const;
    expect(warningText({ ...copied, source: "wiktionary" }, entries)).toContain(
      "CC BY-SA",
    );
    expect(warningText({ ...copied, source: "wordnet" }, entries)).toBe(
      "4 words in a row match the definition: “a long thin piece”.",
    );
  });

  it("goes to the other entry", () => {
    expect(warningTarget({ code: "sameClue", entries: [3] })).toBe(3);
    expect(warningTarget({ code: "referenceSelf" })).toBeNull();
  });
});
