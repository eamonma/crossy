// @vitest-environment happy-dom
// A show on the board's canvases: nothing at its first moment, each thing in one place at any moment, and the
// finished board at the end (PROTOCOL.md section 12, "A show").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Show } from "@crossy/protocol/stage";
import { readShow } from "@crossy/stage";
import { computeLayout } from "../../domain/layout";
import type { Puzzle } from "../../domain/types";
import { recordCanvases } from "../drawn/canvas.test-util";
import type { Stroke } from "../drawn/canvas.test-util";
import { NO_HANDS } from "../../grid/hands";
import type { Hands } from "../../grid/hands";
import { A_HAND, handsOf } from "../../grid/hands.test-util";
import { handPath } from "../../grid/parts/handPath";
import { rowsOf, StagePainter } from "./stagePainter";
import { StagePlay } from "./stagePlay";

const ROWS = ["CAT", "O#E", "WEN"];
const blocks = new Set([4]);
const puzzle: Puzzle = {
  cols: 3,
  rows: 3,
  blocks,
  circles: new Set(),
  wrong: new Set(),
  ...computeLayout(3, 3, blocks),
};
const letters = new Map(
  [...ROWS.join("")].flatMap((one, i) =>
    one === "#" ? [] : [[i, one] as const],
  ),
);
const show = (events: readonly object[], more: object = {}): Show =>
  readShow({ props: [], events, home: 3, ...more })!;

let strokes: Stroke[];
beforeEach(() => {
  strokes = recordCanvases(300);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stage(what: Show, hands: Hands = NO_HANDS) {
  const board = document.createElement("div");
  const [floor, top] = [0, 1].map(() => document.createElement("canvas")) as [
    HTMLCanvasElement,
    HTMLCanvasElement,
  ];
  const play = new StagePlay(what);
  const painter = new StagePainter(play, puzzle, letters, hands, {
    board,
    floor,
    top,
  });
  painter.size([0, 0, 0, 0]);
  /** What is written on each canvas, and how many things were filled on it, at a moment. */
  const at = (seconds: number) => {
    strokes.length = 0;
    play.ms = seconds * 1000;
    painter.draw();
    const on = (sheet: HTMLCanvasElement) => {
      const own = strokes.filter((one) => one.on === sheet);
      return {
        letters: own
          .filter(
            ({ what, args }) =>
              what === "fillText" && /[A-Z]/.test(String(args[0])),
          )
          .map(({ args }) => args[0]),
        all: own.length,
        inks: own.map((one) => one.with),
      };
    };
    return { floor: on(floor), top: on(top) };
  };
  return { at, board };
}

describe("a show on the canvases", () => {
  it("is told of the board as rows, a black square as #", () => {
    expect(rowsOf(puzzle, letters)).toEqual(ROWS);
  });

  it("has nothing on either canvas at its first moment, so the first thing seen is the board", () => {
    const { at } = stage(
      show([{ at: 1, for: 1, who: ["letters"], by: [1, 0] }]),
    );
    const nothing = { letters: [], all: 0, inks: [] };
    expect(at(0)).toEqual({ floor: nothing, top: nothing });
  });

  it("a letter that leaves is gone from its square and is drawn once, and the others are not drawn", () => {
    const { at } = stage(
      show([{ at: 1, for: 1, who: ["letter 0 0"], to: [2, 2], hop: 1 }]),
    );
    const half = at(1.5);
    expect(half.top.letters).toEqual(["C"]);
    // Its own square and no other, bare.
    expect(half.floor.letters).toEqual([]);
    expect(half.floor.all).toBeGreaterThan(0);
    // And that is not done again for as long as nobody is there.
    expect(at(1.6).floor.all).toBe(0);
  });

  it("a letter written by hand leaves as it was written (D54)", () => {
    const events = [{ at: 1, for: 1, who: ["letter 0 0"], to: [2, 2], hop: 1 }];
    const { at } = stage(show(events), handsOf({ 0: A_HAND }));
    expect(at(1.5).top.letters).toEqual([]);
    expect(
      strokes.filter(
        ({ what, args }) =>
          what === "fill" &&
          (args[0] as { d?: string } | undefined)?.d === handPath(A_HAND),
      ),
    ).toHaveLength(1);
  });

  it("every letter is back in its square when it ends, whatever was said, and nothing is left over the board", () => {
    const { at, board } = stage(
      show([
        { at: 1, for: 0.2, who: ["letters"], by: [1, 0], turn: 300 },
        { at: 1, for: 0.2, who: ["square 1 1"], eyes: 1.5, size: 2 },
        { at: 1, for: 0.2, who: ["board"], turn: 20 },
        { at: 1, dark: 1 },
      ]),
    );
    const midway = at(2);
    expect(midway.top.letters).toHaveLength(8);
    expect(midway.top.inks).toContain("#f1ede2");
    expect(board.style.transform).toContain("rotate(20");
    const end = at(3.9);
    expect(end.top).toEqual({ letters: [], all: 0, inks: [] });
    expect([...end.floor.letters].sort()).toEqual([..."ACEENOTW"]);
    expect(board.style.transform).toBe("");
  });

  it("no black square has an eye open when the finish begins, where Crosstopher wakes", () => {
    const { at } = stage(
      show([{ at: 2.9, for: 0.1, who: ["squares"], eyes: 1.5 }]),
    );
    expect(at(2.99).top.inks).toContain("#f1ede2");
    expect(at(3.8).top.inks).not.toContain("#f1ede2");
    expect(at(3.9).top.inks).not.toContain("#f1ede2");
  });

  it("what glows is over the dark, in its own square, and its square on the board has no second one", () => {
    const { at } = stage(
      show([
        { at: 1, for: 0.2, dark: 1 },
        { at: 1, for: 0.2, who: ["letter 0 1"], glow: 1 },
      ]),
    );
    const { top, floor } = at(2);
    expect(top.letters).toEqual(["A"]);
    expect(top.inks.at(-1)).toBe("#ffd766");
    expect(top.inks[0]).toBe("rgb(11 13 26 / 0.84)");
    expect(floor.letters).toEqual([]);
  });

  it("what goes far past the grid is gone from the page, and does not lie about under the board", () => {
    const { at } = stage(
      show([
        { at: 1, for: 0, who: ["letter 2 0"], by: [0, 1] },
        { at: 1, for: 0, who: ["letter 2 2"], by: [0, 17] },
        { at: 1, for: 0, who: ["square 1 1"], by: [-9, 0], eyes: 1 },
      ]),
    );
    const { top } = at(2);
    expect(top.letters).toEqual(["W"]);
    expect(top.inks).not.toContain("#f1ede2");
  });

  it("a letter that only changes its color stays on the floor", () => {
    const { at } = stage(
      show([{ at: 1, for: 0, who: ["letter 0 1"], color: "#a03020" }]),
    );
    const { top, floor } = at(2);
    expect(top.all).toBe(0);
    expect(floor.letters).toEqual(["A"]);
    expect(floor.inks).toContain("#a03020");
  });
});
