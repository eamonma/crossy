import { describe, expect, it } from "vitest";
import { NEW_WORK } from "@crossy/slop";
import type { Board, Reading, Work } from "@crossy/slop";
import { patternOf, shownOf, stateAt } from "./shown";

const READING: Reading = {
  verdict: "make",
  names: [],
  title: "Field Work",
  idea: "Everything here has mud on its boots.",
  turned: null,
  words: [{ written: "scarecrow", letters: "SCARECROW" }],
  leftOut: [],
};
const ROWS = Array.from({ length: 9 }, (_, r) =>
  r === 4 ? "###ECO###" : "BANG#AGEE",
);
const board = (...letters: string[]): Board =>
  ({
    rows: ROWS,
    theme: [],
    entries: letters.map((one) => ({ letters: one })),
  }) as unknown as Board;
const work = (reading: Partial<Reading>, more: Partial<Work> = {}): Work => ({
  ...NEW_WORK,
  reading: { ...READING, ...reading },
  ...more,
});

describe("INV-6: what people may read of a puzzle being made", () => {
  it("nothing until the words are read and passed", () => {
    const nothing = { checked: false, title: null, idea: null, mask: null };
    expect(shownOf(NEW_WORK, 9)).toMatchObject(nothing);
    for (const verdict of ["refuse", "nothing", null] as const)
      expect(
        shownOf(work({ verdict }, { board: board("BANG") }), 9),
      ).toMatchObject(nothing);
  });

  it("the lines, and the pattern once it is settled", () => {
    expect(shownOf(work({}), 9)).toEqual({
      checked: true,
      names_someone: false,
      title: "Field Work",
      idea: "Everything here has mud on its boots.",
      turned: null,
      mask: null,
    });
    const { mask } = shownOf(work({}, { board: board("BANG", "ECO") }), 9);
    expect(mask).toHaveLength(9);
    expect(mask!.join("")).toMatch(/^[.#]+$/);
    expect(mask![4]).toBe("###...###");
  });

  it("no line that gives an answer away, whether of the theme or anywhere on the board", () => {
    const title = "The Scarecrow's Day";
    expect(shownOf(work({ title }), 9).title).toBeNull();
    expect(shownOf(work({ idea: title }), 9).idea).toBeNull();
    expect(
      shownOf(work({ verdict: "turn", turned: title }), 9).turned,
    ).toBeNull();
    expect(
      shownOf(work({ title: "Go Bang" }, { board: board("BANG") }), 9).title,
    ).toBeNull();
    // Of three letters or fewer, any line has one.
    expect(
      shownOf(work({ title: "Go Bat" }, { board: board("BAT") }), 9).title,
    ).toBe("Go Bat");
  });

  it("no line that says a name the words are kept for", () => {
    const names = ["Bernadette Oyelaran"];
    for (const title of ["Oh, Bernadette", "The Oyelaran Files"])
      expect(shownOf(work({ names, title }), 9)).toMatchObject({
        names_someone: true,
        title: null,
      });
  });

  it("no pattern with anything but black squares in it, or of another size", () => {
    expect(patternOf(ROWS, 9)!.join("")).toMatch(/^[.#]+$/);
    expect(patternOf(ROWS, 15)).toBeNull();
    expect(patternOf([...ROWS.slice(1), "PIGEON"], 9)).toBeNull();
  });

  it("a stage that has been reached is never taken back", () => {
    expect(stateAt("words", "words")).toBe("words");
    expect(stateAt("pick", "words")).toBe("grid");
    expect(stateAt("clues", "grid")).toBe("clues");
    expect(stateAt("clues", "checks")).toBe("checks");
    expect(stateAt("words", "grid")).toBe("grid");
  });
});
