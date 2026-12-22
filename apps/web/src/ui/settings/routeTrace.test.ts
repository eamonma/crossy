// The Solving page's route trace is truth by construction (design/settings/UX.md, "Solving"):
// the drawn steps come from running the real engine typingAdvance over a synthetic grid, never
// from a hand-authored path. These cases pin all four preference combinations, so a change to the
// navigation rules shows up here as a changed diagram, not a stale picture.
import { describe, expect, it } from "vitest";
import type { NavigationPrefs } from "@crossy/engine";
import { ROUTE_WORD, routeTrace, traceFrame } from "./routeTrace";

const prefs = (
  skipFilledInWord: boolean,
  endOfWord: NavigationPrefs["endOfWord"],
  backspaceIntoPreviousWord = false,
): NavigationPrefs => ({
  skipFilledInWord,
  endOfWord,
  backspaceIntoPreviousWord,
  space: "clear-and-advance",
  skipFinishedClues: true,
});

describe("routeTrace: the CROSS diagram, computed from the engine typingAdvance", () => {
  it("draws CROSS with R and S prefilled and typing starting on the O", () => {
    expect(ROUTE_WORD.letters).toBe("CROSS");
    expect(ROUTE_WORD.prefilled).toEqual([1, 3]);
    expect(ROUTE_WORD.start).toBe(2);
  });

  it("skip on, back to first blank: hop over the filled S, then return to the blank C", () => {
    expect(routeTrace(prefs(true, "first-blank"))).toEqual([
      { from: 2, to: 4, kind: "hop" },
      { from: 4, to: 0, kind: "end" },
    ]);
  });

  it("skip off, back to first blank: step onto the filled S, then return to the blank C", () => {
    expect(routeTrace(prefs(false, "first-blank"))).toEqual([
      { from: 2, to: 3, kind: "hop" },
      { from: 3, to: 4, kind: "hop" },
      { from: 4, to: 0, kind: "end" },
    ]);
  });

  it("skip on, next clue: hop over the filled S, then leave for the next clue with C blank", () => {
    expect(routeTrace(prefs(true, "next-clue"))).toEqual([
      { from: 2, to: 4, kind: "hop" },
      { from: 4, to: "next", kind: "end" },
    ]);
  });

  it("skip off, next clue: step onto the filled S, then leave for the next clue", () => {
    expect(routeTrace(prefs(false, "next-clue"))).toEqual([
      { from: 2, to: 3, kind: "hop" },
      { from: 3, to: 4, kind: "hop" },
      { from: 4, to: "next", kind: "end" },
    ]);
  });

  it("ends on exactly one end-of-word move, always last", () => {
    for (const skip of [true, false])
      for (const end of ["first-blank", "next-clue"] as const) {
        const steps = routeTrace(prefs(skip, end));
        expect(steps.filter((s) => s.kind === "end")).toHaveLength(1);
        expect(steps[steps.length - 1]?.kind).toBe("end");
      }
  });

  it("the backspace pref never changes the typing route (the trace only types)", () => {
    for (const skip of [true, false])
      for (const end of ["first-blank", "next-clue"] as const)
        expect(routeTrace(prefs(skip, end, true))).toEqual(
          routeTrace(prefs(skip, end, false)),
        );
  });
});

describe("traceFrame: what the diagram shows at a playback position", () => {
  const steps = routeTrace(prefs(true, "first-blank"));

  it("at rest (null) is the finished diagram: every move, every typed letter", () => {
    expect(traceFrame(steps, null)).toEqual({
      moves: 2,
      cursor: 0,
      typed: [2, 4],
    });
  });

  it("before the first keystroke shows no moves, the cursor on the O", () => {
    expect(traceFrame(steps, 0)).toEqual({ moves: 0, cursor: 2, typed: [] });
  });

  it("each keystroke types the square it leaves and lands the cursor", () => {
    expect(traceFrame(steps, 1)).toEqual({ moves: 1, cursor: 4, typed: [2] });
    expect(traceFrame(steps, 2)).toEqual(traceFrame(steps, null));
  });

  it("clamps a position past the end to the finished diagram", () => {
    expect(traceFrame(steps, 9)).toEqual(traceFrame(steps, null));
  });

  it("a next-clue landing rests on the next clue square", () => {
    expect(traceFrame(routeTrace(prefs(false, "next-clue")), null).cursor).toBe(
      "next",
    );
  });
});
