// The phone's board pans to keep the square you are on in view: the least scroll that shows the
// whole word when the word fits the stage, else the square itself.
import { describe, expect, it } from "vitest";
import { followAxis, followTarget } from "./boardFollow";

describe("followAxis: the least scroll that keeps a span in view", () => {
  // A stage 300 px tall over a board 400 px tall: 100 px of scroll.
  const view = 300;

  it("stays put while the word is already in view", () => {
    expect(
      followAxis({
        scroll: 0,
        view,
        word: [40, 160],
        cell: [40, 70],
        margin: 8,
      }),
    ).toBe(0);
    expect(
      followAxis({
        scroll: 50,
        view,
        word: [60, 340],
        cell: [60, 90],
        margin: 8,
      }),
    ).toBe(50);
  });

  it("scrolls down just far enough to show the word's end, and its margin", () => {
    expect(
      followAxis({
        scroll: 0,
        view,
        word: [250, 370],
        cell: [340, 370],
        margin: 8,
      }),
    ).toBe(78);
  });

  it("scrolls up just far enough to show the word's start, and its margin", () => {
    expect(
      followAxis({
        scroll: 100,
        view,
        word: [40, 160],
        cell: [40, 70],
        margin: 8,
      }),
    ).toBe(32);
  });

  it("follows the square alone when the word is longer than the stage", () => {
    // A down word the board's full height: only the square is kept in view.
    expect(
      followAxis({
        scroll: 0,
        view,
        word: [0, 400],
        cell: [360, 390],
        margin: 8,
      }),
    ).toBe(98);
    expect(
      followAxis({
        scroll: 100,
        view,
        word: [0, 400],
        cell: [150, 180],
        margin: 8,
      }),
    ).toBe(100);
  });

  it("drops the margin, never the square, when the square barely fits", () => {
    expect(
      followAxis({
        scroll: 0,
        view: 30,
        word: [60, 90],
        cell: [60, 90],
        margin: 8,
      }),
    ).toBe(60);
  });
});

describe("followTarget: a square and its word, in the stage's scroll space", () => {
  // A 5 by 5 drawn 250 px wide (50 px squares), its top-left 6 px into the stage's content.
  const board = { left: 6, top: 6, unit: 50, cols: 5 };

  it("an across word spans its columns on x and its square on y", () => {
    const t = followTarget(board, { start: 5, end: 9, cell: 7 }, "across");
    expect(t.x.word).toEqual([6, 256]);
    expect(t.x.cell).toEqual([106, 156]);
    expect(t.y.word).toEqual([56, 106]);
    expect(t.y.cell).toEqual([56, 106]);
  });

  it("a down word spans its rows on y and its square on x", () => {
    const t = followTarget(board, { start: 3, end: 23, cell: 13 }, "down");
    expect(t.y.word).toEqual([6, 256]);
    expect(t.y.cell).toEqual([106, 156]);
    expect(t.x.word).toEqual([156, 206]);
    expect(t.x.cell).toEqual([156, 206]);
  });
});
