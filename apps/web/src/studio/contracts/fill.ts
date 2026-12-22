// Autofill (ARCHITECTURE.md, section 10). Requests and results are plain data, so the port runs
// over a worker's messages today and could run over a network later. It knows no document: it reads
// a pattern and gives back letters, and `acceptAutofill` puts them in the puzzle.
import type { Place, WordListRef } from "./document";

export interface FillRequest {
  requestId: string;
  /** One string a row: "." for an empty square, "#" for a black square or a void, else a letter. A
   * rebus square is written as its first letter and listed in `rebus`. */
  pattern: readonly string[];
  /** Squares holding more than one letter, by index. */
  rebus?: readonly (readonly [square: number, letters: string])[];
  locked: readonly number[];
  wordLists: readonly WordListRef[];
  minScore: number;
  excluded: readonly string[];
  /** The revision of the maker's own word edits. */
  ownWords: number;
}

/** Yes, no, or time ran out before we knew. */
export type Fillable = "yes" | "no" | "notSure";

export interface EntrySurvey {
  place: Place;
  squares: readonly number[];
  /** Words that match its letters. */
  wordsThatFit: number;
}
export interface Survey {
  requestId: string;
  entries: readonly EntrySurvey[];
  /** One per square: the letters that can still go there, A as bit 0. 0 for a black square. */
  letters: readonly number[];
  fillable: Fillable;
  /** An entry with no words, when there is one. */
  stuck: Place | null;
}

export interface Candidate {
  word: string;
  score: number;
  /** With this word in, can the rest of the grid be filled? */
  works: Fillable;
  /** When it does not work: the entry it leaves with no words. */
  stuck?: Place;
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
  /** The letters it is trying now, for drawing. */
  trying: FilledSquares;
}
export interface FillResult {
  type: "result";
  requestId: string;
  /** The glossary's three endings, and a stop the maker asked for. */
  ending: "filled" | "cannotBeFilled" | "ranOutOfTime" | "stopped";
  /** Every square it filled. After running out of time, the best it reached. */
  squares: FilledSquares;
  filled: number;
  entries: number;
}

/** Clear something, and what that would do. */
export interface SuggestedFix {
  clear: readonly number[];
  entry: Place;
  /** The entry it frees, and how many words would then fit. */
  frees: Place;
  wordsThatFit: number;
}

export interface FillPort {
  /** Download the word list. Resolves when words can be asked for. */
  ready(): Promise<void>;
  /** Counts and possible letters; names an entry at fault if one has no words. */
  survey(request: FillRequest): Promise<Survey>;
  /** Words that fit one entry, each tried against the rest of the grid. */
  candidates(
    request: FillRequest & { entry: Place; limit: number },
  ): AsyncIterable<Candidate>;
  /** Fill the grid, or the given squares. Yields progress, then one result. */
  autofill(
    request: FillRequest & {
      squares?: readonly number[];
      budgetMs: number;
      seed: number;
    },
  ): AsyncIterable<FillProgress | FillResult>;
  suggestFixes(request: FillRequest): Promise<SuggestedFix[]>;
  cancel(requestId: string): void;
}
