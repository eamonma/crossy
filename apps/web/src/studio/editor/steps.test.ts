// What each step has left, and which one comes first. A count is one number for one list a maker can
// open, so nothing is counted twice, and nothing that stops publishing is counted nowhere.
import { describe, expect, it } from "vitest";
import { derive } from "@crossy/studio";
import type { StudioDocument } from "../contracts";
import { drawn } from "../contracts/fakes";
import { findingsOf } from "../panels/findings";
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
const left = (document: StudioDocument, clues = 0): StepsLeft => {
  const view = derive(document);
  return stepsLeft(document, view, { ...findingsOf(document, view), clues });
};
/** The same once the maker has ignored every warning. */
const errorsLeft = (document: StudioDocument): StepsLeft => {
  const view = derive(document);
  const { errors } = findingsOf(document, view);
  return stepsLeft(document, view, { errors, warnings: [], clues: 0 });
};
/** CAT over ORE over WED: six entries, every one with a clue. */
const WORDS = ["CAT", "ORE", "WED", "COW", "ARE", "TED"];
const DONE = Object.fromEntries(WORDS.map((word) => [word, clued(word)]));
const SQUARE = ["CAT", "ORE", "WED"];

describe("what a step has left", () => {
  it("is the whole job on a new puzzle: its theme entries, every entry twice, and a title", () => {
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
      review: 1,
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

  it("Review: what no other step counts", () => {
    expect(left(puzzle(SQUARE, DONE, "")).review).toBe(1);
    // A clue brought in and not accepted is there, and its errors stop publishing.
    const suggested = { ...DONE, CAT: clued("CAT", false) };
    expect(left(puzzle(SQUARE, suggested))).toMatchObject({
      clues: 0,
      review: 1,
    });
    // A theme entry that has to be in the grid is a warning too. Theme has it.
    const waiting = {
      ...DONE,
      MOUSE: answer({ themeEntry: true, required: true }),
    };
    expect(left(puzzle(SQUARE, waiting))).toMatchObject({
      theme: 1,
      review: 0,
    });
  });

  it("Review: an empty square in no entry, which no list of entries can show", () => {
    const rows = ["CAT##", "ORE##", "WED#."];
    expect(errorsLeft(puzzle(rows, DONE))).toMatchObject({
      fill: 0,
      review: 1,
    });
  });

  it("Review: clues with warnings are one thing, however many there are", () => {
    // They are one row in Errors and warnings, and Clues has what is still to be written.
    expect(left(puzzle(SQUARE, DONE), 4)).toEqual({
      theme: null,
      fill: 0,
      clues: 0,
      review: 1,
    });
    expect(left(puzzle(SQUARE, DONE, ""), 1).review).toBe(2);
  });

  it("is never nothing in every step while an error would stop publishing", () => {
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
          const all = Object.values(errorsLeft(document) as object);
          if (errors.length > 0)
            expect(Math.max(...(all as number[]))).toBeGreaterThan(0);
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
  it("is the first with something left, and Review when nothing is", () => {
    expect(firstStep(count({ theme: 1, fill: 9, clues: 9, review: 9 }))).toBe(
      "theme",
    );
    expect(firstStep(count({ theme: null, fill: 1, clues: 9 }))).toBe("fill");
    expect(firstStep(count({ clues: 2, review: 1 }))).toBe("clues");
    expect(firstStep(count({ review: 1 }))).toBe("review");
    expect(firstStep(count({}))).toBe("review");
  });
});
