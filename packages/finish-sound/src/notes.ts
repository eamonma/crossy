// The notes a finished puzzle plays, read from its black squares (vectors/finish-sound/README.md). Never a
// letter, so nothing here could tell one (INV-6).

/** What of a puzzle is read. Squares are counted from 0 along each row. */
export interface Grid {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
}

export interface Note {
  /** As MIDI numbers it, which is also the name of its file. */
  readonly note: number;
  /** Milliseconds after the piece begins. */
  readonly at: number;
  /** What its file is multiplied by in each ear. */
  readonly left: number;
  readonly right: number;
  /** The squares it is read from, in the order they are read. */
  readonly squares: readonly number[];
}

const D = 74;
const A = 81;
const UP = [0, 2, 5, 7, 10, 12, 14];
const DOWN = [0, 2, 7, 9, 12, 14];
/** A puzzle this small one way is read by its columns too. */
const SMALL = 8;

/** When a note is struck, and how loud in each ear. */
type Beat = readonly [at: number, left: number, right: number];
const BEATS: readonly Beat[] = [
  [10, 0.784, 0.527],
  [170, 0.569, 0.422],
  [335, 0.548, 0.449],
  [510, 0.525, 0.476],
  [720, 0.66, 0.677],
  [905, 0.467, 0.533],
  [1105, 0.435, 0.56],
  [1335, 0.397, 0.587],
];
const SMALL_BEATS: readonly Beat[] = [
  [10, 0.784, 0.527],
  [235, 0.561, 0.433],
  [475, 0.53, 0.471],
  [720, 0.66, 0.677],
  [985, 0.454, 0.544],
  [1300, 0.403, 0.583],
];

const among = (scale: readonly number[], step: number): number =>
  scale[Math.min(scale.length - 1, step)]!;
const up = (step: number): number => D + among(UP, step);
const down = (step: number): number => A - among(DOWN, step);

/** Every note there is a file for, the lowest first. */
export const NOTES: readonly number[] = [
  ...new Set([...UP.map((by) => D + by), ...DOWN.map((by) => A - by)]),
].sort((a, b) => a - b);

/** The `k`th of `of` lines spread evenly over `count`. */
const spread = (count: number, k: number, of: number): number =>
  Math.round((k * (count - 1)) / (of - 1));

const count = (length: number): number[] => Array.from({ length }, (_, i) => i);

export function readNotes({ cols, rows, blocks }: Grid): Note[] {
  const row = (r: number): number[] => count(cols).map((c) => r * cols + c);
  const column = (c: number): number[] => count(rows).map((r) => r * cols + c);
  /** From the first square of a line that is not black up to the next that is. */
  const run = (line: readonly number[]): readonly number[] => {
    const from = line.findIndex((cell) => !blocks.has(cell));
    if (from < 0) return [];
    const to = line.findIndex((cell, i) => i > from && blocks.has(cell));
    return line.slice(from, to < 0 ? undefined : to);
  };
  const struck = (
    [at, left, right]: Beat,
    note: number,
    squares: readonly number[],
  ): Note => ({ note, at, left, right, squares });

  if (Math.min(cols, rows) <= SMALL)
    return SMALL_BEATS.flatMap((beat, i) => {
      const k = i % 3;
      const across = i < 3;
      const line = across
        ? row(spread(rows, k, 3))
        : column(spread(cols, k, 3)).reverse();
      const squares = run(line);
      if (squares.length === 0) return [];
      const step = k + line.length - squares.length;
      return [struck(beat, across ? up(step) : down(step), squares)];
    });

  let rested = false;
  return BEATS.flatMap((beat, i) => {
    const r = spread(rows, i, BEATS.length);
    const above = r < (rows - 1) / 2;
    const squares = run(above ? row(r) : row(r).reverse());
    rested = !rested && (squares.length === 0 || squares.length === cols);
    if (rested || squares.length === 0) return [];
    const step = Math.max(1, squares.length - 2);
    return [struck(beat, above ? up(step) : down(step), squares)];
  });
}
