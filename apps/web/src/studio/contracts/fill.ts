// Autofill as the Studio asks for it (design/studio/ARCHITECTURE.md, section 10). Requests and
// answers are plain data, so this runs over a worker's messages today and could run over a network
// later. The filler knows no document: it reads a pattern and gives back letters, and
// `acceptAutofill` puts them in the puzzle. Write a void as "#", and list it in `locked` when asking
// for fixes, so that none offers to take it out.
//
// The shapes are packages/fill's own, so there is one copy of each. These are types and one error:
// nothing here loads the filler. `studio/fill` has the port that works.
import type {
  AutofillRequest,
  BuildAroundRequest,
  BuildProgress,
  BuildResult,
  Candidate,
  CandidatesRequest,
  FillProgress,
  FillRequest,
  FillResult,
  FixesRequest,
  FoundWords,
  StepAnswer,
  StepRequest,
  SuggestedFix,
  Survey,
  WordsRequest,
} from "@crossy/fill";

export type {
  AutofillRequest,
  BuildAroundRequest,
  BuildProgress,
  BuildResult,
  BuildTraceChunk,
  Candidate,
  CandidatesRequest,
  EntrySurvey,
  Fillable,
  FilledSquares,
  FillProgress,
  FillRequest,
  FillResult,
  FixesRequest,
  FoundWords,
  StepAnswer,
  StepCause,
  StepRequest,
  SuggestedFix,
  Survey,
  TraceChunk,
  Trouble,
  WordsRequest,
} from "@crossy/fill";

export interface FillPort {
  /** Download and index the word list. Resolves when words can be asked for. `heard` is told how
   * much of the file has come, 0 to 1. */
  ready(heard?: (share: number) => void): Promise<void>;
  /** Counts and possible letters; names an entry at fault if one has no words. */
  survey(request: FillRequest): Promise<Survey>;
  /** Words that fit one entry, each tried against the rest of the grid. A word may come again when
   * a longer look settles it: the later one replaces the earlier. */
  candidates(request: CandidatesRequest): AsyncIterable<Candidate>;
  /** Fill the grid, or the given squares. Yields progress, then one result. */
  autofill(request: AutofillRequest): AsyncIterable<FillProgress | FillResult>;
  /** Go on with the last autofill, from where it ran out of time or was stopped. Its trace carries
   * on from the last one, with no new opening. */
  resume(
    requestId: string,
    budgetMs: number,
  ): AsyncIterable<FillProgress | FillResult>;
  /** Changes that would let a stuck grid be filled, each tried first. */
  suggestFixes(request: FixesRequest): AsyncIterable<SuggestedFix>;
  /** A whole grid around theme entries. Yields progress, then one result. */
  buildAround(
    request: BuildAroundRequest,
  ): AsyncIterable<BuildProgress | BuildResult>;
  /** Look through the word list itself: ? for any letter, * for any number of them. */
  findWords(request: WordsRequest): Promise<FoundWords>;
  /** Each word's score, or null when the word list does not have it. */
  scores(words: readonly string[]): Promise<readonly (number | null)[]>;
  /** One step of a run that is over: the words that were left, and why a word failed. */
  explainStep(request: StepRequest): Promise<StepAnswer>;
  /** Stop. A search ends with a result of "stopped" that keeps what it had. Leaving a `for await`
   * early does the same without the result. */
  cancel(requestId: string): void;
}

export type FillErrorCode =
  /** The word list did not download, or this browser can't read it. Asking again tries again. */
  | "wordListUnavailable"
  /** Autofill stopped working and was started again. What was asked is lost: ask again. */
  | "restarted"
  /** It kept stopping, and was not started again. */
  | "unavailable"
  /** The request made no sense: no such entry, or nothing to go on with. */
  | "badRequest";

export class FillError extends Error {
  constructor(
    readonly code: FillErrorCode,
    detail?: string,
  ) {
    super(detail ?? code);
    this.name = "FillError";
  }
}
