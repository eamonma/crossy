import { describe, expect, it } from "vitest";
import type { CrewGames, CrewPuzzleSolved } from "@crossy/protocol";
import { readAgain, withOlder, without } from "./together";

const game = (n: number): CrewPuzzleSolved => ({
  gameId: `g${n}`,
  title: `Puzzle ${n}`,
  rows: 1,
  cols: 1,
  mask: ["."],
  seconds: 60,
  by: [],
  others: 0,
  open: true,
  completedAt: new Date(n * 60_000).toISOString(),
  slop: null,
  canRemovePuzzle: false,
});
const page = (ns: number[], nextBefore: string | null): CrewGames => ({
  games: ns.map(game),
  nextBefore,
});
const ids = (games: CrewGames) => games.games.map((g) => g.gameId).join(" ");

describe("puzzles together", () => {
  it("adds an older page under the list, and nothing twice", () => {
    const all = withOlder(page([5, 4], "t4"), page([4, 3], null));
    expect(ids(all)).toBe("g5 g4 g3");
    expect(all.nextBefore).toBeNull();
  });

  it("read again, keeps the older pages somebody asked for and where they had got to", () => {
    const listed = page([5, 4, 3, 2], "t2");
    const again = readAgain(page([6, 5], "t5"), listed);
    expect(ids(again)).toBe("g6 g5 g4 g3 g2");
    expect(again.nextBefore).toBe("t2");
  });

  it("is only the page when the page is all there is", () => {
    expect(ids(readAgain(page([2, 1], null), page([2, 1, 0], "x")))).toBe(
      "g2 g1",
    );
    expect(readAgain(page([3], "t3"), page([3], "t3")).nextBefore).toBe("t3");
  });
});

it("a puzzle taken out goes from the list, however far down it was read", () => {
  const listed = page([5, 4, 3, 2], "before 2");
  expect(without(listed, "g3").games.map((g) => g.gameId)).toEqual([
    "g5",
    "g4",
    "g2",
  ]);
  expect(without(listed, "g3").nextBefore).toBe("before 2");
});
