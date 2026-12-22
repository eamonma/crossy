// A clue's spoken form is one whole message (copy/solve.yaml, copy-catalog.md §8): the clue list
// row speaks solve.speech.clue with solve.clueName as its label, the clue's text as the puzzle has
// it.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { MISSING_CLUE } from "./ClueText";
import { clueRowLabel } from "./clueLines";

describe("clueRowLabel", () => {
  it("speaks solve.speech.clue, labelled by solve.clueName", () => {
    const clue = { number: 6, direction: "across" as const, text: "Sprint" };
    expect(clueRowLabel(clue)).toBe(
      Copy.solve.speech.clue({
        label: Copy.solve.clueName({ number: 6, direction: "across" }),
        clue: "Sprint",
      }),
    );
  });

  it("passes the direction code through, so Down reads as Down", () => {
    const clue = { number: 47, direction: "down" as const, text: "Not off." };
    expect(clueRowLabel(clue)).toBe(
      Copy.solve.speech.clue({
        label: Copy.solve.clueName({ number: 47, direction: "down" }),
        clue: "Not off.",
      }),
    );
  });

  it("Y20: a row your clue names says so, straight after its name (SALIENCE.md)", () => {
    const clue = { number: 17, direction: "across" as const, text: "Ready?" };
    expect(clueRowLabel(clue, true)).toBe(
      Copy.solve.speech.linkedClue({
        label: Copy.solve.clueName({ number: 17, direction: "across" }),
        clue: "Ready?",
      }),
    );
    expect(clueRowLabel(clue, true)).toBe(
      "17 Across, named by your clue. Ready?",
    );
    expect(clueRowLabel(clue, false)).toBe(clueRowLabel(clue));
  });

  it("keeps the clue's text as authored, punctuation and all", () => {
    const clue = { number: 1, direction: "down" as const, text: "Wow!" };
    expect(clueRowLabel(clue).endsWith("Wow!")).toBe(true);
  });

  it("speaks the visible stand-in when a clue has no text", () => {
    const clue = { number: 3, direction: "across" as const };
    expect(clueRowLabel(clue)).toBe(
      Copy.solve.speech.clue({
        label: Copy.solve.clueName({ number: 3, direction: "across" }),
        clue: MISSING_CLUE,
      }),
    );
  });
});
