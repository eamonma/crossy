// Puzzles to lay, for the floor's tests and its lab: a made-up crew's, the same every time.
import { layStones, nextPlace } from "@crossy/protocol";
import type { CrewTile, CrewTiles, TilePlace } from "@crossy/protocol";

const PATTERN = [
  "...#...",
  ".......",
  "..#....",
  "#.....#",
  "....#..",
  ".......",
  "...#...",
];

export function tile(over: Partial<CrewTile> = {}): CrewTile {
  const mask = over.mask ?? PATTERN;
  const [rows, cols] = [mask.length, mask[0]!.length];
  const white = [...mask.join("")].flatMap((c, i) => (c === "#" ? [] : [i]));
  const people = over.people ?? [
    { userId: "maya", slot: 2 },
    { userId: "theo", slot: 7 },
  ];
  const squares = new Array<number | null>(rows * cols).fill(null);
  if (people.length > 0)
    for (const [k, cell] of white.entries())
      squares[cell] = Math.floor(k / 5) % people.length;
  return {
    gameId: "g1",
    title: "Second Breakfast",
    rows,
    cols,
    mask,
    number: 1,
    at: { x: 0, y: 1 },
    stone: { x: -3, y: 12 },
    completedAt: "2026-12-22T19:41:00.000Z",
    seconds: 2460,
    by: ["maya", "theo"],
    others: 0,
    open: true,
    people,
    squares,
    order: white,
    lead: null,
    ...over,
  };
}

/** `count` puzzles of one crew, all on one page, the last solved first. */
export const laid = (count: number, crewId = "c1"): CrewTiles =>
  laidAs(
    Array.from({ length: count }, () => PATTERN),
    crewId,
  );
/** These games' puzzles, all of one size, in the order they were solved: one has the place of another that had
 * as many before it. */
export const laidOf = (games: readonly string[]): CrewTiles =>
  laidAs(
    games.map(() => PATTERN),
    "c1",
    games,
  );
/** The crew of `laid` once an old puzzle was added to it, which is the one so many were solved before. */
export function withOld(count: number, number: number): CrewTiles {
  const games = Array.from({ length: count }, (_, i) => `g${i + 1}`);
  return laidOf(games.toSpliced(number - 1, 0, "old"));
}
/** A puzzle to each of these patterns, in the order they were solved. */
export function laidAs(
  masks: readonly (readonly string[])[],
  crewId = "c1",
  games: readonly string[] = masks.map((_, i) => `g${i + 1}`),
): CrewTiles {
  const places: TilePlace[] = [];
  while (places.length < masks.length) places.push(nextPlace(crewId, places));
  const stones = layStones(
    crewId,
    [],
    masks.map((mask) => ({ cols: mask[0]!.length, rows: mask.length })),
  ).map((stone, i) => ({ ...stone, number: i + 1, gameId: games[i]! }));
  return {
    tiles: masks
      .map((mask, i) =>
        tile({
          gameId: games[i]!,
          number: i + 1,
          mask,
          at: places[i]!,
          stone: { x: stones[i]!.x, y: stones[i]!.y },
        }),
      )
      .reverse(),
    places,
    stones,
    nextBefore: null,
  };
}
/** An empty pattern of this size. */
export const blank = (cols: number, rows = cols): string[] =>
  Array.from({ length: rows }, () => ".".repeat(cols));
