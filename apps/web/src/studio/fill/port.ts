// Autofill as the Studio asks for it (design/studio/ARCHITECTURE.md, section 10). Requests and
// answers are plain data, so this one runs over a worker's messages and another could run over a
// network. client.ts makes the one the Studio uses.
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
  SuggestedFix,
  Survey,
} from "@crossy/fill";

export interface FillPort {
  /** Download and index the word list. Resolves when words can be asked for. */
  ready(): Promise<void>;
  /** Counts and possible letters; names an entry at fault if one has no words. */
  survey(request: FillRequest): Promise<Survey>;
  /** Words that fit one entry, each tried against the rest of the grid. A word may come again when
   * a longer look settles it: the later one replaces the earlier. */
  candidates(request: CandidatesRequest): AsyncIterable<Candidate>;
  /** Fill the grid, or the given squares. Yields progress, then one result. */
  autofill(request: AutofillRequest): AsyncIterable<FillProgress | FillResult>;
  /** Go on with the last autofill, from where it ran out of time or was stopped. */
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
