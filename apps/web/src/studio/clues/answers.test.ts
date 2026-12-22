import { describe, expect, it } from "vitest";
import { buildDefinition } from "../definitions/meaning";
import {
  canBeFinal,
  clueState,
  offeredClue,
  readWrittenForm,
  shownClue,
  wordLengths,
  writtenForm,
} from "./answers";
import { clueOf, entriesOf } from "./testGrid";

describe("the clue an entry shows", () => {
  const first = clueOf("One who is up early");
  const second = clueOf("Worm catcher");
  const suggested = clueOf("From somewhere else", {
    source: "clueBook",
    accepted: false,
  });

  it("is the final one, else the first written", () => {
    expect(shownClue({ clues: [first, second], final: second.id })).toBe(
      second,
    );
    expect(shownClue({ clues: [clueOf(""), first, second] })).toBe(first);
    expect(shownClue({ clues: [] })).toBeNull();
  });

  it("is the maker's own before one they have not accepted", () => {
    expect(shownClue({ clues: [suggested, first] })).toBe(first);
    expect(clueState("ABC", { clues: [suggested] }, 0)).toBe("suggested");
  });

  it("INV-S12: is never final while it is not accepted", () => {
    expect(canBeFinal(suggested)).toBe(false);
    expect(canBeFinal(clueOf(" "))).toBe(false);
    expect(canBeFinal(first)).toBe(true);
  });

  it("has one state, so the counts add up", () => {
    const record = { clues: [first], final: first.id };
    expect(clueState(null, undefined, 0)).toBe("notFilled");
    expect(clueState("ABC", undefined, 0)).toBe("noClue");
    expect(clueState("ABC", record, 0)).toBe("final");
    expect(clueState("ABC", record, 2)).toBe("warning");
    expect(clueState("ABC", { clues: [first] }, 0)).toBe("draft");
  });
});

describe("a clue whose answer changed", () => {
  const old = clueOf("They tap in boredom");
  const answers = { TOES: { clues: [old], final: old.id } };
  const entry = (offers: string[]) => ({
    ...entriesOf(["TOEA", "####"], answers)[0]!,
    offers,
  });

  it("INV-S2: is offered back and never moved", () => {
    expect(offeredClue(answers, entry(["TOES"]))).toEqual({
      letters: "TOES",
      clue: old,
    });
    expect(offeredClue(answers, entry([]))).toBeNull();
  });

  it("is not offered once the entry has a clue of its own", () => {
    const both = { ...answers, TOEA: { clues: [clueOf("New")] } };
    expect(offeredClue(both, entry(["TOES"]))).toBeNull();
  });
});

describe("how an answer is written", () => {
  const definition = buildDefinition("ICECREAM", { o: { r: "ice-cream" } });

  it("takes the maker's form first, then the word list's, then a dictionary's", () => {
    const record = { clues: [], answer: "ice cream" };
    const all = { record, wordList: "Ice Cream", definition };
    expect(writtenForm("ICECREAM", all)?.from).toBe("maker");
    expect(writtenForm("ICECREAM", { ...all, record: undefined })?.text).toBe(
      "Ice Cream",
    );
    expect(writtenForm("ICECREAM", { definition })?.from).toBe("dictionary");
  });

  it("says when it is a guess, and when nobody knows", () => {
    const guess = buildDefinition("LOSTPOWER", { r: "lost power" });
    expect(writtenForm("LOSTPOWER", { definition: guess })).toEqual({
      text: "lost power",
      words: ["LOST", "POWER"],
      from: "guess",
    });
    expect(writtenForm("TAROT", { definition: null })).toBeNull();
  });

  it("INV-S14: passes over a form that does not spell the letters", () => {
    const record = { clues: [], answer: "nice cream" };
    expect(writtenForm("ICECREAM", { record, definition })?.from).toBe(
      "dictionary",
    );
    expect(readWrittenForm("ICECREAM", "nice cream")).toEqual({ ok: false });
    expect(readWrittenForm("ICECREAM", " Ice   cream ")).toEqual({
      ok: true,
      answer: "Ice cream",
    });
    // Kept as the document keeps it: in ASCII (INV-1).
    expect(readWrittenForm("CAFE", "Café")).toEqual({
      ok: true,
      answer: "Cafe",
    });
    expect(readWrittenForm("ICECREAM", " ")).toEqual({
      ok: true,
      answer: null,
    });
  });

  it("counts the letters of each word", () => {
    expect(wordLengths(writtenForm("ICECREAM", { definition }))).toEqual([
      3, 5,
    ]);
    const one = writtenForm("TAROT", {
      record: { clues: [], answer: "tarot" },
    });
    expect(wordLengths(one)).toBeNull();
  });
});
