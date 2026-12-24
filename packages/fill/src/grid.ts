// The grid as the filler sees it: slots, and where they cross. "Slot" is the filler's own word for
// an entry's place (design/studio/LANGUAGE.md keeps it in here); every result says `Place`.

export type Direction = "across" | "down";

/** An entry's first square. The same shape as the document's `Place`. */
export interface Place {
  dir: Direction;
  row: number;
  col: number;
}

export interface Crossing {
  /** Letter position in this slot. */
  p: number;
  /** The slot that crosses there, and the letter position in it. */
  t: number;
  q: number;
  square: number;
}

export interface Slot {
  id: number;
  dir: Direction;
  row: number;
  col: number;
  squares: number[];
  /** Letter position of each square's first letter: they part company after a rebus. */
  offsets: number[];
  /** Letters in the word it holds. More than `squares.length` with a rebus. */
  L: number;
  /** Its letters so far, "." where open. */
  letters: string;
  cross: Crossing[];
}

export interface Grid {
  rows: number;
  cols: number;
  /** One value a square, by index: "." open, "#" black, else what is in it. */
  squares: string[];
  slots: Slot[];
  /** By square: its across slot and its down slot, or -1. */
  across: Int32Array;
  down: Int32Array;
}

export type Rebus = readonly (readonly [square: number, letters: string])[];

const LETTERS = /^[A-Z]+$/;

/**
 * Read a pattern. Slots are runs of two or more squares, every Across slot and then every Down
 * slot: the search breaks ties by this order. A square holding something no word list can spell,
 * such as a digit, stands as it is, and no slot runs through it.
 */
export function readGrid(pattern: readonly string[], rebus: Rebus = []): Grid {
  const rows = pattern.length;
  const cols = pattern[0]?.length ?? 0;
  if (!rows || !cols || pattern.some((r) => r.length !== cols))
    throw new Error("A pattern needs rows of one length.");
  const squares = pattern.flatMap((r) => r.split(""));
  for (const [i, letters] of rebus)
    if (squares[i] !== undefined && squares[i] !== "#" && letters)
      squares[i] = letters;

  const slots: Slot[] = [];
  const across = new Int32Array(rows * cols).fill(-1);
  const down = new Int32Array(rows * cols).fill(-1);
  const add = (dir: Direction, run: number[]) => {
    if (run.length < 2) return;
    const held = run.map((i) => squares[i]!);
    if (held.some((v) => v !== "." && !LETTERS.test(v))) return;
    const id = slots.length;
    const offsets: number[] = [];
    let L = 0;
    for (const v of held) {
      offsets.push(L);
      L += v.length;
    }
    const first = run[0]!;
    slots.push({
      id,
      dir,
      row: (first / cols) | 0,
      col: first % cols,
      squares: run,
      offsets,
      L,
      letters: held.join(""),
      cross: [],
    });
    for (const i of run) (dir === "across" ? across : down)[i] = id;
  };
  const lines = (dir: Direction, count: number, length: number) => {
    for (let a = 0; a < count; a++) {
      let run: number[] = [];
      for (let b = 0; b < length; b++) {
        const i = dir === "across" ? a * cols + b : b * cols + a;
        if (squares[i] === "#") {
          add(dir, run);
          run = [];
        } else run.push(i);
      }
      add(dir, run);
    }
  };
  lines("across", rows, cols);
  lines("down", cols, rows);

  for (const s of slots) {
    const other = s.dir === "across" ? down : across;
    s.squares.forEach((square, k) => {
      const t = other[square]!;
      // A rebus square's letters are set already: it constrains neither side.
      if (t < 0 || squares[square]!.length > 1) return;
      const o = slots[t]!;
      const q = o.offsets[o.squares.indexOf(square)]!;
      s.cross.push({ p: s.offsets[k]!, t, q, square });
    });
  }
  return { rows, cols, squares, slots, across, down };
}

export const placeOf = (s: {
  dir: Direction;
  row: number;
  col: number;
}): Place => ({ dir: s.dir, row: s.row, col: s.col });

export const samePlace = (a: Place, b: Place): boolean =>
  a.dir === b.dir && a.row === b.row && a.col === b.col;

export const isWhole = (s: Slot): boolean => !s.letters.includes(".");

/** "??TL?N": how the Studio writes an entry's letters. */
export const shownPattern = (letters: string): string =>
  letters.replaceAll(".", "?");

/** Rows of a grid given one value a square; a rebus is shown by its first letter. */
export function toRows(squares: readonly string[], cols: number): string[] {
  const out: string[] = [];
  for (let r = 0; r * cols < squares.length; r++)
    out.push(
      squares
        .slice(r * cols, (r + 1) * cols)
        .map((v) => v[0])
        .join(""),
    );
  return out;
}

export type Symmetry =
  | "none"
  | "rotational"
  | "quarterTurn"
  | "leftRight"
  | "upDown"
  | "diagonal"
  | "antiDiagonal";

/** Where a turn or a mirror takes a square. */
export interface Turn {
  readonly to: (row: number, col: number) => [row: number, col: number];
  /** It swaps rows and columns, so an Across entry lands on a Down one. */
  readonly crosses: boolean;
}

/** Every turn and mirror a symmetry asks for, leaving out the one that changes nothing. */
export function turnsOf(
  rows: number,
  cols: number,
  symmetry: Symmetry,
): readonly Turn[] {
  const R = rows - 1;
  const C = cols - 1;
  const halfTurn: Turn = { to: (r, c) => [R - r, C - c], crosses: false };
  switch (symmetry) {
    case "none":
      return [];
    case "rotational":
      return [halfTurn];
    case "leftRight":
      return [{ to: (r, c) => [r, C - c], crosses: false }];
    case "upDown":
      return [{ to: (r, c) => [R - r, c], crosses: false }];
  }
  // The rest need a square grid. On any other, a quarter turn is a half turn.
  if (rows !== cols) return symmetry === "quarterTurn" ? [halfTurn] : [];
  switch (symmetry) {
    case "quarterTurn":
      return [
        { to: (r, c) => [c, C - r], crosses: true },
        halfTurn,
        { to: (r, c) => [R - c, r], crosses: true },
      ];
    case "diagonal":
      return [{ to: (r, c) => [c, r], crosses: true }];
    case "antiDiagonal":
      return [{ to: (r, c) => [R - c, C - r], crosses: true }];
  }
}

/** A square and the squares that must match it, itself first. */
export function withPartners(
  square: number,
  rows: number,
  cols: number,
  symmetry: Symmetry,
): number[] {
  const row = (square / cols) | 0;
  const col = square % cols;
  const partners = turnsOf(rows, cols, symmetry).map(({ to }) => {
    const [r, c] = to(row, col);
    return r * cols + c;
  });
  return [...new Set([square, ...partners])];
}

/** Every open square in runs of `min` or more both ways, and all of them joined up. */
export function soundPattern(
  squares: readonly string[],
  rows: number,
  cols: number,
  rules: { min: number; uncheckedAllowed: boolean },
): boolean {
  const open = (i: number) => squares[i] !== "#";
  const runOk = (n: number) =>
    n === 0 || n >= rules.min || (n === 1 && rules.uncheckedAllowed);
  for (let r = 0; r < rows; r++) {
    let n = 0;
    for (let c = 0; c < cols; c++) {
      if (open(r * cols + c)) n++;
      else if (!runOk(n)) return false;
      else n = 0;
    }
    if (!runOk(n)) return false;
  }
  for (let c = 0; c < cols; c++) {
    let n = 0;
    for (let r = 0; r < rows; r++) {
      if (open(r * cols + c)) n++;
      else if (!runOk(n)) return false;
      else n = 0;
    }
    if (!runOk(n)) return false;
  }
  return joined(rows, cols, open, open);
}

/** Do all `counted` squares join up through `passable` ones? False when there are none. */
export function joined(
  rows: number,
  cols: number,
  counted: (i: number) => boolean,
  passable: (i: number) => boolean,
): boolean {
  const N = rows * cols;
  let start = -1;
  let total = 0;
  for (let i = 0; i < N; i++)
    if (counted(i)) {
      total++;
      if (start < 0) start = i;
    }
  if (start < 0) return false;
  const seen = new Uint8Array(N);
  seen[start] = 1;
  const stack = [start];
  let got = 1;
  const visit = (i: number) => {
    if (seen[i] || !passable(i)) return;
    seen[i] = 1;
    if (counted(i)) got++;
    stack.push(i);
  };
  while (stack.length) {
    const x = stack.pop()!;
    const c = x % cols;
    if (x >= cols) visit(x - cols);
    if (x < N - cols) visit(x + cols);
    if (c > 0) visit(x - 1);
    if (c < cols - 1) visit(x + 1);
  }
  return got === total;
}
