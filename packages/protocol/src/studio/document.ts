// A puzzle being made, as it is saved (design/studio/ARCHITECTURE.md, section 3): one JSON
// document, saved whole. Entries, numbers and crossings are worked out from the squares and never
// stored (INV-S3); packages/studio does that and holds every rule. Treat a document as unchanging:
// `apply` returns a new one that shares what did not change.
import type { Fill } from "./fill";

/** An answer's letters: A to Z and 0 to 9, ASCII upper case, two or more. */
export type Letters = string;
export type Dir = "across" | "down";
/** An entry's first square and direction. True for one grid pattern only. */
export interface Place {
  dir: Dir;
  row: number;
  col: number;
}

export interface StudioDocument {
  /** 2 is what a suggested black square needs. This Crossy reads it, and makes puzzles of 1 until every
   * part of Crossy that reads one does too (ARCHITECTURE.md, section 4.5). */
  schemaVersion: 1 | 2;
  /** Other kinds of puzzle would be other types, with documents of their own. */
  type: "crossword";
  rules: Rules;
  /** Row by row, like the rest of Crossy. */
  grid: { rows: number; cols: number; squares: Square[] };
  /** What the maker has written about each answer, by its letters (INV-S1). */
  answers: Record<Letters, AnswerRecord>;
  /** Published with the puzzle. */
  meta: Meta;
  autofill: AutofillSettings;
  /** The maker's private notes. Never published. */
  notes?: string;
}

export type Square = Block | { kind: "void" } | OpenSquare;
/** A black square. */
export interface Block {
  kind: "block";
  /** The Studio put it there and the maker has not accepted it. */
  suggested?: true;
}
export interface OpenSquare {
  kind: "open";
  fill?: Fill;
  /** Autofill put it there and the maker has not accepted it. */
  suggested?: true;
  /** Which autofill run placed it (`autofill.runs`). */
  run?: number;
  /** Autofill and fixes leave it alone. */
  locked?: true;
  /** Shown to the solver from the start. */
  given?: true;
  circle?: true;
  /** A named shade, or "#rrggbb" kept from an imported file. */
  shade?: string;
  /** A bar between this square and the one to its right. */
  barRight?: true;
  barBelow?: true;
}

export interface AnswerRecord {
  /** The answer as written: "ice cream" for ICECREAM. */
  answer?: string;
  /** Only to overrule the count worked out from `answer`. */
  enumeration?: string;
  /** Candidates, in the maker's order. */
  clues: Clue[];
  /** The id of the clue the maker is done with. */
  final?: string;
  themeEntry?: true;
  revealer?: true;
  /** A theme entry that must be in the grid, or one to place if it fits. */
  required?: boolean;
  /** For the solver, after solving. */
  explanation?: string;
  /** Private. */
  note?: string;
  /** Where the maker last worked on this record: for offers only. */
  lastEntry?: Place;
}

export type ClueSource =
  "maker" | "clueBook" | "dictionary" | "suggested" | "import";
export interface Clue {
  id: string;
  parts: CluePart[];
  source: ClueSource;
  /** True for the maker's own; otherwise set by accepting it. */
  accepted: boolean;
  /** Which book, dictionary or service it came from. */
  from?: { name: string; version?: string; at?: string };
  /** The maker changed the text after it arrived. */
  edited?: true;
  difficulty?: 1 | 2 | 3;
  ignoredWarnings?: string[];
}
/**
 * A run of styled text (PROTOCOL.md section 12), or another entry, read with today's number.
 * `was` is the answer it had when the reference was made. A `short` one is the number alone, so
 * "20- and 53 Across" keeps both numbers right.
 */
export type CluePart =
  | { t: string; s?: ("b" | "i" | "sub" | "sup")[] }
  | { ref: Place; was?: Letters; short?: true };

export interface Meta {
  title: string;
  byline: string;
  editor?: string;
  copyright?: string;
  /** A note shown to solvers. */
  blurb?: string;
  /** An ISO date. */
  date?: string;
}

export type Preset =
  | "american"
  | "mini"
  | "themeless"
  | "britishBlocked"
  | "britishBarred"
  | "custom";
export type Symmetry =
  | "none"
  | "rotational"
  | "quarterTurn"
  | "leftRight"
  | "upDown"
  | "diagonal"
  | "antiDiagonal";
/** What the grid should be. Breaking a rule is a warning and never stops an edit. */
export interface Rules {
  preset: Preset;
  symmetry: Symmetry;
  minEntryLength: number;
  uncheckedAllowed: boolean;
  /** Every part of the grid can be reached from every other. */
  connected: boolean;
  maxWordCount: number | null;
  /** Print (3,5) after each clue. */
  enumerations: boolean;
}

export interface WordListRef {
  id: string;
  version: string;
}
export interface AutofillRun {
  at: string;
  /** Name and version of the filler. */
  engine: string;
  seed: number;
  wordLists: WordListRef[];
  minScore: number;
  /** The revision of the maker's own word edits at the time. */
  ownWords: number;
}
export interface AutofillSettings {
  /** In priority order: the first list that has a word gives its score. */
  wordLists: WordListRef[];
  minScore: number;
  /** Words autofill may not use in this puzzle, sorted. */
  excluded: Letters[];
  /** The runs that still have letters in the grid. */
  runs: Record<number, AutofillRun>;
}
