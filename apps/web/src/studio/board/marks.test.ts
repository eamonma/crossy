// The marks the Studio puts on squares: what a survey of the fill says about them, which corner each
// takes, and the words a screen reader hears for them.
import { apply, derive } from "@crossy/studio";
import { describe, expect, it } from "vitest";
import { crowded, resolveCorners } from "../../grid/corners";
import { drawn } from "../contracts/fakes";
import type { Command, GridSlices, Survey } from "../contracts";
import { studioClaims } from "./claims";
import { studioGlyphs } from "./glyphs";
import { NO_MARKS, surveyMarks } from "./marks";
import type { BoardMarks } from "../contracts";
import { squareNames } from "./names";

const slicesOf = (
  rows: readonly string[],
  ...commands: Command[]
): GridSlices => derive(commands.reduce(apply, drawn(rows))).slices;

/** 0 1 2
 *  3 # 5
 *  6 7 8  */
const ROWS = ["CAT", ".#.", "..."];

/** A 26-bit set of the first `n` letters. */
const first = (n: number) => 2 ** n - 1;
const survey = (over: Partial<Survey>): Survey => ({
  requestId: "r",
  entries: [],
  letters: Array.from({ length: 9 }, () => first(26)),
  fillable: "notSure",
  stuck: null,
  trouble: null,
  ...over,
});

describe("surveyMarks: a survey, on the grid", () => {
  it("counts the letters that fit each empty square, and no filled or black one", () => {
    const letters = [1, 1, 1, first(2), 0, first(26), first(12), 1, first(5)];
    const { counts } = surveyMarks(survey({ letters }), slicesOf(ROWS));
    expect([...counts]).toEqual([
      [3, 2],
      [5, 26],
      [6, 12],
      [7, 1],
      [8, 5],
    ]);
  });

  it("an entry no word fits is an error on every square it has", () => {
    const entries = [
      { place: { dir: "down", row: 0, col: 0 }, squares: [0, 3, 6] },
      { place: { dir: "across", row: 2, col: 0 }, squares: [6, 7, 8] },
    ] as const;
    const stuck = { remaining: null, only: null };
    const { errors, counts } = surveyMarks(
      survey({
        entries: [
          { ...entries[0], ...stuck, wordsThatFit: 0 },
          { ...entries[1], ...stuck, wordsThatFit: 4 },
        ],
      }),
      slicesOf(ROWS),
    );
    expect([...errors]).toEqual([0, 3, 6]);
    // The error says it: nothing fits, so a count of what does would only crowd it.
    expect([...counts.keys()]).toEqual([5, 7, 8]);
  });
});

describe("the Studio's corners", () => {
  const marks: BoardMarks = {
    errors: new Set([3]),
    warnings: new Set([3, 5]),
    counts: new Map([
      [3, 2],
      [5, 9],
      [6, 2],
      [7, 9],
      [8, 24],
    ]),
  };
  const at = (slices: GridSlices, scale: number) =>
    resolveCorners(studioClaims(slices, marks), studioGlyphs, scale).map(
      ({ square, kind, text }) => `${square} ${kind}${text ? ` ${text}` : ""}`,
    );

  it("an error covers a warning, which covers a count; a number has its own corner", () => {
    expect(at(slicesOf(ROWS), 1)).toEqual([
      "0 number 1",
      "2 number 2",
      "3 error",
      "5 warning",
      "6 number 3",
      "6 count 2",
      "7 count 9",
    ]);
  });

  it("on small squares a low count is a warning dot and a high one is not drawn", () => {
    expect(
      at(slicesOf(ROWS), 0.5).filter((c) => !c.includes("number")),
    ).toEqual(["3 error", "5 warning", "6 warning 2"]);
  });

  it("a lock is a rail on a locked entry, and a tick only where no entry has one", () => {
    const lock = (squares: number[]) =>
      studioClaims(slicesOf(ROWS, { type: "lock", squares }), NO_MARKS).filter(
        ({ kind }) => kind === "lock",
      );
    expect(lock([0, 1, 2])).toEqual([]);
    expect(lock([1]).map(({ square }) => square)).toEqual([1]);
  });

  it("no Studio mark is a person, so no letter ever steps aside", () => {
    expect(
      crowded(
        resolveCorners(studioClaims(slicesOf(ROWS), marks), studioGlyphs, 1),
        studioGlyphs,
      ).size,
    ).toBe(0);
  });
});

describe("squareNames: everything the grid draws, in words", () => {
  it("a square is its number, its letter, then its features in the order they matter", () => {
    const slices = slicesOf(
      ROWS,
      { type: "lock", squares: [0, 1, 2] },
      { type: "setCircle", squares: [0], on: true },
      { type: "setShade", squares: [1], shade: "gray" },
    );
    expect(squareNames(slices, NO_MARKS, null)).toEqual([
      "1, C, locked, circled",
      "A, locked, shaded",
      "2, T, locked",
      "blank",
      "black square",
      "blank",
      "3, blank",
      "blank",
      "blank",
    ]);
  });

  it("a mark that lost its corner is still said", () => {
    const names = squareNames(
      slicesOf(ROWS),
      {
        errors: new Set([3]),
        warnings: new Set([3]),
        counts: new Map([
          [3, 1],
          [5, 24],
        ]),
      },
      null,
    );
    expect(names[3]).toBe("blank, error, warning, 1 letter fits");
    expect(names[5]).toBe("blank, 24 letters fit");
  });

  it("a rebus is read letter by letter, and a word being tried only where it is empty", () => {
    const slices = slicesOf(ROWS, {
      type: "fill",
      squares: [6],
      values: ["TEN"],
    });
    const names = squareNames(
      slices,
      NO_MARKS,
      new Map([
        [6, "X"],
        [7, "Y"],
      ]),
    );
    expect(names[6]).toBe("3, T E N");
    expect(names[7]).toBe("blank, trying Y");
  });

  it("a void is not part of the grid", () => {
    const slices = slicesOf(ROWS, { type: "setVoid", squares: [8], on: true });
    expect(squareNames(slices, NO_MARKS, null)[8]).toBe("not part of the grid");
  });
});
