// Everything worked out from a document (INV-S3): the slices the grid draws (design/studio/GRID.md,
// section 14) and the entries the panels list (ARCHITECTURE.md, section 11).
import { numberGrid } from "@crossy/engine";
import type { Direction, Entry, Pattern, Structure } from "@crossy/engine";
import { fromFill } from "@crossy/protocol/studio";
import type {
  Dir,
  Letters,
  Place,
  StudioDocument,
  Symmetry,
} from "@crossy/protocol/studio";
import { clueText, shownClue } from "./clue";
import { partnersOf } from "./symmetry";

export interface Shape {
  readonly cols: number;
  readonly rows: number;
}

/** What the grid draws. Each field keeps its identity until its own content changes. */
export interface GridSlices {
  readonly shape: Shape;
  /** Replaced only when a black square, a void or a bar changes. */
  readonly pattern: Pattern;
  /** Replaced only with the pattern. */
  readonly structure: Structure;
  readonly letters: ReadonlyMap<number, string>;
  /** Suggested letters. */
  readonly suggested: ReadonlySet<number>;
  /**
   * Black squares to draw gray: the Studio put them in, the maker has not accepted them, and nothing
   * holds them. A black square is held, and drawn as the maker's own, while it or a partner of it closes
   * an entry made only of the maker's letters, or while a partner of it is the maker's.
   */
  readonly suggestedBlocks: ReadonlySet<number>;
  readonly given: ReadonlySet<number>;
  readonly circled: ReadonlySet<number>;
  readonly shaded: ReadonlySet<number>;
  /** The first square of each entry whose answer has a private note. */
  readonly notes: ReadonlySet<number>;
  /** Entries whose every square is locked, and locked squares in none of them. */
  readonly lockedEntries: readonly Entry[];
  readonly loneLocks: ReadonlySet<number>;
  /** Squares of theme entries and the revealer. */
  readonly themeSquares: ReadonlySet<number>;
  readonly symmetry: Symmetry;
  /** Where a black square here would also go, under the puzzle's symmetry. Replaced only with the
   * shape or the symmetry. */
  readonly partnersOf: (square: number) => readonly number[];
}

/** One entry, as a panel reads it. */
export interface EntryView {
  readonly dir: Dir;
  readonly row: number;
  readonly col: number;
  readonly number: number;
  readonly squares: readonly number[];
  /** Null until every square has a letter. */
  readonly letters: Letters | null;
  /** "??TL?N": a blank is a ?. */
  readonly pattern: string;
  /** The entries that share a square with this one, square by square, as indexes into `entries`. */
  readonly crossings: readonly number[];
  readonly locked: boolean;
  readonly themeEntry: boolean;
  readonly revealer: boolean;
  /** The clue this answer has (`shownClue`), as plain text. */
  readonly clue: {
    readonly id: string;
    readonly text: string;
    readonly state: "draft" | "final";
    readonly accepted: boolean;
  } | null;
  /** Letters of the answers last worked on here, whose clues can be offered. */
  readonly offers: readonly Letters[];
}

/** The plain counts a panel shows. */
export interface PuzzleNumbers {
  /** How many entries the grid has. */
  readonly wordCount: number;
  readonly blackSquares: number;
  /** Squares that take a letter, and how many have one. */
  readonly openSquares: number;
  readonly filledSquares: number;
  readonly filledEntries: number;
  readonly cluedEntries: number;
  readonly suggestedSquares: number;
  /** Squares in only one entry. */
  readonly uncheckedSquares: number;
}

export interface PuzzleView {
  readonly slices: GridSlices;
  /** Across then down, each by number. */
  readonly entries: readonly EntryView[];
  readonly numbers: PuzzleNumbers;
  /** Answers no entry spells, in letter order: theme entries waiting for a place, clues whose
   * answer went. */
  readonly notInGrid: readonly Letters[];
}

type Equal<T> = (a: T, b: T) => boolean;
/** `next`, or `last` when it holds the same things. */
const keep = <T>(last: T | undefined, next: T, equal: Equal<T>): T =>
  last !== undefined && equal(last, next) ? last : next;

const sameSet: Equal<ReadonlySet<number>> = (a, b) => {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
};
const sameMap: Equal<ReadonlyMap<number, unknown>> = (a, b) => {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
};
const sameList: Equal<readonly unknown[]> = (a, b) =>
  a.length === b.length && a.every((value, i) => value === b[i]);
const sameFields = <T extends object>(a: T, b: T): boolean =>
  (Object.keys(b) as (keyof T)[]).every((key) => a[key] === b[key]);

const NO_VOIDS: ReadonlySet<number> = new Set();
const NO_BARS: ReadonlyMap<number, 1 | 2 | 3> = new Map();
const samePattern: Equal<Pattern> = (a, b) =>
  a.cols === b.cols &&
  a.rows === b.rows &&
  sameSet(a.blocks, b.blocks) &&
  sameSet(a.voids ?? NO_VOIDS, b.voids ?? NO_VOIDS) &&
  sameMap(a.bars ?? NO_BARS, b.bars ?? NO_BARS);

const placeKey = ({ dir, row, col }: Place): string => `${dir}/${row}/${col}`;
const crossing = (direction: Direction): Direction =>
  direction === "across" ? "down" : "across";

/** The black squares that close an entry: the one before its first square and the one after its last. */
export function closingBlocks(
  { rows, cols, blocks }: Pattern,
  { direction, squares }: Pick<Entry, "direction" | "squares">,
): number[] {
  const [first, last] = [squares[0]!, squares.at(-1)!];
  const ends =
    direction === "across"
      ? [
          ...(first % cols > 0 ? [first - 1] : []),
          ...(last % cols < cols - 1 ? [last + 1] : []),
        ]
      : [first - cols, last + cols].filter((i) => i >= 0 && i < rows * cols);
  return ends.filter((i) => blocks.has(i));
}

/** The number of the entry that starts at a place today. */
export function numberAt(
  { shape, structure }: Pick<GridSlices, "shape" | "structure">,
  { dir, row, col }: Place,
): number | undefined {
  if (row >= shape.rows || col >= shape.cols) return undefined;
  const square = row * shape.cols + col;
  const entry = structure.entryAt(square, dir);
  return entry?.squares[0] === square ? entry.number : undefined;
}

/**
 * Work out the view. Given the view before the last change, everything whose content is the same
 * keeps its identity, so comparing with === is the whole change test for a layer or a row.
 */
export function derive(
  document: StudioDocument,
  previous?: PuzzleView,
): PuzzleView {
  const { rows, cols, squares } = document.grid;
  const { symmetry } = document.rules;
  const last = previous?.slices;

  const blocks = new Set<number>();
  const gray = new Set<number>();
  const voids = new Set<number>();
  const bars = new Map<number, 1 | 2 | 3>();
  const letters = new Map<number, string>();
  const suggested = new Set<number>();
  const given = new Set<number>();
  const circled = new Set<number>();
  const shaded = new Set<number>();
  const locked = new Set<number>();
  squares.forEach((square, i) => {
    if (square.kind === "block") {
      blocks.add(i);
      if (square.suggested) gray.add(i);
    } else if (square.kind === "void") voids.add(i);
    else {
      const sides = (square.barRight ? 1 : 0) + (square.barBelow ? 2 : 0);
      if (sides !== 0) bars.set(i, sides as 1 | 2 | 3);
      if (square.fill !== undefined) letters.set(i, fromFill(square.fill));
      if (square.suggested) suggested.add(i);
      if (square.given) given.add(i);
      if (square.circle) circled.add(i);
      if (square.shade !== undefined) shaded.add(i);
      if (square.locked) locked.add(i);
    }
  });

  const shape = keep(last?.shape, { rows, cols }, sameFields);
  const pattern = keep(
    last?.pattern,
    { rows, cols, blocks, voids, bars },
    samePattern,
  );
  const patternKept = last !== undefined && pattern === last.pattern;
  const structure = patternKept ? last.structure : numberGrid(pattern);
  const inOrder = [...structure.across, ...structure.down];

  // The black squares that hold their partners: the maker's, and those that close a word of theirs.
  const holds = new Set([...blocks].filter((i) => !gray.has(i)));
  if (gray.size > 0)
    for (const entry of inOrder)
      if (entry.squares.every((i) => letters.has(i) && !suggested.has(i)))
        for (const i of closingBlocks(pattern, entry)) holds.add(i);
  const suggestedBlocks = new Set(
    [...gray].filter(
      (i) => ![i, ...partnersOf(shape, symmetry, i)].some((n) => holds.has(n)),
    ),
  );

  const before = patternKept ? previous?.entries : undefined;

  const offersAt = new Map<string, Letters[]>();
  for (const key of Object.keys(document.answers).sort()) {
    const { lastEntry, clues } = document.answers[key]!;
    if (lastEntry === undefined || clues.length === 0) continue;
    const place = placeKey(lastEntry);
    offersAt.set(place, [...(offersAt.get(place) ?? []), key]);
  }

  const indexOf = new Map(inOrder.map((entry, i) => [entry, i]));
  const spelled = new Set<Letters>();
  const themeSquares = new Set<number>();
  const notes = new Set<number>();
  const numberOf = (place: Place) => numberAt({ shape, structure }, place);
  const entries = inOrder.map((entry, i): EntryView => {
    const first = entry.squares[0]!;
    const place: Place = {
      dir: entry.direction,
      row: Math.floor(first / cols),
      col: first % cols,
    };
    const values = entry.squares.map((square) => letters.get(square));
    const word = values.includes(undefined) ? null : values.join("");
    const record = word === null ? undefined : document.answers[word];
    if (word !== null) spelled.add(word);
    if (record?.themeEntry || record?.revealer)
      for (const square of entry.squares) themeSquares.add(square);
    if (record?.note !== undefined) notes.add(first);
    const clue = record === undefined ? undefined : shownClue(record);
    const was = before?.[i];
    const next: EntryView = {
      ...place,
      number: entry.number,
      squares: entry.squares,
      letters: word,
      pattern: values.map((value) => value ?? "?").join(""),
      crossings:
        was?.crossings ??
        entry.squares.flatMap((square) => {
          const other = structure.entryAt(square, crossing(entry.direction));
          return other === undefined ? [] : [indexOf.get(other)!];
        }),
      locked: entry.squares.every((square) => locked.has(square)),
      themeEntry: record?.themeEntry === true,
      revealer: record?.revealer === true,
      clue:
        clue === undefined
          ? null
          : keep(
              was?.clue ?? undefined,
              {
                id: clue.id,
                text: clueText(clue.parts, numberOf),
                state: clue.id === record?.final ? "final" : "draft",
                accepted: clue.accepted,
              },
              sameFields,
            ),
      offers: keep(
        was?.offers,
        record === undefined ? (offersAt.get(placeKey(place)) ?? []) : [],
        sameList,
      ),
    };
    return keep(was, next, sameFields);
  });

  const lockedEntries = inOrder.filter((_, i) => entries[i]!.locked);
  const inLockedEntry = new Set(lockedEntries.flatMap((e) => e.squares));
  const numbers: PuzzleNumbers = {
    wordCount: entries.length,
    blackSquares: blocks.size,
    openSquares: squares.length - blocks.size - voids.size,
    filledSquares: letters.size,
    filledEntries: entries.filter((entry) => entry.letters !== null).length,
    cluedEntries: entries.filter((entry) => entry.clue !== null).length,
    suggestedSquares: suggested.size,
    uncheckedSquares: squares.filter(
      (_, i) =>
        (structure.entryAt(i, "across") === undefined) !==
        (structure.entryAt(i, "down") === undefined),
    ).length,
  };

  return {
    slices: {
      shape,
      pattern,
      structure,
      letters: keep(last?.letters, letters, sameMap),
      suggested: keep(last?.suggested, suggested, sameSet),
      suggestedBlocks: keep(last?.suggestedBlocks, suggestedBlocks, sameSet),
      given: keep(last?.given, given, sameSet),
      circled: keep(last?.circled, circled, sameSet),
      shaded: keep(last?.shaded, shaded, sameSet),
      notes: keep(last?.notes, notes, sameSet),
      lockedEntries: keep(last?.lockedEntries, lockedEntries, sameList),
      loneLocks: keep(
        last?.loneLocks,
        new Set([...locked].filter((square) => !inLockedEntry.has(square))),
        sameSet,
      ),
      themeSquares: keep(last?.themeSquares, themeSquares, sameSet),
      symmetry,
      partnersOf:
        last?.shape === shape && last.symmetry === symmetry
          ? last.partnersOf
          : (square) => partnersOf(shape, symmetry, square),
    },
    entries: keep(previous?.entries, entries, sameList),
    numbers: keep(previous?.numbers, numbers, sameFields),
    notInGrid: keep(
      previous?.notInGrid,
      Object.keys(document.answers)
        .filter((key) => !spelled.has(key))
        .sort(),
      sameList,
    ),
  };
}
