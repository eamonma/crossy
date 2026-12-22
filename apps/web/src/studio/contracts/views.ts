// What the document looks like to the screens that read it: the slices the grid draws
// (design/studio/GRID.md, section 14) and the entries the panels list (ARCHITECTURE.md, section
// 11). Read only. Every slice keeps its identity until its own content changes, so comparing two
// with === is the whole change test.
import type { Direction, Grid } from "@crossy/engine";
import type { Dir, Letters, Place } from "./document";

// Pattern, Entry and Structure are the engine's (GRID.md, section 6). They are declared here
// until `@crossy/engine` exports them, and then re-exported.
export interface Pattern extends Grid {
  /** Squares that are not part of the grid. */
  readonly voids?: ReadonlySet<number>;
  /** A bar on a square's right edge (1), its bottom edge (2), or both (3). */
  readonly bars?: ReadonlyMap<number, 1 | 2 | 3>;
}
export interface Entry {
  readonly number: number;
  readonly direction: Direction;
  readonly squares: readonly number[];
}
export interface Structure {
  readonly numbers: ReadonlyMap<number, number>;
  readonly across: readonly Entry[];
  readonly down: readonly Entry[];
  /** The entry through a square; undefined for a black square or a run of one. */
  entryAt(square: number, direction: Direction): Entry | undefined;
}

export interface Shape {
  readonly cols: number;
  readonly rows: number;
}

export interface GridSlices {
  readonly shape: Shape;
  /** Replaced only when a black square, a void or a bar changes. */
  readonly pattern: Pattern;
  /** Replaced only with the pattern. */
  readonly structure: Structure;
  readonly letters: ReadonlyMap<number, string>;
  readonly suggested: ReadonlySet<number>;
  readonly given: ReadonlySet<number>;
  readonly circled: ReadonlySet<number>;
  readonly shaded: ReadonlySet<number>;
  readonly notes: ReadonlySet<number>;
  /** Entries whose every square is locked, and locked squares in none of them. */
  readonly lockedEntries: readonly Entry[];
  readonly loneLocks: ReadonlySet<number>;
  readonly themeSquares: ReadonlySet<number>;
  /** Where a black square here would also go, under the puzzle's symmetry. */
  partnersOf(square: number): readonly number[];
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
  /** The entries that share a square with this one, as indexes into `entries`. */
  readonly crossings: readonly number[];
  readonly locked: boolean;
  readonly themeEntry: boolean;
  readonly revealer: boolean;
  readonly clue: {
    readonly text: string;
    readonly state: "none" | "draft" | "final";
    readonly accepted: boolean;
  } | null;
  /** Letters of the answers last worked on here, whose clues can be offered (INV-S1). */
  readonly offers: readonly Letters[];
}

/** Everything worked out from a document. */
export interface PuzzleView {
  readonly slices: GridSlices;
  /** Across then down, each by number. */
  readonly entries: readonly EntryView[];
  readonly numbers: PuzzleNumbers;
  /** Answers no entry spells: theme entries waiting for a place, clues whose answer went. */
  readonly notInGrid: readonly Letters[];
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

/** An error or a warning, as a code with its facts. The words are the copy catalog's. */
interface Finding {
  readonly code: string;
  readonly squares?: readonly number[];
  readonly entries?: readonly Place[];
  readonly letters?: readonly Letters[];
  readonly clueId?: string;
  readonly data?: Readonly<Record<string, string | number>>;
}
/** Must be fixed before publishing. */
export type Problem = Finding;
/** Can be ignored. */
export type Warning = Finding;
