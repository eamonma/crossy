// Where the rebus entry stands (design/solve/REBUS.md R6): beside its square, off the word being
// solved, so it never covers that word, turning back at the board's edge.
import { describe, expect, it } from "vitest";
import { lensPlacement } from "./lensPlacement";

const at = (row: number, col: number, cols = 15) => row * cols + col;

describe("R6 the entry stands off the word's axis", () => {
  it("across: above the square, so the word's row stays clear", () => {
    expect(
      lensPlacement({ cols: 15, rows: 15, cell: at(7, 7), direction: "across" })
        .side,
    ).toBe("above");
  });

  it("across on the top row: below", () => {
    expect(
      lensPlacement({ cols: 15, rows: 15, cell: at(0, 7), direction: "across" })
        .side,
    ).toBe("below");
  });

  it("down: beside the square, so the word's column stays clear, toward the roomier side", () => {
    expect(
      lensPlacement({ cols: 15, rows: 15, cell: at(7, 3), direction: "down" })
        .side,
    ).toBe("after");
    expect(
      lensPlacement({ cols: 15, rows: 15, cell: at(7, 12), direction: "down" })
        .side,
    ).toBe("before");
  });

  it("above or below, it aligns to the square's side nearer the board's middle at the edges", () => {
    const left = lensPlacement({
      cols: 15,
      rows: 15,
      cell: at(5, 0),
      direction: "across",
    });
    const right = lensPlacement({
      cols: 15,
      rows: 15,
      cell: at(5, 14),
      direction: "across",
    });
    const middle = lensPlacement({
      cols: 15,
      rows: 15,
      cell: at(5, 7),
      direction: "across",
    });
    expect(left.align).toBe("start");
    expect(right.align).toBe("end");
    expect(middle.align).toBe("center");
  });

  it("the anchor is the square's own box, in percent of the board", () => {
    const p = lensPlacement({ cols: 5, rows: 4, cell: 7, direction: "across" });
    expect(p.square).toEqual({ left: 40, top: 25, width: 20, height: 25 });
  });
});
