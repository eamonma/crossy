// Autofill for one open puzzle: the one place that asks the filler anything about it. Panels,
// commands and the animation all read the same survey and the same run from here.
import type { Source } from "../../grid/source";
import type { Place } from "./document";
import type {
  BuildResult,
  BuildTraceChunk,
  Candidate,
  FillErrorCode,
  FillResult,
  FoundWords,
  StepAnswer,
  StepRequest,
  SuggestedFix,
  Survey,
  TraceChunk,
} from "./fill";
import type { PuzzleView } from "./views";

export interface AutofillSession {
  /** What the filler knows of the grid as it stands. Kept up to date as the grid changes. */
  readonly survey: Source<SurveyState>;
  readonly run: Source<RunState>;
  /** What the search holds while it works, by square: letters that are not in the puzzle. It
   * changes several times a second, and is empty again once the letters are placed. */
  readonly letters: Source<ReadonlyMap<number, string>>;
  /** Changes that would let a grid be filled when it can't be, each tried first. */
  readonly fixes: Source<FixesState>;

  /** Fill the grid, or some squares of it. Suggestions there may be replaced; letters the maker put
   * in or accepted are not. Ends the run before it. */
  start(options?: { readonly squares?: readonly number[] }): void;
  /** Make a whole grid round the letters the maker put in or accepted, which stay as they are: place
   * the theme entries that are not in the grid yet, choose the black squares, fill the rest.
   * Suggestions are replaced, and so are black squares that end no theme entry. Does nothing when
   * `cannotBuild` gives a reason. */
  build(): void;
  /** Why a grid can't be made as things stand, or null when it can. */
  cannotBuild(): CannotBuild | null;
  /** End the run. What it had goes in as suggestions. */
  stop(): void;
  /** Go on after running out of time or being stopped, for longer. After a build, try again from
   * different places. */
  resume(): void;
  /** Look for fixes for a grid the survey says can't be filled. A run that ends that way has
   * looked already. */
  findFixes(): void;
  /** Make the change a fix suggests, as one undo step. */
  applyFix(fix: Fix): void;
  /** Fetch the word list again after it failed. */
  retry(): void;

  /** The words that fit one entry, for whoever asked last. */
  readonly words: Source<WordsState>;
  /** Ask for the words that fit an entry, and keep them up to date as the grid changes. Null: stop. */
  askWords(question: WordsQuestion | null): void;
  /** What the words in the grid and the theme entries score. Null: not in the word list. A word
   * that has not been looked up yet is not in the map. */
  readonly scores: Source<ReadonlyMap<string, number | null>>;
  /** The survey as it would be with these letters in the grid, and the `without` squares empty. */
  surveyWith(change: {
    readonly letters: ReadonlyMap<number, string>;
    readonly without?: readonly number[];
  }): Promise<Survey>;
  /** Look through the word list itself (contracts/fill.ts, `findWords`), leaving out what this
   * puzzle may not use. */
  findWords(pattern: string, limit: number): Promise<FoundWords>;
  /** Ask about a step of the last run, for whoever plays it again. Null when it can't be told: the
   * run is not that one any more, or the word list is not here. */
  explainStep(step: StepQuestion): Promise<StepAnswer | null>;
  /**
   * Draw how a full grid came about before the puzzle has it. `show` is called when a run ends
   * "filled", and the letters go in when it calls `place`: one undo step, and safe to call twice.
   * With nobody presenting they go in at once. They also go in by themselves, before anything
   * else happens, when the maker changes the puzzle, starts another run, leaves the page or closes
   * the puzzle, so nothing is ever lost or written over. The last one to ask presents. Returns how
   * to stop.
   */
  present(show: (place: () => void) => void): () => void;
}

/** A step of the last run: what was decided by then, the entry in hand, and the word that failed
 * there. Entries are named by their place in the trace. */
export type StepQuestion = Pick<
  StepRequest,
  "decided" | "entry" | "failed" | "limit"
>;

export interface WordsQuestion {
  readonly entry: Place;
  /** Squares to look at as if they were empty, for other words in place of one that is there. */
  readonly without?: readonly number[];
  /** Only words of this pattern, as long as the entry: "?A???". */
  readonly like?: string;
  /** Stop once this many words have not been ruled out. */
  readonly limit: number;
}
export interface WordsState {
  readonly question: WordsQuestion | null;
  /** Best first. Each has been tried against its crossing entries. A word's `works` can change
   * once it has been tried against the whole grid. */
  readonly list: readonly Candidate[];
  readonly status: "idle" | "looking" | "done";
  /** The grid has changed since, and a new list is on its way. */
  readonly behind: boolean;
}

export type SurveyState =
  /** The word list is on its way. `share` is how much of it has come, 0 to 1. */
  | { readonly status: "loading"; readonly share: number }
  | { readonly status: "failed"; readonly code: FillErrorCode }
  | {
      readonly status: "ready";
      readonly survey: Survey;
      /** The puzzle as it was when this was worked out. */
      readonly view: PuzzleView;
      /** The grid has changed since, and the next survey is on its way. */
      readonly behind: boolean;
    };

export type RunKind = "fill" | "build";
export type RunEnding =
  | "filled"
  | "cannotBeFilled"
  | "ranOutOfTime"
  | "stopped"
  /** The word list did not load, or autofill stopped working. `error` says which. */
  | "failed";

interface Run {
  readonly kind: RunKind;
  /** The first search on a puzzle that never had one. */
  readonly first: boolean;
  /** The squares it may fill, when it was asked for an area. */
  readonly squares: readonly number[] | null;
  readonly trace: TraceLog;
  readonly progress: RunProgress;
}
export interface EndedRun extends Run {
  readonly status: "ended";
  readonly ending: RunEnding;
  /** What the filler said. Null when it failed, or when the grid changed under it. */
  readonly result: FillResult | BuildResult | null;
  /** Every letter the run puts in the grid, by square. */
  readonly letters: ReadonlyMap<number, string>;
  /** False while the letters wait for whoever is drawing the run. Until then, nothing else on the
   * page should give the ending away. */
  readonly placed: boolean;
  /** The grid has changed since, so what was said about it may no longer be true. */
  readonly stale: boolean;
  /** It was stopped because the maker changed the grid under it. Nothing was put in. */
  readonly gridChanged: boolean;
  /** Why it failed. */
  readonly error: FillErrorCode | null;
  readonly fixes: Source<FixesState>;
  /** There is something in the trace to play again. */
  readonly replayable: boolean;
}
export type RunState =
  | { readonly status: "idle" }
  | (Run & {
      readonly status: "working";
      /** By `performance.now`. */
      readonly startedAt: number;
    })
  | EndedRun;

export interface RunProgress {
  /** The most entries filled at once so far, of how many. Zero of zero for a build. */
  readonly filled: number;
  readonly entries: number;
  /** Where it keeps failing, most first. */
  readonly hardest: readonly Place[];
  /** For a build: arrangements of the theme entries, and complete patterns, tried so far. */
  readonly arrangements: number;
  readonly patterns: number;
}

/**
 * Everything a run did, to draw as it happens or play again. It only grows, so a drawing keeps its
 * place in it. A fill is played by a `TracePlayer`, a build by a `BuildTracePlayer`
 * (../fill/players). A run that goes on after running out of time carries on in the same log.
 */
export interface TraceLog {
  readonly chunks: readonly (TraceChunk | BuildTraceChunk)[];
}

export type Fix = SuggestedFix;
export interface FixesState {
  readonly status: "idle" | "looking" | "done";
  readonly list: readonly Fix[];
}

/** Why a grid can't be made around the theme entries. */
export type CannotBuild =
  /** The grid is not as wide as it is tall. */
  | "notSquare"
  /** Voids or bars are in the grid. */
  | "shape"
  /** A square the maker filled has more than one letter, or a number. */
  | "letters"
  /** A theme entry has under three letters, a digit, or more letters than the grid is wide. */
  | "themeEntries";
