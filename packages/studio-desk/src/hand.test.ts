import { describe, expect, it } from "vitest";
import { createHand, handActions } from "./hand";
import type { Command, Symmetry } from "./contracts";
import type { Message } from "./says";
import { looks, newIds, openPuzzle } from "./testing";

function setUp(
  rows: readonly string[],
  theme: readonly string[],
  symmetry: Symmetry = "none",
  first: readonly Command[] = [],
) {
  const store = openPuzzle(rows, {}, { symmetry });
  for (const answer of theme) store.run({ type: "addThemeEntry", answer });
  first.forEach((command) => store.run(command));
  const refused: string[] = [];
  const studio = {
    ...store,
    refuse: ({ text }: Message) => void refused.push(text),
  };
  const hand = createHand(studio, newIds());
  return { hand, studio, refused, grid: () => looks(studio) };
}

const EMPTY = [".....", ".....", ".....", "....."];

describe("a theme entry in hand", () => {
  it("goes in with the black squares it needs, as one step, with the cursor on it", () => {
    const it = setUp(EMPTY, ["cat"]);
    it.hand.lift("CAT");
    it.hand.moveTo(1, 1);
    expect(it.hand.read()).toMatchObject({
      squares: [6, 7, 8],
      effect: { can: true, adds: [5, 9], clears: [], changes: 0, leaves: [] },
      says: "Adds 2 black squares.",
    });
    expect(it.grid()).toEqual(EMPTY);
    expect(it.hand.place()).toBe(true);
    expect(it.grid()).toEqual([".....", "#CAT#", ".....", "....."]);
    expect(it.hand.read()).toBeNull();
    expect(it.studio.session.read()).toMatchObject({
      cursor: 6,
      direction: "across",
    });
    it.studio.undo();
    expect(it.grid()).toEqual(EMPTY);
  });

  it("stays inside the grid however far it is carried", () => {
    const it = setUp(["....", "....", "....", "...."], ["cat"]);
    it.hand.lift("CAT");
    it.hand.moveTo(-3, 9);
    expect(it.hand.read()!.to).toEqual({ dir: "across", row: 0, col: 1 });
    it.hand.turn();
    expect(it.hand.read()!.to).toEqual({ dir: "down", row: 0, col: 1 });
    it.hand.cancel();
    expect(it.hand.read()).toBeNull();
  });

  it("says all that moving it costs in a filled grid", () => {
    const it = setUp(["ABCD", "EFGH", "IJKL"], ["abcd", "aei"]);
    it.hand.lift("ABCD");
    it.hand.moveTo(1, 0);
    const { effect, says } = it.hand.read()!;
    // Its new row was EFGH, and its old one is empty but for the A that AEI also has.
    expect(effect).toMatchObject({ can: true, changes: 4, leaves: ["AEI"] });
    expect(says).toBe(
      "AEI would leave the grid. Changes 4 letters. Changes 4 other entries.",
    );
  });

  it("cannot be longer than the grid", () => {
    const it = setUp(["....", "...."], ["carton"]);
    it.hand.lift("CARTON");
    expect(it.hand.read()).toBeNull();
    expect(it.refused).toEqual(["CARTON is too long for this grid."]);
  });

  it("cannot go over a locked letter, and says so when it is put down", () => {
    const it = setUp(["X..", "...", "..."], ["cat"], "none", [
      { type: "lock", squares: [0] },
    ]);
    it.hand.lift("CAT");
    it.hand.moveTo(0, 0);
    expect(it.hand.read()!.effect).toEqual({ can: false, squares: [0] });
    expect(it.hand.place()).toBe(false);
    expect(it.refused).toEqual(["A locked letter is in the way."]);
    expect(it.hand.read()).not.toBeNull();
  });

  it("takes along the one in the matching squares", () => {
    const it = setUp(["CAT#.", ".....", ".#DOG"], ["cat", "dog"], "rotational");
    it.hand.lift("CAT");
    it.hand.moveTo(1, 0);
    // In the middle row the two would meet, so the other stays.
    expect(it.hand.read()!.pair).toBeUndefined();
    it.hand.moveTo(0, 2);
    expect(it.hand.read()!.pair).toMatchObject({
      letters: "DOG",
      to: { dir: "across", row: 2, col: 0 },
    });
    it.hand.place();
    expect(it.grid()).toEqual([".#CAT", ".....", "DOG#."]);
  });

  it("is let go of when it leaves the grid under the hand", () => {
    const it = setUp(["CAT", "..."], ["cat"]);
    it.hand.lift("CAT");
    it.studio.run({ type: "fill", squares: [5], values: ["X"] });
    expect(it.hand.read()).not.toBeNull();
    it.studio.run({ type: "clear", squares: [0] });
    expect(it.hand.read()).toBeNull();
  });

  it("has its commands only while it is held", () => {
    const it = setUp(["....", "...."], ["cat", "four"]);
    const [cancel, turn, place] = handActions(it.hand);
    const context = { studio: it.studio } as never;
    expect(place!.applies?.(context)).toBe(false);
    it.hand.lift("FOUR");
    expect(place!.enabled(context)).toBe(true);
    expect(turn!.enabled(context)).toBe("FOUR is too long for this grid.");
    cancel!.run(context);
    expect(place!.applies?.(context)).toBe(false);
  });
});
