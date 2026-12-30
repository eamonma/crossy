// What crosses between the page and the worker.
import type {
  AutofillRequest,
  BuildAroundRequest,
  CandidatesRequest,
  FillRequest,
  FixesRequest,
  StepRequest,
  WordsRequest,
} from "@crossy/fill";
import type { FillErrorCode } from "../contracts/fill";

/** One question. Its answers carry the `call` back. */
export type Ask =
  | { op: "survey"; request: FillRequest }
  | { op: "words"; request: WordsRequest }
  | { op: "scores"; words: readonly string[] }
  | { op: "step"; request: StepRequest }
  | { op: "candidates"; request: CandidatesRequest }
  | { op: "autofill"; request: AutofillRequest }
  | { op: "resume"; requestId: string; budgetMs: number }
  | { op: "fixes"; request: FixesRequest }
  | { op: "build"; request: BuildAroundRequest };

export type ToWorker =
  /** Always first, once. */
  | { type: "load"; url: string }
  | { type: "ask"; call: number; ask: Ask }
  /** End it, with or without a last word on where it got to. */
  | { type: "stop"; call: number; quietly: boolean };

export type FromWorker =
  /** How much of the word list has come, 0 to 1. */
  | { type: "loading"; share: number }
  | { type: "ready" }
  | { type: "loadFailed"; detail: string }
  | { type: "said"; call: number; items: unknown[] }
  | { type: "done"; call: number }
  | { type: "failed"; call: number; code: FillErrorCode; detail: string };
