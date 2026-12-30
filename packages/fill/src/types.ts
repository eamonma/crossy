// What goes in and what comes out: plain data, so it can cross to a worker or a network. Nothing
// here is worded for people. A screen says it, from the copy catalog.
import type { Place, Rebus, Symmetry } from "./grid";
import type { TraceChunk } from "./trace";
import type { BuildTraceChunk } from "./buildTrace";

export interface WordListRef {
  id: string;
  version: string;
}

export interface FillRequest {
  requestId: string;
  /** One string a row: "." for an empty square, "#" for a black square, else a letter. A rebus
   * square is written as its first letter and listed in `rebus`. */
  pattern: readonly string[];
  rebus?: Rebus;
  /** Squares autofill and fixes leave alone, by index. */
  locked: readonly number[];
  wordLists: readonly WordListRef[];
  minScore: number;
  excluded: readonly string[];
  /** Allow the list's crude words. Left out: none is used or suggested. */
  crude?: boolean;
  /** The revision of the maker's own word edits. */
  ownWords: number;
}

/** Yes, no, or time ran out before we knew. */
export type Fillable = "yes" | "no" | "notSure";

/** Why a grid can't be filled. */
export type Trouble =
  /** No word matches the entry's own letters. `letters` is written "??TL?N". */
  | { kind: "noWords"; entry: Place; letters: string }
  /**
   * Both entries have words, but none that agree where they cross. `takes` is the letters each
   * could put in the square, A as bit 0, when they are known.
   */
  | {
      kind: "crossing";
      entries: [Place, Place];
      square: number;
      takes: [number, number] | null;
    }
  /** The only word left for the second entry is already the first's. */
  | { kind: "repeated"; entries: [Place, Place]; word: string }
  /** Every possibility was tried. `entry` is where it failed most. */
  | { kind: "tried"; entry: Place };

export interface EntrySurvey {
  place: Place;
  squares: readonly number[];
  /** Words that match its letters, at this minimum score and without the excluded ones. */
  wordsThatFit: number;
  /** Of those, how many are left once every crossing entry must also have a word. Null when the
   * grid can't be filled. */
  remaining: number | null;
  /** The word, when only one remains and the entry is not filled. */
  only: string | null;
}

export interface Survey {
  requestId: string;
  entries: readonly EntrySurvey[];
  /** One per square: the letters that can still go there, A as bit 0. 0 for a black square. */
  letters: readonly number[];
  fillable: Fillable;
  /** The entry left with no words, when there is one. */
  stuck: Place | null;
  trouble: Trouble | null;
}

export interface Candidate {
  word: string;
  score: number;
  /** With this word in, can the rest of the grid be filled? "notSure" means every entry still has
   * a word, which is not proof. */
  works: Fillable;
  /** When it may work: the crossing entry it leaves with the fewest words, how many, and the word
   * when there is one. Left out when every crossing entry is filled. */
  leaves?: { entry: Place; words: number; only: string | null };
  /** When it does not work: the entry it leaves with no words, and why. */
  stuck?: Place;
  trouble?: Trouble;
}

/** Letters by square, one value a square. */
export type FilledSquares = readonly (readonly [
  square: number,
  value: string,
])[];

export interface FillProgress {
  type: "progress";
  requestId: string;
  /** Entries filled at best so far, of how many. */
  filled: number;
  entries: number;
  /** The letters in entries that are down to one word at this moment, for drawing. */
  trying: FilledSquares;
  /** Where the search keeps failing, most first. */
  hardest: readonly Place[];
  ms: number;
  /** What it did since the last progress, when asked for. */
  trace?: TraceChunk;
}

export interface FillResult {
  type: "result";
  requestId: string;
  /** The glossary's three endings, and a stop the maker asked for. */
  ending: "filled" | "cannotBeFilled" | "ranOutOfTime" | "stopped";
  /** Every square it filled. After running out of time or a stop, the best it reached. */
  squares: FilledSquares;
  filled: number;
  entries: number;
  /** Why, when it can't be filled. */
  trouble: Trouble | null;
  hardest: readonly Place[];
  ms: number;
  trace?: TraceChunk;
}

/** Something that could be changed so the grid may be filled, and what that would do. */
export interface SuggestedFix {
  change:
    | "clearEntry"
    | "clearSquare"
    /** Every letter around the entry in trouble. */
    | "clearArea"
    | "clearSuggestions"
    | "addBlackSquares"
    | "removeBlackSquares"
    | "lowerMinScore";
  /** The squares it clears, or turns to or from black. Empty for a lower score. */
  squares: readonly number[];
  /** The entry it is about: the one cleared, or the one a black square changes. */
  entry: Place | null;
  /** The word cleared. */
  word: string | null;
  minScore: number | null;
  /** The entry it frees, and how many words would then fit. Null when that entry is gone. */
  frees: Place | null;
  wordsThatFit: number | null;
  /** "yes": a fill was found with this change. "notSure": every entry has a word again. A change
   * that leaves the grid impossible is never suggested. */
  works: "yes" | "notSure";
}

export interface BuildRequest {
  requestId: string;
  /** Squares a side. */
  size: number;
  /** The grid as it stands, a string a row: a letter or "#" is fixed, and "." may become either. Left
   * out: nothing is fixed. The two squares that end a fixed word are fixed only when they are "#". */
  pattern?: readonly string[];
  /** Squares of more than one letter, as an autofill is asked. A build can't have any. */
  rebus?: Rebus;
  /** As an autofill is asked. It changes nothing: every square written in `pattern` stays. */
  locked?: readonly number[];
  /** Free squares that may have any letter but may not be black. */
  open?: readonly number[];
  /** Letters of the entries that must be in the grid and are not in `pattern` yet. */
  themeEntries: readonly string[];
  symmetry: Symmetry;
  /** Symmetries to look at when this one won't hold the theme entries, the first choice first. Left
   * out: none is. */
  otherSymmetries?: readonly Symmetry[];
  wordLists: readonly WordListRef[];
  minScore: number;
  excluded: readonly string[];
  /** Allow the list's crude words. Left out: none is used or suggested. */
  crude?: boolean;
  ownWords: number;
  /** The most black squares allowed. By default three squares in ten, or two in ten when the grid is
   * more than 11 a side. The fixed squares may have more: then as many as they need. */
  maxBlackSquares?: number;
}

export interface BuildCounts {
  /** Arrangements of the theme entries that black squares were tried around. */
  arrangements: number;
  /** Complete patterns the filler tried. */
  patterns: number;
}

export interface BuildProgress extends BuildCounts {
  type: "progress";
  requestId: string;
  ms: number;
  trace?: BuildTraceChunk;
}

export interface BuildResult extends BuildCounts {
  type: "result";
  requestId: string;
  /** The one asked for. */
  symmetry: Symmetry;
  /** "cannotBeFilled": every arrangement and pattern with this symmetry, round the fixed squares and
   * within the black square limit, was tried. */
  ending: "filled" | "cannotBeFilled" | "ranOutOfTime" | "stopped";
  /** The finished grid's rows, when filled. */
  pattern: readonly string[] | null;
  /** Where each theme entry went, in the order asked. */
  places: readonly Place[] | null;
  /** When there is no grid, and the theme entries were the trouble: another symmetry of those asked
   * about, in which they have places and a complete pattern round them. */
  fitsWith?: Symmetry;
  /** How many squares were fixed or had to stay open. Left out: none. */
  fixed?: number;
  /** When there is no grid: fixed squares that are known to have none in this symmetry, with no theme
   * entry to place. The black squares by themselves, or all of the fixed squares together. */
  blockedBy?: "blackSquares" | "fixedSquares";
  ms: number;
  trace?: BuildTraceChunk;
}

/** A look through the word list, with no grid. */
export interface WordsRequest {
  requestId: string;
  /** Letters, with ? for any one letter and * for any number of them. */
  pattern: string;
  minScore: number;
  excluded: readonly string[];
  crude?: boolean;
  /** The most words to give back. */
  limit: number;
}

export interface FoundWords {
  requestId: string;
  /** How many match, however many are given. */
  total: number;
  /** Best score first, then shortest, then alphabetical. */
  words: readonly { word: string; score: number }[];
}

/** Milliseconds, from any starting point. The filler never reads one itself. */
export type Clock = () => number;

/** Work that runs in slices. `step` does about `ms` of it and returns what came of that. */
export interface Job<T> {
  readonly done: boolean;
  step(ms: number): T[];
  /** End it early. Returns what there is to say about where it got to. */
  stop(): T[];
}
