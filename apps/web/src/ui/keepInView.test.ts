import { describe, expect, it } from "vitest";
import { keepInView } from "./keepInView";

describe("the list that follows the chosen clue", () => {
  const view = 400;
  const row = (n: number, scroll: number) =>
    keepInView({ top: n * 28, height: 28, view, scroll });

  it("stays where it is while the clue and the next two are in view", () => {
    expect(row(3, 0)).toBe(0);
    expect(row(11, 0)).toBe(0);
  });
  it("shows the next two clues, going down the list one at a time", () => {
    let scroll = 0;
    for (let n = 0; n < 60; n++) {
      scroll = row(n, scroll);
      expect((n + 3) * 28).toBeLessThanOrEqual(scroll + view);
    }
  });
  it("shows the two before it, coming back up", () => {
    let scroll = 60 * 28 - view;
    for (let n = 59; n >= 0; n--) {
      scroll = row(n, scroll);
      expect(Math.max(0, n - 2) * 28).toBeGreaterThanOrEqual(scroll);
    }
  });
  it("holds the top of a clue taller than the list", () => {
    expect(keepInView({ top: 100, height: 500, view, scroll: 0 })).toBe(100);
  });
});
