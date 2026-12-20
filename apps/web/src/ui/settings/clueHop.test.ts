// The Solving page's clue hop is truth by construction, like the CROSS trace: the drawn steps come
// from the real engine tabTarget and backspaceTarget over a tiny grid, never from a hand-authored
// path. These cases pin all four combinations of the two Between clues switches, so a change to
// the navigation rules shows up here as a changed diagram, not a stale picture.
import { describe, expect, it } from "vitest";
import { DEFAULT_NAV_PREFS, type NavPrefs } from "../../input/prefs";
import { HOP_GRID, clueHop, hopFrame } from "./clueHop";

const prefs = (skipFinishedClues: boolean, backspace: boolean): NavPrefs => ({
  ...DEFAULT_NAV_PREFS,
  skipFinishedClues,
  backspaceIntoPreviousWord: backspace,
});

describe("clueHop: three stacked clues, HOPS full in the middle", () => {
  it("draws a 4 by 3 grid with HOPS on the middle row and the cursor on the first square", () => {
    expect(HOP_GRID.cols).toBe(4);
    expect(HOP_GRID.rows).toBe(3);
    expect(HOP_GRID.word).toBe("HOPS");
    expect(HOP_GRID.full).toEqual([4, 5, 6, 7]);
    expect(HOP_GRID.start).toBe(0);
  });

  it("skip on, backspace on: Next clue passes over HOPS, then Backspace goes back and clears the S", () => {
    expect(clueHop(prefs(true, true))).toEqual([
      { from: 0, to: 8, kind: "tab" },
      { from: 8, to: 7, kind: "backspace", clears: 7 },
    ]);
  });

  it("skip off, backspace on: Next clue stops on HOPS, then moves on; Backspace goes back", () => {
    expect(clueHop(prefs(false, true))).toEqual([
      { from: 0, to: 4, kind: "tab" },
      { from: 4, to: 8, kind: "tab" },
      { from: 8, to: 7, kind: "backspace", clears: 7 },
    ]);
  });

  it("skip on, backspace off: Backspace on the empty first square stays put", () => {
    expect(clueHop(prefs(true, false))).toEqual([
      { from: 0, to: 8, kind: "tab" },
      { from: 8, to: 8, kind: "backspace", clears: null },
    ]);
  });

  it("skip off, backspace off", () => {
    expect(clueHop(prefs(false, false))).toEqual([
      { from: 0, to: 4, kind: "tab" },
      { from: 4, to: 8, kind: "tab" },
      { from: 8, to: 8, kind: "backspace", clears: null },
    ]);
  });

  it("ignores the within-word prefs: only the two Between clues switches move it", () => {
    const base = clueHop(prefs(false, true));
    expect(
      clueHop({
        ...prefs(false, true),
        skipFilledInWord: false,
        endOfWord: "next-clue",
        space: "switch-direction",
      }),
    ).toEqual(base);
  });
});

describe("hopFrame: the diagram at a playback position", () => {
  const steps = clueHop(prefs(false, true));

  it("at rest (null) is the finished diagram: every move drawn, the S cleared", () => {
    expect(hopFrame(steps, null)).toEqual({
      moves: 3,
      cursor: 7,
      cleared: [7],
    });
  });

  it("before the first keystroke the cursor sits on the start and nothing is cleared", () => {
    expect(hopFrame(steps, 0)).toEqual({ moves: 0, cursor: 0, cleared: [] });
  });

  it("mid-play the cursor sits where the last drawn move landed", () => {
    expect(hopFrame(steps, 1)).toEqual({ moves: 1, cursor: 4, cleared: [] });
  });
});
