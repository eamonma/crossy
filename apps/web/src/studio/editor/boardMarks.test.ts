import { describe, expect, it, vi } from "vitest";
import { openPuzzle } from "../board/openPuzzle.test-util";
import { fakeAutofill } from "../contracts/fakes";
import type { SurveyState } from "../contracts";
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
});
