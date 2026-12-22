import { apply, derive } from "@crossy/studio";
import { describe, expect, it } from "vitest";
import { drawn } from "../contracts/fakes";
import type { GridSlices } from "../contracts";
import { copied, pasted } from "./clipboard";

const slicesOf = (rows: readonly string[], rebus?: [number, string]) => {
  const document = drawn(rows);
  return derive(
    rebus === undefined
      ? document
      : apply(document, {
          type: "fill",
          squares: [rebus[0]],
          values: [rebus[1]],
        }),
  ).slices;
};
/** 0 1 2 3
 *  4 # 6 7  */
const slices = slicesOf(["CAT.", "O#..", "...."]);
const at = (
  cursor: number,
  direction: "across" | "down" = "across",
  into: GridSlices = slices,
) => ({ slices: into, cursor, direction });

describe("copied: squares as text another app can use", () => {
  it("one line of an entry is its word, with ? for a blank", () => {
    expect(copied(slices, [0, 1, 2, 3])).toBe("CAT?");
    expect(copied(slices, [0, 4, 8])).toBe("CO?");
  });

  it("an area is a line a row, with # for a black square", () => {
    expect(copied(slices, [0, 1, 4, 5])).toBe("CA\nO#");
  });

  it("a rebus puts tabs between squares, as a spreadsheet does, so none runs into the next", () => {
    expect(copied(slicesOf(["CAT.", "...."], [1, "HE"]), [0, 1, 2])).toBe(
      "C\tHE\tT",
    );
  });
});

describe("pasted: text as one command", () => {
  it("a word runs along the cursor's entry and stops at its end", () => {
    expect(pasted("ice cream", at(6))).toEqual({
      squares: [6, 7],
      values: ["I", "C"],
    });
    expect(pasted("ab-c", at(0, "down"))).toEqual({
      squares: [0, 4, 8],
      values: ["A", "B", "C"],
    });
  });

  it("a ? leaves its square as it is", () => {
    expect(pasted("X?Z", at(0))).toEqual({
      squares: [0, 2],
      values: ["X", "Z"],
    });
  });

  it("rows go in as a block from the cursor, cut off at the grid's edge", () => {
    expect(pasted("AB\nCD\r\n", at(6))).toEqual({
      squares: [6, 7, 10, 11],
      values: ["A", "B", "C", "D"],
    });
    expect(pasted("AB\nCD", at(11))).toEqual({ squares: [11], values: ["A"] });
  });

  it("copying and pasting back gives the same squares, rebus and all", () => {
    const from = slicesOf(["CAT.", "O...", "...."], [1, "HEART"]);
    const text = copied(from, [0, 1, 4, 5]);
    expect(pasted(text, at(0, "across", from))).toEqual({
      squares: [0, 1, 4],
      values: ["C", "HEART", "O"],
    });
  });

  it("INV-1: an accented letter goes in as a plain one", () => {
    expect(pasted("ÉTÉ", at(0))?.values).toEqual(["E", "T", "E"]);
  });

  it("INV-1: anything but A to Z and 0 to 9 is not a letter, and nothing at all is null", () => {
    expect(pasted("¿1", at(0))).toEqual({ squares: [0], values: ["1"] });
    expect(pasted(" \n", at(0))).toBeNull();
    expect(pasted("", at(0))).toBeNull();
  });
});
