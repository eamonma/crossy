// What a build is asked for: which squares stay, and which theme entries have still to be placed.
import { describe, expect, it } from "vitest";
import { apply } from "@crossy/studio";
import type { StudioDocument } from "../contracts";
import type { NewPuzzleOptions } from "../contracts";
import { drawn } from "../contracts/fakes";
import { buildRequest, cannotBuild } from "./request";

const run = {
  at: "2026-01-01T00:00:00.000Z",
  engine: "test",
  seed: 1,
  wordLists: [],
  minScore: 50,
  ownWords: 0,
};
/** Letters that nobody has accepted. */
const suggest = (document: StudioDocument, squares: number[], word: string) =>
  apply(apply(document, { type: "clear", squares }), {
    type: "suggest",
    squares,
    values: [...word],
    run,
  });
const asked = (
  rows: string[],
  themeEntries: string[],
  options: Partial<NewPuzzleOptions> = {},
) => {
  const { pattern, themeEntries: toPlace } = buildRequest(
    drawn(rows, { themeEntries, ...options }),
  );
  return { pattern, toPlace };
};

describe("what stays when a grid is built", () => {
  it("is nothing of an empty grid", () => {
    expect(
      asked([".....", ".....", ".....", ".....", "....."], ["cat"]),
    ).toEqual({
      pattern: [".....", ".....", ".....", ".....", "....."],
      toPlace: ["CAT"],
    });
  });

  it("is a theme entry in the grid, with the black squares that end it and their partners", () => {
    expect(
      asked(["CAT#.", ".....", ".....", ".....", ".#..."], ["cat", "dogs"], {
        symmetry: "rotational",
      }),
    ).toEqual({
      pattern: ["CAT#.", ".....", ".....", ".....", ".#..."],
      toPlace: ["DOGS"],
    });
  });

  it("is every letter the maker put in or accepted, and no suggestion", () => {
    const document = suggest(
      drawn(["CAT#.", "A....", "R....", ".....", "....."], {
        themeEntries: ["cat"],
      }),
      [6, 7, 8],
      "BLE",
    );
    expect(buildRequest(document).pattern).toEqual([
      "CAT#.",
      "A....",
      "R....",
      ".....",
      ".....",
    ]);
  });

  it("is every black square of the maker's, and no other", () => {
    const document = apply(
      drawn(["CAT..", ".....", "#....", ".....", "....."], {
        themeEntries: ["cat"],
      }),
      { type: "suggest", squares: [], values: [], blocks: [3, 9, 12] },
    );
    // The one after CAT closes a word of the maker's.
    expect(buildRequest(document).pattern).toEqual([
      "CAT#.",
      ".....",
      "#....",
      ".....",
      ".....",
    ]);
  });

  it("is a square with a circle or a shade, which has to stay open", () => {
    let document = drawn([".....", ".....", ".....", ".....", "....."]);
    document = apply(document, { type: "setCircle", squares: [6], on: true });
    document = apply(document, { type: "setShade", squares: [7], shade: "a" });
    expect(buildRequest(document).open).toEqual([6, 7]);
  });

  it("closes a theme entry written where nothing ends it yet", () => {
    expect(
      asked([".....", ".CAT.", ".....", ".....", "....."], ["cat"], {
        symmetry: "rotational",
      }),
    ).toEqual({
      pattern: [".....", "#CAT#", ".....", "#...#", "....."],
      toPlace: [],
    });
    expect(
      asked(["C....", "A....", "T....", ".....", "....."], ["cat"]).pattern,
    ).toEqual(["C....", "A....", "T....", "#....", "....."]);
  });

  it("takes out a suggestion that would run on from a theme entry", () => {
    const document = suggest(
      drawn(["CAT..", ".....", ".....", ".....", "....."], {
        themeEntries: ["cat"],
      }),
      [3],
      "S",
    );
    expect(buildRequest(document)).toMatchObject({
      pattern: ["CAT#.", ".....", ".....", ".....", "....."],
      themeEntries: [],
    });
  });

  it("is the letters of one that is only partly there, which is still to be placed", () => {
    expect(
      asked(["CA...", ".....", ".....", ".....", "....."], ["cat"]),
    ).toEqual({
      pattern: ["CA...", ".....", ".....", ".....", "....."],
      toPlace: ["CAT"],
    });
    // Letters beside it make another word of it.
    expect(
      asked(["SCAT.", ".....", ".....", ".....", "....."], ["cat"]).toPlace,
    ).toEqual(["CAT"]);
  });

  it("is still to be placed when it is a suggestion", () => {
    const document = suggest(
      drawn(["...#.", ".....", ".....", ".....", "....."], {
        themeEntries: ["cat"],
      }),
      [0, 1, 2],
      "CAT",
    );
    expect(buildRequest(document)).toMatchObject({
      pattern: ["...#.", ".....", ".....", ".....", "....."],
      themeEntries: ["CAT"],
    });
  });

  it("is both of one that is there twice", () => {
    expect(
      asked(["CAT#.", ".....", ".....", ".....", ".#CAT"], ["cat"]),
    ).toEqual({
      pattern: ["CAT#.", ".....", ".....", ".....", ".#CAT"],
      toPlace: [],
    });
  });

  it("is one that need not be in the grid too, once it is there", () => {
    const document = apply(
      drawn(["CAT#.", ".....", ".....", ".....", "....."], {
        themeEntries: ["cat", "dog"],
      }),
      { type: "setAnswer", letters: "CAT", fields: { required: false } },
    );
    const loose = apply(document, {
      type: "setAnswer",
      letters: "DOG",
      fields: { required: false },
    });
    expect(buildRequest(loose)).toMatchObject({
      pattern: ["CAT#.", ".....", ".....", ".....", "....."],
      themeEntries: [],
    });
  });

  it("keeps a letter where the partner of an end would go, for the filler to refuse", () => {
    expect(
      asked(["CAT#.", ".....", ".....", ".....", ".X..."], ["cat"], {
        symmetry: "rotational",
      }).pattern,
    ).toEqual(["CAT#.", ".....", ".....", ".....", ".X..."]);
  });
});

describe("a grid can't be built", () => {
  it("round a square with more than one letter, or a number, that the maker put in", () => {
    const document = drawn(["...", "...", "..."]);
    for (const value of ["AB", "7"])
      expect(
        cannotBuild(
          apply(document, { type: "fill", squares: [0], values: [value] }),
        ),
      ).toBe("letters");
    expect(cannotBuild(document)).toBeNull();
  });
});
