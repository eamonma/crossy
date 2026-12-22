import { describe, expect, it } from "vitest";
import { openPuzzle } from "../board/openPuzzle.test-util";
import type { Command, Symmetry } from "../contracts";
import { refusal } from "./refusal";

const ROWS = ["AB.", "...", "..Z"];
function tell(command: Command, symmetry: Symmetry = "rotational") {
  const studio = openPuzzle(ROWS, {}, { symmetry });
  studio.run({ type: "lock", squares: [0, 8] });
  const before = studio.read();
  studio.run(command);
  return refusal(before, studio.read(), command);
}

describe("why a change did not go in", () => {
  it("a letter typed in a locked square, but not the one that is there", () => {
    expect(tell({ type: "fill", squares: [0], values: ["X"] })).toEqual({
      text: "That square is locked. Unlock the square to change it.",
      unlock: [0],
    });
    expect(tell({ type: "fill", squares: [0], values: ["A"] })).toBeNull();
    expect(tell({ type: "fill", squares: [1], values: ["X"] })).toBeNull();
  });

  it("clearing, when every letter is locked", () => {
    expect(tell({ type: "clear", squares: [0, 4] })?.text).toBe(
      "Those letters are locked. Unlock them to clear them.",
    );
    expect(tell({ type: "clear", squares: [0, 1] })).toBeNull();
    expect(tell({ type: "clear", squares: [4] })).toBeNull();
  });

  it("a black square, for its own lock or its partner's, which it names", () => {
    expect(tell({ type: "addBlock", squares: [8] })).toEqual({
      text: "That square is locked, so it can’t be a black square.",
      unlock: [0, 8],
    });
    // Without a lock of its own, the partner of 2 is 6, and nothing stops it.
    expect(tell({ type: "addBlock", squares: [2] })).toBeNull();
    const studio = openPuzzle(ROWS, {}, { symmetry: "rotational" });
    studio.run({ type: "lock", squares: [8] });
    const before = studio.read();
    const command: Command = { type: "addBlock", squares: [0] };
    studio.run(command);
    expect(refusal(before, studio.read(), command)).toEqual({
      text: "The matching square in 5 Across is locked, so no black square went in.",
      unlock: [8],
    });
  });

  it("some of several black squares", () => {
    expect(tell({ type: "addBlock", squares: [0, 1, 2] })?.text).toBe(
      "1 square didn’t change, because it or its matching square is locked.",
    );
  });
});
