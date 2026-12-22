import { describe, expect, it } from "vitest";
import { openPuzzle } from "../board/openPuzzle.test-util";
import { clearing } from "./clearing";

//  0 C  1 A  2 T  3 .
//  4 O  5 #  6 E  7 .
//  8 D  9 O 10 N 11 .
const GRID = ["CAT.", "O#E.", "DON."];
const view = (locked: number[] = []) => {
  const studio = openPuzzle(GRID);
  studio.run({ type: "lock", squares: locked });
  return studio.read().view;
};

describe("what clearing takes out", () => {
  it("is every letter in the area, and names the filled entries that reach out of it", () => {
    const { losing, crossing } = clearing(view(), [0, 1, 2, 3]);
    expect(losing).toEqual([0, 1, 2]);
    expect(crossing.map((entry) => entry.letters)).toEqual(["COD", "TEN"]);
  });

  it("can keep what those entries use", () => {
    expect(clearing(view(), [0, 1, 2, 3]).sparing).toEqual([1]);
  });

  it("does not name an entry that goes whole, or one that is not filled", () => {
    // COD is inside; DON is not filled to the edge.
    const { losing, crossing } = clearing(view(), [0, 4, 8]);
    expect(losing).toEqual([0, 4, 8]);
    expect(crossing).toEqual([]);
  });

  it("leaves locked letters, and an entry that keeps its letters loses nothing", () => {
    const { losing, locked, crossing } = clearing(view([0]), [0, 1, 2]);
    expect(losing).toEqual([1, 2]);
    expect(locked).toEqual([0]);
    expect(crossing.map((entry) => entry.letters)).toEqual(["TEN"]);
  });

  it("tells suggestions from the maker's letters", () => {
    const studio = openPuzzle(["A.."]);
    studio.run({
      type: "acceptAutofill",
      squares: [1],
      values: ["B"],
      run: {
        at: "2026-12-21T00:00:00Z",
        engine: "test 1",
        seed: 1,
        wordLists: [],
        minScore: 50,
        ownWords: 0,
      },
    });
    expect(clearing(studio.read().view, [0, 1, 2]).suggested).toEqual([1]);
  });
});
