import { describe, expect, it } from "vitest";
import type { CrewGames, CrewPuzzleSolved } from "@crossy/protocol";
import { tile } from "../floor/floor.test-util";
import { LATEST, latestOf } from "./latest";

const at = (day: number, hour = 20): string =>
  new Date(Date.UTC(2026, 10, day, hour)).toISOString();
const game = (gameId: string, completedAt: string): CrewPuzzleSolved => {
  const { title, rows, cols, mask, seconds, by, others, open } = tile();
  return {
    ...{ gameId, title, rows, cols, mask, seconds, by, others, open },
    ...{ completedAt, slop: null, canRemovePuzzle: false },
  };
};
const page = (
  games: readonly CrewPuzzleSolved[],
  nextBefore: string | null = null,
): CrewGames => ({ games: [...games], nextBefore });
const ids = (all: readonly { readonly gameId: string }[]) =>
  all.map((one) => one.gameId).join();

describe("the latest solved puzzles", () => {
  it("go by the day solved, whatever number each has: an old one added late is not the newest", () => {
    const tiles = [
      tile({ gameId: "old", number: 3, completedAt: at(1) }),
      tile({ gameId: "b", number: 2, completedAt: at(9) }),
      tile({ gameId: "a", number: 1, completedAt: at(8) }),
    ];
    const games = page([
      game("b", at(9)),
      game("a", at(8)),
      game("old", at(1)),
    ]);
    expect(ids(latestOf(games, tiles))).toBe("b,a,old");
  });

  it("are there from the page's own list, and have their colours once those have come", () => {
    const games = page([game("b", at(9)), game("a", at(8))]);
    expect(latestOf(games, []).map((one) => one.tile)).toEqual([null, null]);
    const b = tile({ gameId: "b", completedAt: at(9) });
    expect(latestOf(games, [b]).map((one) => one.tile)).toEqual([b, null]);
  });

  it("go on past the page's ten with what was laid, to sixteen", () => {
    const all = Array.from({ length: 30 }, (_, i) => ({
      gameId: `g${30 - i}`,
      completedAt: at(30 - i),
    }));
    const games = page(
      all.slice(0, 10).map((one) => game(one.gameId, one.completedAt)),
      all[9]!.completedAt,
    );
    const latest = latestOf(
      games,
      all.map((one) => tile(one)),
    );
    expect(latest).toHaveLength(LATEST);
    expect(ids(latest)).toBe(ids(all.slice(0, 16)));
  });

  it("one taken out is gone as soon as the page's list says so, and one solved since is there before its colours", () => {
    const tiles = ["c", "b", "a"].map((gameId, i) =>
      tile({ gameId, completedAt: at(9 - i) }),
    );
    // `b` was taken out, and `d` has just been solved.
    const games = page([game("d", at(12)), game("c", at(9)), game("a", at(7))]);
    expect(ids(latestOf(games, tiles))).toBe("d,c,a");
    // Past what the page has read nothing is known to be gone.
    const first = page([game("d", at(12)), game("c", at(9))], at(9));
    expect(ids(latestOf(first, tiles))).toBe("d,c,b,a");
  });

  it("two solved at one moment keep one order", () => {
    const games = page([game("b", at(9)), game("a", at(9))]);
    expect(ids(latestOf(games, []))).toBe("b,a");
    expect(ids(latestOf(page([...games.games].reverse()), []))).toBe("b,a");
  });
});
