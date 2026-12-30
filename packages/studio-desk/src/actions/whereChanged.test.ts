import { describe, expect, it } from "vitest";
import { boardInput } from "../board";
import { openPuzzle } from "../testing/openPuzzle";
import type { Command, SessionState } from "../contracts";
import { whereChanged } from "./whereChanged";

/** Do something, move away, take it back, and say where the cursor goes. */
function undoing(command: Command, then: Partial<SessionState> = {}) {
  const studio = openPuzzle(["CAT", "...", "..."]);
  studio.run(command);
  studio.session.set({ cursor: 8, ...then });
  const step = studio.history().undo.at(-1)!;
  studio.undo();
  return whereChanged(step.changes, studio.read().view, studio.session.read());
}

describe("where Undo takes the cursor", () => {
  it("to the letter that changed, facing as it was", () => {
    expect(undoing({ type: "fill", squares: [3], values: ["X"] })).toEqual({
      cursor: 3,
      direction: "across",
      area: null,
    });
  });

  it("to the first of several, along the entry that holds them all", () => {
    expect(
      undoing({ type: "fill", squares: [4, 7], values: ["X", "Y"] }),
    ).toMatchObject({ cursor: 4, direction: "down" });
  });

  it("nowhere, when the cursor is already on a square that changed", () => {
    expect(
      undoing({ type: "clear", squares: [0, 1, 2] }, { cursor: 1 }),
    ).toBeNull();
  });

  it("never to a black square: beside it, when that is all that changed", () => {
    const studio = openPuzzle(["C#T", "...", "..#"]);
    const back = (command: Command, cursor: number) => {
      studio.run(command);
      studio.session.set({ cursor });
      const step = studio.history().undo.at(-1)!;
      studio.undo();
      const { view } = studio.read();
      return whereChanged(step.changes, view, studio.session.read())?.cursor;
    };
    expect(back({ type: "removeBlock", squares: [1] }, 1)).toBe(2);
    expect(back({ type: "removeBlock", squares: [1] }, 6)).toBe(2);
    // The last square of all: the one before it.
    expect(back({ type: "removeBlock", squares: [8] }, 8)).toBe(7);
    // A letter that came back with it is a better place.
    expect(back({ type: "addBlock", squares: [2, 3] }, 0)).toBe(2);
  });

  it("to the entry whose clue changed", () => {
    expect(
      undoing({
        type: "addClue",
        letters: "CAT",
        clue: { id: "c1", parts: [{ t: "Pet" }], source: "maker" },
      }),
    ).toMatchObject({ cursor: 0, direction: "across" });
  });

  it("nowhere for a title, or an answer that is not in the grid", () => {
    expect(undoing({ type: "setMeta", meta: { title: "Pets" } })).toBeNull();
    expect(undoing({ type: "addThemeEntry", answer: "dog" })).toBeNull();
  });

  it("typing and taking it back ends where it began", () => {
    const studio = openPuzzle(["..."]);
    const input = boardInput(studio);
    const plain = {
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
    };
    input.read({ key: "a", ...plain })?.forEach(input.send);
    expect(studio.session.read().cursor).toBe(1);
    const step = studio.history().undo.at(-1)!;
    studio.undo();
    const to = whereChanged(
      step.changes,
      studio.read().view,
      studio.session.read(),
    );
    expect(to?.cursor).toBe(0);
  });
});
