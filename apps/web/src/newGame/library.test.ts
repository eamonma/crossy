// Every puzzle somebody has, in the order somebody would want them. GET /puzzles sends 50 and never more
// than 100 at once, so a long library is read a page at a time (PROTOCOL.md section 12).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameSummary, PuzzleSummary } from "../ui/homeData";
import {
  eachPuzzlePage,
  everyGame,
  factsOf,
  inOrder,
  matching,
} from "./library";

const bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};
const at = (minutes: number): string =>
  new Date(Date.UTC(2026, 11, 20) - minutes * 60_000).toISOString();
const puzzle = (
  n: number,
  over: Partial<PuzzleSummary> = {},
): PuzzleSummary => ({
  puzzleId: `p${n}`,
  createdAt: at(n),
  rows: 1,
  cols: 3,
  features: null,
  title: `Puzzle ${n}`,
  author: null,
  mask: ["..#"],
  ...over,
});
const game = (puzzleId: string, over: Partial<GameSummary> = {}): GameSummary =>
  ({
    gameId: `g-${puzzleId}`,
    createdAt: at(0),
    completedAt: null,
    abandonedAt: null,
    puzzle: { puzzleId },
    ...over,
  }) as unknown as GameSummary;

afterEach(() => vi.unstubAllGlobals());

/** An API that holds this many of a thing and answers as the real one pages. */
function serve(
  key: "puzzles" | "games",
  rows: readonly { createdAt: string }[],
): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (input: string) => {
    const { search, searchParams } = new URL(input);
    asked.push(search);
    const limit = Math.min(100, Number(searchParams.get("limit") ?? 50));
    const before = searchParams.get("before");
    const page = rows
      .filter((row) => before === null || row.createdAt < before)
      .slice(0, limit);
    return Promise.resolve(
      Response.json({
        [key]: page,
        ...(key === "games" && {
          nextBefore: page.length === limit ? page.at(-1)!.createdAt : null,
        }),
      }),
    );
  });
  return asked;
}

describe("a long library", () => {
  it("is read to its end, and each page is shown as it comes", async () => {
    const all = Array.from({ length: 230 }, (_, n) => puzzle(n));
    const asked = serve("puzzles", all);
    const pages: number[] = [];
    await eachPuzzlePage("https://api.test", bearer, (page) => {
      pages.push(page.length);
      return true;
    });
    expect(pages).toEqual([100, 100, 30]);
    expect(asked[0]).toBe("?limit=100");
    expect(asked).toHaveLength(3);
  });

  it("asks once for a library of one page, and stops when nobody is listening", async () => {
    const asked = serve(
      "puzzles",
      Array.from({ length: 99 }, (_, n) => puzzle(n)),
    );
    await eachPuzzlePage("https://api.test", bearer, () => true);
    expect(asked).toHaveLength(1);
    serve(
      "puzzles",
      Array.from({ length: 300 }, (_, n) => puzzle(n)),
    );
    let pages = 0;
    await eachPuzzlePage("https://api.test", bearer, () => {
      pages += 1;
      return false;
    });
    expect(pages).toBe(1);
  });

  it("reads every room by the cursor the server gives", async () => {
    const rows = Array.from({ length: 150 }, (_, n) =>
      game(`p${n}`, { createdAt: at(n) }),
    );
    const asked = serve("games", rows);
    expect(await everyGame("https://api.test", bearer)).toHaveLength(150);
    expect(asked).toHaveLength(2);
  });
});

describe("the order", () => {
  it("not started first and newest first, then what is being solved, then what is solved", () => {
    const items = inOrder(
      [puzzle(0), puzzle(1), puzzle(2), puzzle(3)],
      [
        game("p0", { completedAt: at(5) }),
        game("p1"),
        // Closed before it was solved: nobody is solving it and nobody solved it.
        game("p3", { abandonedAt: at(5) }),
      ],
    );
    expect(items.map((item) => [item.puzzle.puzzleId, item.played])).toEqual([
      ["p2", "not"],
      ["p3", "not"],
      ["p1", "live"],
      ["p0", "solved"],
    ]);
  });

  it("says a puzzle being solved again is in progress", () => {
    const [item] = inOrder(
      [puzzle(0)],
      [game("p0", { completedAt: at(5) }), game("p0")],
    );
    expect(item?.note).toBe("In progress");
  });
});

describe("search", () => {
  const items = inOrder(
    [
      puzzle(0, { title: "Kettle’s On", author: "Nell Okafor" }),
      puzzle(1, { title: "Überraschung", rows: 21, cols: 21 }),
      puzzle(2, { title: null, rows: 15, cols: 16 }),
    ],
    [],
  );
  const found = (words: string) =>
    matching(items, words).map((item) => item.puzzle.puzzleId);

  it("looks at titles, authors and sizes, however they are typed", () => {
    expect(found("kettles")).toEqual(["p0"]);
    expect(found(" okafor ")).toEqual(["p0"]);
    expect(found("uberr")).toEqual(["p1"]);
    for (const size of ["21x21", "21 × 21", "21 by 21"])
      expect(found(size)).toEqual(["p1"]);
    expect(found("16x15")).toEqual(["p2"]);
    expect(found("nothing like it")).toEqual([]);
    expect(found("  ")).toHaveLength(3);
  });
});

describe("the facts under a puzzle's name", () => {
  it("are its size and author, and the size once where the size is its name", () => {
    expect(factsOf(puzzle(0, { author: "Nell" }))).toBe("3 × 1 · Nell");
    expect(factsOf(puzzle(0, { title: null, author: "Nell" }))).toBe("Nell");
    expect(factsOf(puzzle(0, { title: null }))).toBe("3 × 1");
  });
});
