// Snake on the settled pattern, as rules and nothing else: no page, no clock, and no chance of its own (a
// roll comes in). The black squares are walls and the edges wrap round. A crash costs the length and never
// the game, since the only thing at stake is where a cursor starts. Nothing here knows a letter.

export type Dir = 0 | 1 | 2 | 3;
export const UP = 0;
export const RIGHT = 1;
export const DOWN = 2;
export const LEFT = 3;
export interface Level {
  readonly size: number;
  readonly walls: ReadonlySet<number>;
}
export type Treat = "ham" | "shrimp" | "can";
export const TREATS: readonly Treat[] = ["ham", "shrimp", "can"];

export interface Snake {
  /** Head first. A square can be in the list twice while the snake uncoils. */
  readonly cells: readonly number[];
  /** Null until the first key. */
  readonly dir: Dir | null;
  readonly turns: readonly Dir[];
  /** Squares still to grow by. */
  readonly grow: number;
  readonly food: readonly { readonly cell: number; readonly is: Treat }[];
  readonly best: number;
  /** It stands at a wall. One step's grace to turn, and then it is a crash. */
  readonly stalled: boolean;
  readonly crashes: number;
  readonly eaten: number;
  /** The squares the last crash cost, for showing the loss. */
  readonly lost: readonly number[];
}
/** How long it is before it has eaten. */
export const FIRST_LENGTH = 3;

export function ahead(level: Level, cell: number, dir: Dir): number {
  const { size } = level;
  const row = Math.floor(cell / size);
  const col = cell % size;
  if (dir === UP) return ((row + size - 1) % size) * size + col;
  if (dir === DOWN) return ((row + 1) % size) * size + col;
  if (dir === LEFT) return row * size + ((col + size - 1) % size);
  return row * size + ((col + 1) % size);
}
export const opposite = (dir: Dir): Dir => ((dir + 2) % 4) as Dir;
const DIRS: readonly Dir[] = [UP, RIGHT, DOWN, LEFT];

/** How many squares it can go that way before a wall. */
export function run(level: Level, cell: number, dir: Dir): number {
  let n = 0;
  let at = ahead(level, cell, dir);
  while (n < level.size && !level.walls.has(at)) {
    n += 1;
    at = ahead(level, at, dir);
  }
  return n;
}

/** The fairest square to begin on: whichever key is first, the wall is as far off as it can be. */
export function startOf(level: Level): number {
  const middle = (level.size - 1) / 2;
  let best = -1;
  let score = -Infinity;
  for (let cell = 0; cell < level.size ** 2; cell += 1) {
    if (level.walls.has(cell)) continue;
    const least = Math.min(...DIRS.map((dir) => run(level, cell, dir)));
    const off = Math.hypot(
      Math.floor(cell / level.size) - middle,
      (cell % level.size) - middle,
    );
    const now = Math.min(least, 5) * 100 - off;
    if (now > score) {
      score = now;
      best = cell;
    }
  }
  return best;
}

function feed(
  level: Level,
  cells: readonly number[],
  food: Snake["food"],
  roll: () => number,
): Snake["food"] {
  const most = level.size > 10 ? 2 : 1;
  const out = [...food];
  while (out.length < most) {
    const taken = new Set([...cells, ...out.map(({ cell }) => cell)]);
    const open: number[] = [];
    for (let cell = 0; cell < level.size ** 2; cell += 1)
      if (!level.walls.has(cell) && !taken.has(cell)) open.push(cell);
    if (open.length === 0) break;
    out.push({
      cell: open[Math.floor(roll() * open.length)]!,
      is: TREATS[Math.floor(roll() * TREATS.length)]!,
    });
  }
  return out;
}

export function newSnake(
  level: Level,
  roll: () => number,
  at = startOf(level),
): Snake {
  const cells = Array.from({ length: FIRST_LENGTH }, () => at);
  return {
    cells,
    dir: null,
    turns: [],
    grow: 0,
    food: feed(level, cells, [], roll),
    best: FIRST_LENGTH,
    stalled: false,
    crashes: 0,
    eaten: 0,
    lost: [],
  };
}

const long = (snake: Snake): boolean => new Set(snake.cells).size > 1;

/** A key or a swipe. Two are remembered, so a quick turn and turn again both count. */
export function turn(level: Level, snake: Snake, dir: Dir): Snake {
  if (snake.dir === null)
    // A first key into a wall is not a first move.
    return level.walls.has(ahead(level, snake.cells[0]!, dir))
      ? snake
      : { ...snake, dir };
  const last = snake.turns.at(-1) ?? snake.dir;
  if (dir === last || (dir === opposite(last) && long(snake))) return snake;
  return snake.turns.length >= 2
    ? snake
    : { ...snake, turns: [...snake.turns, dir] };
}

/** One square on. */
export function stepSnake(
  level: Level,
  snake: Snake,
  roll: () => number,
): Snake {
  if (snake.dir === null) return snake;
  const head = snake.cells[0]!;
  const [asked, ...turns] = snake.turns;
  // A turn into a wall is not taken, so a key pressed a little early does no harm.
  const free =
    asked !== undefined && !level.walls.has(ahead(level, head, asked));
  const dir = free ? asked : snake.dir;
  const next = ahead(level, head, dir);
  if (level.walls.has(next)) {
    if (!snake.stalled) return { ...snake, dir, stalled: true, lost: [] };
    // It costs the length and never the game: it goes on at once, the way with the most room.
    const way = DIRS.filter((d) => d !== dir)
      .map((d) => ({
        d,
        far: run(level, head, d) - (d === opposite(dir) ? 0.5 : 0),
      }))
      .sort((a, b) => b.far - a.far)[0]!.d;
    return shrink(snake, head, way);
  }
  const body = snake.grow > 0 ? snake.cells : snake.cells.slice(0, -1);
  if (body.slice(0, -1).includes(next) && next !== head)
    return shrink({ ...snake, turns: free ? turns : [] }, head, dir);
  const meal = snake.food.find(({ cell }) => cell === next);
  const cells = [next, ...body];
  const length = snake.cells.length + (snake.grow > 0 ? 1 : 0);
  return {
    ...snake,
    cells,
    dir,
    turns: free
      ? turns
      : turns.length > 0
        ? turns
        : asked === undefined
          ? []
          : [asked],
    grow: Math.max(0, snake.grow - 1) + (meal === undefined ? 0 : 1),
    food:
      meal === undefined
        ? snake.food
        : feed(
            level,
            cells,
            snake.food.filter((one) => one !== meal),
            roll,
          ),
    eaten: snake.eaten + (meal === undefined ? 0 : 1),
    best: Math.max(snake.best, length),
    stalled: false,
    lost: [],
  };
}
function shrink(snake: Snake, head: number, dir: Dir): Snake {
  return {
    ...snake,
    cells: [head],
    dir,
    grow: FIRST_LENGTH - 1,
    stalled: false,
    crashes: snake.crashes + 1,
    turns: [],
    lost: snake.cells.slice(1).filter((cell) => cell !== head),
  };
}
