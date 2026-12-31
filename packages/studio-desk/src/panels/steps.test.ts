// What each step has left, and which one comes first. A count is one number for one list a maker can
// open, and Review's is all that stops the puzzle being published.
import { describe, expect, it } from "vitest";
import { derive } from "@crossy/studio";
import type { StudioDocument } from "../contracts";
import { drawn } from "../testing";
import { findingsOf } from "./findings";
import { firstStep, stepsLeft } from "./steps";
import type { StepsLeft } from "./steps";

const answer = (over: object = {}) => ({ clues: [], ...over });
const clued = (text: string, accepted = true) =>
  answer({
    clues: [{ id: text, parts: [{ t: text }], origin: "typed", accepted }],
    final: accepted ? text : undefined,
  });
const puzzle = (
  rows: readonly string[],
  answers: object = {},
  title = "Pets",
): StudioDocument => {
  const document = drawn(rows);
  return {
    ...document,
    answers: answers as StudioDocument["answers"],
    meta: { ...document.meta, title },
  };
};
const left = (document: StudioDocument): StepsLeft => {
  const view = derive(document);
  return stepsLeft(document, view, findingsOf(document, view));
};
/** CAT over ORE over WED: six entries, every one with a clue. */
const WORDS = ["CAT", "ORE", "WED", "COW", "ARE", "TED"];
const DONE = Object.fromEntries(WORDS.map((word) => [word, clued(word)]));
const SQUARE = ["CAT", "ORE", "WED"];

describe("what a step has left", () => {
  it("is the whole job on a new puzzle: its theme entries, every entry twice, and all that is in the way", () => {
    const answers = {
      LIGHTHOUSE: answer({ themeEntry: true }),
      SEAGLASS: answer({ themeEntry: true }),
      BEACH: answer({ revealer: true }),
    };
    const rows = Array.from({ length: 15 }, () => ".".repeat(15));
    expect(left(puzzle(rows, answers, ""))).toEqual({
      theme: 3,
      fill: 30,
      clues: 30,
      // Its empty squares and its title. No entry is filled, so none is short of a clue yet.
      review: 2,
    });
  });

  it("is nothing at all on a finished one", () => {
    expect(left(puzzle(SQUARE, DONE))).toEqual({
      theme: null,
      fill: 0,
      clues: 0,
      review: 0,
    });
  });

  it("Theme: theme entries with no place yet, and no count for a puzzle without any", () => {
    const answers = {
      CAT: { ...clued("CAT"), themeEntry: true },
      MOUSE: answer({ themeEntry: true }),
      // A clue whose answer went. It is no theme entry.
      DOG: clued("DOG"),
    };
    expect(left(puzzle(SQUARE, answers)).theme).toBe(1);
    const { MOUSE, ...placed } = answers;
    void MOUSE;
    expect(left(puzzle(SQUARE, placed)).theme).toBe(0);
    expect(left(puzzle(SQUARE, { DOG: answers.DOG })).theme).toBeNull();
  });

  it("Fill: an entry with an empty square, or with a letter nobody accepted, once each", () => {
    expect(left(puzzle(["CAT", "O..", "WED"], DONE)).fill).toBe(3);
    const document = puzzle(SQUARE, DONE);
    const squares = document.grid.squares.map((square, i) =>
      i < 2 ? { ...square, suggested: true as const } : square,
    ) as StudioDocument["grid"]["squares"];
    // CAT, and the two entries down through its first two letters.
    const grid = { ...document.grid, squares };
    expect(left({ ...document, grid }).fill).toBe(3);
  });

  it("Clues: an entry with no clue, filled or not", () => {
    const { CAT, ...rest } = DONE;
    void CAT;
    expect(left(puzzle(SQUARE, rest)).clues).toBe(1);
    expect(left(puzzle(["CAT", "O..", "WED"], DONE)).clues).toBe(3);
  });

  it("Review: everything that stops publishing, once each, as its panel lists them", () => {
    expect(left(puzzle(SQUARE, DONE, "")).review).toBe(1);
    // Empty squares, entries with no clue, and the title: what the other steps count is here too.
    expect(left(puzzle(["CAT", "O..", "WED"], {}, "")).review).toBe(3);
    // A clue brought in and not accepted.
    const suggested = { ...DONE, CAT: clued("CAT", false) };
    expect(left(puzzle(SQUARE, suggested))).toMatchObject({
      clues: 0,
      review: 1,
    });
  });

  it("Review: no warning is in the way, so none is counted", () => {
    const waiting = {
      ...DONE,
      MOUSE: answer({ themeEntry: true, required: true }),
    };
    const document = puzzle(SQUARE, waiting);
    expect(findingsOf(document, derive(document)).warnings).toHaveLength(1);
    expect(left(document)).toMatchObject({ theme: 1, review: 0 });
  });

  it("Review: an empty square in no entry, which no list of entries can show", () => {
    const rows = ["CAT##", "ORE##", "WED#."];
    expect(left(puzzle(rows, DONE))).toMatchObject({ fill: 0, review: 1 });
  });

  it("Review is never nothing while an error would stop publishing", () => {
    for (const rows of [
      SQUARE,
      ["CAT", "O..", "WED"],
      ["CAT##", "ORE##", "WED#."],
      ["CAT##", "ORE##", "WED#X"],
      ["###", "#.#", "###"],
    ])
      for (const answers of [{}, DONE])
        for (const title of ["", "Pets"]) {
          const document = puzzle(rows, answers, title);
          const { errors } = findingsOf(document, derive(document));
          expect(left(document).review).toBe(errors.length);
        }
  });
});

describe("the step a puzzle opens on", () => {
  const count = (over: Partial<StepsLeft>): StepsLeft => ({
    theme: 0,
    fill: 0,
    clues: 0,
    review: 0,
    ...over,
  });
  const begun = { filledSquares: 1 };
  it("is the first with something left, and Review when nothing is", () => {
    expect(
      firstStep(count({ theme: 1, fill: 9, clues: 9, review: 9 }), begun),
    ).toBe("theme");
    expect(firstStep(count({ theme: null, fill: 1, clues: 9 }), begun)).toBe(
      "fill",
    );
    expect(firstStep(count({ clues: 2, review: 1 }), begun)).toBe("clues");
    expect(firstStep(count({ review: 1 }), begun)).toBe("review");
    expect(firstStep(count({}), begun)).toBe("review");
  });

  it("is Theme while the grid has no letter, with theme entries or without", () => {
    const opensOn = (rows: readonly string[], answers: object = {}) => {
      const document = puzzle(rows, answers);
      return firstStep(left(document), derive(document).numbers);
    };
    expect(opensOn(["...", "...", "..."])).toBe("theme");
    expect(opensOn(["..#", "...", "#.."])).toBe("theme");
    expect(opensOn(["C..", "...", "..."])).toBe("fill");
    expect(opensOn(SQUARE)).toBe("clues");
  });
});
