import { describe, expect, it } from "vitest";
import {
  ahead,
  DOWN,
  LEFT,
  newSnake,
  opposite,
  RIGHT,
  run,
  startOf,
  stepSnake,
  turn,
  UP,
} from "./snake";
import type { Dir, Level, Snake } from "./snake";

/** Patterns the builder has settled on: black squares alone. */
const PATTERNS = [
  [
    "....#...#",
    ".........",
    ".........",
    "...#.....",
    "#...#...#",
    ".....#...",
    ".........",
    ".........",
    "#...#....",
  ],
  [
    "###......",
    ".........",
    ".........",
    ".........",
    "#.......#",
    ".........",
    ".........",
    ".........",
    "......###",
  ],
  [
    "....#....",
    "....#....",
    "....#....",
    ".....#...",
    "#.......#",
    "...#.....",
    "....#....",
    "....#....",
    "....#....",
  ],
  [
    "...#.....#.....",
    "...#.....#.....",
    "...#.....#.....",
    "...#...#...#...",
    ".....#.....#...",
    "###..........##",
    "......#...#....",
    "....#.....#....",
    "....#...#......",
    "##..........###",
    "...#.....#.....",
    "...#...#...#...",
    ".....#.....#...",
    ".....#.....#...",
    ".....#.....#...",
  ],
  [
    ".....###...#...",
    "...........#...",
    "...........#...",
    "#####...#......",
    "......#...#....",
    "..........#....",
    ".....#.........",
    "###....#....###",
    ".........#.....",
    "....#..........",
    "....#...#......",
    "......#...#####",
    "...#...........",
    "...#...........",
    "...#...###.....",
  ],
];
/** Mulberry32, so that a run here is the same run tomorrow. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const levelOf = (mask: readonly string[]): Level => ({
  size: mask.length,
  walls: new Set([...mask.join("")].flatMap((c, i) => (c === "#" ? [i] : []))),
});
const OPEN: Level = { size: 5, walls: new Set() };
const at = (cells: number[], dir: Dir, more: Partial<Snake> = {}): Snake => ({
  ...newSnake(OPEN, dice(1)),
  cells,
  dir,
  food: [],
  ...more,
});
const ALL = PATTERNS.map(levelOf);

/** Somebody at the keys who always goes the short way to the nearest treat. */
function seek(level: Level, snake: Snake): Dir | null {
  const head = snake.cells[0]!;
  const body = new Set(snake.cells.slice(0, -1));
  const goal = new Set(snake.food.map(({ cell }) => cell));
  const from = new Map<number, Dir>();
  const queue: number[] = [];
  for (const dir of [UP, RIGHT, DOWN, LEFT] as const) {
    if (snake.dir !== null && dir === opposite(snake.dir)) continue;
    const cell = ahead(level, head, dir);
    if (level.walls.has(cell) || body.has(cell) || from.has(cell)) continue;
    from.set(cell, dir);
    queue.push(cell);
  }
  for (let i = 0; i < queue.length; i += 1) {
    const cell = queue[i]!;
    if (goal.has(cell)) return from.get(cell)!;
    for (const dir of [UP, RIGHT, DOWN, LEFT] as const) {
      const next = ahead(level, cell, dir);
      if (level.walls.has(next) || body.has(next) || from.has(next)) continue;
      from.set(next, from.get(cell)!);
      queue.push(next);
    }
  }
  return from.get(queue[0] ?? -1) ?? null;
}

describe("a level", () => {
  it("wraps round at every edge", () => {
    expect(ahead(OPEN, 2, UP)).toBe(22);
    expect(ahead(OPEN, 22, DOWN)).toBe(2);
    expect(ahead(OPEN, 5, LEFT)).toBe(9);
    expect(ahead(OPEN, 9, RIGHT)).toBe(5);
  });
  it("begins where no first key meets a wall soon, on every pattern there is", () => {
    for (const level of ALL) {
      const start = startOf(level);
      expect(level.walls.has(start)).toBe(false);
      for (const dir of [UP, RIGHT, DOWN, LEFT] as const)
        expect(run(level, start, dir)).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("the snake", () => {
  it("does not move until the first key", () => {
    const snake = newSnake(OPEN, dice(1));
    expect(stepSnake(OPEN, snake, dice(1))).toBe(snake);
  });
  it("grows by one for a treat and remembers its best", () => {
    let snake = at([12, 11, 10], RIGHT, { food: [{ cell: 13, is: "ham" }] });
    snake = stepSnake(OPEN, snake, dice(1));
    snake = stepSnake(OPEN, snake, dice(1));
    expect(snake.cells).toHaveLength(4);
    expect(snake.best).toBe(4);
    expect(snake.eaten).toBe(1);
  });
  it("cannot turn back on itself", () => {
    expect(turn(OPEN, at([12, 11, 10], RIGHT), LEFT).turns).toEqual([]);
  });
  it("waits one step at a wall, then loses its length and goes on", () => {
    const level: Level = { size: 5, walls: new Set([13]) };
    let snake = stepSnake(level, at([12, 11, 10, 5], RIGHT), dice(1));
    expect(snake.stalled).toBe(true);
    expect(snake.cells).toHaveLength(4);
    snake = stepSnake(level, snake, dice(1));
    expect(snake.crashes).toBe(1);
    expect(snake.cells).toEqual([12]);
    const next = stepSnake(level, snake, dice(1));
    expect(next.cells[0]).not.toBe(12);
  });
  it("shrinks to its head when it meets itself, and goes on the same way", () => {
    const snake = stepSnake(
      OPEN,
      at([12, 7, 8, 13, 18, 17, 16], RIGHT),
      dice(1),
    );
    expect(snake.crashes).toBe(1);
    expect(snake.cells).toEqual([12]);
    expect(snake.dir).toBe(RIGHT);
  });
  it("keeps a turn pressed too early until there is room for it", () => {
    const level: Level = { size: 5, walls: new Set([7]) };
    let snake = turn(level, at([12], RIGHT), UP);
    snake = stepSnake(level, snake, dice(1));
    expect(snake.cells[0]).toBe(13);
    snake = stepSnake(level, snake, dice(1));
    expect(snake.cells[0]).toBe(8);
  });
  it("is never put on a wall, and no treat is either", () => {
    for (const level of ALL) {
      const roll = dice(level.walls.size);
      let snake = newSnake(level, roll);
      for (let i = 0; i < 400; i += 1) {
        const way = seek(level, snake);
        if (way !== null) snake = turn(level, snake, way);
        snake = stepSnake(level, snake, roll);
        expect(level.walls.has(snake.cells[0]!)).toBe(false);
        for (const { cell } of snake.food)
          expect(level.walls.has(cell)).toBe(false);
      }
      expect(snake.eaten).toBeGreaterThan(10);
    }
  });
});
