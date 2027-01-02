// The crossword on the help's first page, with a word for each article. It is made for the articles somebody
// has, so one they do not have leaves no hole and no missing number.
//
// Many grids are tried, each by putting one word after another where it crosses what is there, and the best
// is kept. What looks random comes from a fixed seed, so the same words always make the same grid.

import type { Direction } from "@crossy/engine";

export interface Word {
  readonly slug: string;
  readonly letters: string;
  readonly group: string;
  /** The word stands before the others of its group. */
  readonly leads: boolean;
}

export interface CrosswordEntry {
  readonly slug: string;
  readonly number: number;
  readonly direction: Direction;
  /** From 0, along each row. */
  readonly squares: readonly number[];
}

export interface Crossword {
  readonly cols: number;
  readonly rows: number;
  readonly letters: Readonly<Record<number, string>>;
  /** In the order of their first squares. */
  readonly entries: readonly CrosswordEntry[];
}

const MAX = { cols: 12, rows: 15 };
const TRIES = 1000;
const SEED = 20_270_101;

interface Placed {
  readonly word: Word;
  readonly row: number;
  readonly col: number;
  readonly direction: Direction;
}
/** Letters by place. Places may be less than 0 until the grid is done. */
type Sheet = Map<string, string>;
const at = (row: number, col: number): string => `${row} ${col}`;

export function crosswordOf(words: readonly Word[]): Crossword {
  if (words.length === 0) return { cols: 0, rows: 0, letters: {}, entries: [] };
  const sorted = [...words].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const random = randomFrom(SEED);
  let best: { crossword: Crossword; cost: number } | null = null;
  for (let i = 0; i < TRIES; i += 1) {
    const leadsFirst = shuffled(sorted, random).sort(
      (a, b) => Number(b.leads) - Number(a.leads),
    );
    const placed = attempt(leadsFirst, random);
    if (placed === null) continue;
    // Turned about its diagonal a grid reads in another order, so each is two to choose from.
    for (const one of [placed, placed.map(turned)]) {
      if (!fits(one)) continue;
      const crossword = numbered(one);
      const cost = costOf(crossword, sorted);
      if (best === null || cost < best.cost) best = { crossword, cost };
    }
  }
  if (best === null)
    throw new Error(
      `No crossword of ${MAX.cols} by ${MAX.rows} holds these words: ${sorted.map((one) => one.letters).join(", ")}. Give an article a shorter entry.`,
    );
  return best.crossword;
}

/** Every word on one sheet, or null when one has no place left. */
function attempt(
  words: readonly Word[],
  random: () => number,
): readonly Placed[] | null {
  const sheet: Sheet = new Map();
  const placed: Placed[] = [];
  const left = [...words];
  while (left.length > 0) {
    // The first word that can cross what is there. When none can, the next stands apart.
    const crossing = left
      .map((word) => ({ word, places: placesFor(word, sheet, placed) }))
      .find(({ places }) => places.length > 0);
    const word = crossing?.word ?? left[0]!;
    const places = crossing?.places ?? apart(word, placed);
    const fitting = places.filter(
      (one) => leadsStandFirst(one, placed) && fits([...placed, one]),
    );
    if (fitting.length === 0) return null;
    const chosen = fitting[Math.floor(random() * fitting.length)]!;
    placed.push(chosen);
    squaresOf(chosen).forEach(([row, col], i) =>
      sheet.set(at(row, col), word.letters[i]!),
    );
    left.splice(left.indexOf(word), 1);
  }
  return placed;
}

const turned = (one: Placed): Placed => ({
  word: one.word,
  row: one.col,
  col: one.row,
  direction: one.direction === "across" ? "down" : "across",
});

const stepOf = (direction: Direction): readonly [number, number] =>
  direction === "across" ? [0, 1] : [1, 0];

function squaresOf({ word, row, col, direction }: Placed) {
  const [down, right] = stepOf(direction);
  return [...word.letters].map(
    (_, i) => [row + down * i, col + right * i] as const,
  );
}

/** Wherever a word crosses one that is there, touching nothing else. */
function placesFor(
  word: Word,
  sheet: Sheet,
  placed: readonly Placed[],
): readonly Placed[] {
  return placed.flatMap((other) =>
    squaresOf(other).flatMap(([row, col], i) =>
      [...word.letters].flatMap((letter, j): Placed[] => {
        if (letter !== other.word.letters[i]) return [];
        const direction = other.direction === "across" ? "down" : "across";
        const [down, right] = stepOf(direction);
        const place = {
          word,
          direction,
          row: row - down * j,
          col: col - right * j,
        } as const;
        return standsClear(place, sheet) ? [place] : [];
      }),
    ),
  );
}

/** Whether a word makes no run of letters but its own: nothing before or after it, and nothing beside a
 * square that it does not cross there. */
function standsClear(place: Placed, sheet: Sheet): boolean {
  const [down, right] = stepOf(place.direction);
  const squares = squaresOf(place);
  const [firstRow, firstCol] = squares[0]!;
  const [lastRow, lastCol] = squares.at(-1)!;
  if (
    sheet.has(at(firstRow - down, firstCol - right)) ||
    sheet.has(at(lastRow + down, lastCol + right))
  )
    return false;
  return squares.every(([row, col], i) => {
    const there = sheet.get(at(row, col));
    return there === undefined
      ? !sheet.has(at(row + right, col + down)) &&
          !sheet.has(at(row - right, col - down))
      : there === place.word.letters[i];
  });
}

/** Whether no lead is read after another word of its group, with this word in its place. */
const leadsStandFirst = (place: Placed, placed: readonly Placed[]): boolean =>
  placed
    .filter((other) => other.word.group === place.word.group)
    .every((other) =>
      place.word.leads
        ? readBefore(place, other)
        : !other.word.leads || readBefore(other, place),
    );
const readBefore = (a: Placed, b: Placed): boolean =>
  a.row < b.row || (a.row === b.row && a.col <= b.col);

/** Under everything that is there, with a row between. */
function apart(word: Word, placed: readonly Placed[]): readonly Placed[] {
  const rows = placed.flatMap((one) => squaresOf(one).map(([row]) => row));
  const row = placed.length === 0 ? 0 : Math.max(...rows) + 2;
  return [{ word, row, col: 0, direction: "across" }];
}

function boundsOf(placed: readonly Placed[]) {
  const squares = placed.flatMap(squaresOf);
  const rows = squares.map(([row]) => row);
  const cols = squares.map(([, col]) => col);
  const [top, left] = [Math.min(...rows), Math.min(...cols)];
  return {
    top,
    left,
    rows: Math.max(...rows) - top + 1,
    cols: Math.max(...cols) - left + 1,
  };
}

function fits(placed: readonly Placed[]): boolean {
  const { rows, cols } = boundsOf(placed);
  return rows <= MAX.rows && cols <= MAX.cols;
}

function numbered(placed: readonly Placed[]): Crossword {
  const { top, left, rows, cols } = boundsOf(placed);
  const letters: Record<number, string> = {};
  const entries = placed
    .map((one) => {
      const squares = squaresOf(one).map(
        ([row, col]) => (row - top) * cols + col - left,
      );
      squares.forEach((square, i) => (letters[square] = one.word.letters[i]!));
      return { slug: one.word.slug, direction: one.direction, squares };
    })
    .sort((a, b) => a.squares[0]! - b.squares[0]!);
  // Two words that start on one square share its number, as in any crossword.
  const starts = [...new Set(entries.map((one) => one.squares[0]!))];
  return {
    cols,
    rows,
    letters,
    entries: entries.map((one) => ({
      ...one,
      number: starts.indexOf(one.squares[0]!) + 1,
    })),
  };
}

/** What is wrong with a grid, and how much each thing matters: a lead that does not stand first above all,
 * then words standing apart, then empty room. */
function costOf(
  { cols, rows, letters, entries }: Crossword,
  words: readonly Word[],
): number {
  const numberOf = new Map(entries.map((one) => [one.slug, one.number]));
  const late = words
    .filter((one) => one.leads)
    .flatMap((lead) =>
      words.filter(
        (one) =>
          one.group === lead.group &&
          numberOf.get(one.slug)! < numberOf.get(lead.slug)!,
      ),
    ).length;
  const spelled = words.reduce((n, one) => n + one.letters.length, 0);
  const crossings = spelled - Object.keys(letters).length;
  const pieces = piecesOf(entries);
  return late * 1000 + (pieces - 1) * 100 + cols * rows - crossings * 4;
}

/** How many pieces the words are in, where two that cross are in one. */
function piecesOf(entries: readonly CrosswordEntry[]): number {
  const left = entries.map((one) => new Set(one.squares));
  let pieces = 0;
  while (left.length > 0) {
    pieces += 1;
    const piece = [left.pop()!];
    for (const words of piece)
      for (const other of left.filter((one) =>
        [...one].some((square) => words.has(square)),
      )) {
        piece.push(other);
        left.splice(left.indexOf(other), 1);
      }
  }
  return pieces;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  return items
    .map((item) => ({ item, by: random() }))
    .sort((a, b) => a.by - b.by)
    .map(({ item }) => item);
}

/** Numbers from 0 to 1 that are the same every time (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}
