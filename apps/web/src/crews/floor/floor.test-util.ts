// Puzzles to lay, for the floor's tests and its lab: a made-up crew's, the same every time.
import { nextPlace } from "@crossy/protocol";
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
    stone: null,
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

/** `count` puzzles of one crew, all on one page, the last laid first. */
export function laid(count: number, crewId = "c1"): CrewTiles {
  const places: TilePlace[] = [];
  while (places.length < count) places.push(nextPlace(crewId, places));
  return {
    tiles: places
      .map((at, i) => tile({ gameId: `g${i + 1}`, number: i + 1, at }))
      .reverse(),
    places,
    stones: null,
    nextBefore: null,
  };
}
