// The puzzle as it is saved (design/studio/ARCHITECTURE.md, section 3). These types belong to
// `@crossy/protocol/studio`; this file stands in for it until that subpath exists, and then
// becomes a re-export. Import them from here either way.

declare const fillBrand: unique symbol;
/** The letter or letters in a square. Not assignable to string, so no payload a solver receives
 * can hold one by accident (INV-S10). */
export type Fill = { readonly [fillBrand]: true };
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
  schemaVersion: 1;
  type: "crossword";
  rules: Rules;
  /** Row by row, like the rest of Crossy. */
  grid: { rows: number; cols: number; squares: Square[] };
  answers: Record<Letters, AnswerRecord>;
  meta: Meta;
  autofill: AutofillSettings;
  /** The maker's private notes. Never published. */
  notes?: string;
}

export type Square = { kind: "block" } | { kind: "void" } | OpenSquare;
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
  shade?: string;
  barRight?: true;
  barBelow?: true;
}

export interface AnswerRecord {
  /** The answer as written: "ice cream" for ICECREAM. */
  answer?: string;
  enumeration?: string;
  clues: Clue[];
  /** The id of the clue the maker is done with. */
  final?: string;
  themeEntry?: true;
  revealer?: true;
  required?: boolean;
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
  from?: { name: string; version?: string; at?: string };
  /** The maker changed the text after it arrived. */
  edited?: true;
  difficulty?: 1 | 2 | 3;
  ignoredWarnings?: string[];
}
export type CluePart =
  | { t: string; s?: ("b" | "i" | "sub" | "sup")[] }
  | { ref: Place; was?: Letters };

export interface Meta {
  title: string;
  byline: string;
  editor?: string;
  copyright?: string;
  blurb?: string;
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
export interface Rules {
  preset: Preset;
  symmetry: Symmetry;
  minEntryLength: number;
  uncheckedAllowed: boolean;
  connected: boolean;
  maxWordCount: number | null;
  enumerations: boolean;
}

export interface WordListRef {
  id: string;
  version: string;
}
export interface AutofillRun {
  at: string;
  engine: string;
  seed: number;
  wordLists: WordListRef[];
  minScore: number;
  ownWords: number;
}
export interface AutofillSettings {
  /** In priority order: the first list that has a word gives its score. */
  wordLists: WordListRef[];
  minScore: number;
  /** Words autofill may not use in this puzzle, sorted. */
  excluded: Letters[];
  runs: Record<number, AutofillRun>;
}
