import { describe, expect, it, vi } from "vitest";
import { openPuzzle } from "../board/openPuzzle.test-util";
import { fakeAutofill } from "../contracts/fakes";
import type { SurveyState } from "../contracts";
import { createSource } from "../../grid/source";
import { findingsOf, nameOfWarning } from "../panels/findings";
import { createIgnoredWarnings } from "../storage/ignoredWarnings";
import { boardMarks } from "./boardMarks";

const surveyed = (
  studio: ReturnType<typeof openPuzzle>,
  behind = false,
): SurveyState => {
  const { view } = studio.read();
  return {
    status: "ready",
    behind,
    view,
    survey: {
      requestId: "s",
      entries: view.entries.map(({ dir, row, col, squares }, i) => ({
        place: { dir, row, col },
        squares,
        wordsThatFit: i,
        remaining: null,
        only: null,
      })),
      letters: Array.from({ length: 4 }, () => 0b111),
      fillable: "no",
      stuck: null,
      trouble: null,
    },
  };
};

describe("the marks on the board", () => {
  it("follow the survey, and are the same marks while nothing in them changed", () => {
    const studio = openPuzzle(["..", ".."]);
    const autofill = fakeAutofill();
    const marks = boardMarks(studio, autofill);
    const told = vi.fn();
    marks.subscribe(told);
    expect(marks.read().errors.size).toBe(0);
    autofill.survey.set(surveyed(studio));
    expect(told).toHaveBeenCalledTimes(1);
    const found = marks.read();
    expect([...found.errors]).toEqual([0, 1]);
    expect(found.counts.get(2)).toBe(3);
    autofill.survey.set(surveyed(studio, true));
    expect(marks.read()).toBe(found);
  });

  it("lose the count of a square that is filled, at once", () => {
    const studio = openPuzzle(["..", ".."]);
    const autofill = fakeAutofill();
    const marks = boardMarks(studio, autofill);
    const before = surveyed(studio);
    autofill.survey.set(before);
    studio.run({ type: "fill", squares: [2], values: ["A"] });
    autofill.survey.set({ ...before, behind: true } as SurveyState);
    expect(marks.read().counts.has(2)).toBe(false);
  });

  it("are not drawn over black squares the survey has not seen", () => {
    const studio = openPuzzle(["..", ".."]);
    const autofill = fakeAutofill();
    const marks = boardMarks(studio, autofill);
    const before = surveyed(studio);
    studio.run({ type: "addBlock", squares: [0] });
    autofill.survey.set({ ...before, behind: true } as SurveyState);
    expect(marks.read().errors.size).toBe(0);
  });

  it("in Review are the panel's own: errors, what is to finish, and warnings", () => {
    const studio = openPuzzle(["CAT", "...", "CAT"]);
    const autofill = fakeAutofill();
    autofill.survey.set(surveyed(studio));
    const open = createSource(false);
    const ignored = createIgnoredWarnings(null);
    const marks = boardMarks(studio, autofill, { open, ignored });
    const told = vi.fn();
    marks.subscribe(told);
    expect(marks.read().counts.size).toBeGreaterThan(0);

    open.set(true);
    expect(told).toHaveBeenCalled();
    const { errors, wrong, unfinished, warnings, counts } = marks.read();
    // Which words fit is the Fill step's to say.
    expect([errors.size, counts.size]).toEqual([0, 0]);
    expect(wrong?.size).toBe(0);
    // Empty squares, and where CAT needs its clue.
    expect([...unfinished!].sort((a, b) => a - b)).toEqual([0, 3, 4, 5, 6]);
    // CAT is there twice: a dot where each starts.
    expect([...warnings]).toEqual([0, 6]);
    expect(marks.read()).toBe(marks.read());

    const [repeated] = findingsOf(
      studio.read().document,
      studio.read().view,
    ).warnings;
    ignored.set(studio.read().id, nameOfWarning(repeated!), true);
    expect(marks.read().warnings.size).toBe(0);

    open.set(false);
    expect(marks.read().unfinished).toBeUndefined();
    expect(marks.read().counts.size).toBeGreaterThan(0);
  });

  it("mark every square of an entry with an error", () => {
    const studio = openPuzzle(["CAT", "ORE", "WED"]);
    const cat = studio.read().view.entries[0]!;
    const { dir, row, col } = cat;
    studio.run({
      type: "addClue",
      letters: "CAT",
      clue: {
        id: "c",
        parts: [{ t: "See " }, { ref: { dir, row: 9, col: 9 } }],
        source: "maker",
      },
      at: { dir, row, col },
    });
    const marks = boardMarks(studio, fakeAutofill(), {
      open: createSource(true),
      ignored: createIgnoredWarnings(null),
    });
    expect([...marks.read().wrong!]).toEqual([0, 1, 2]);
  });
});
