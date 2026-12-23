// An autofill session that does nothing by itself. A test or a lab says what state it is in, and
// reads what was asked of it. For one that searches, give `createAutofillSession` a real filler.
import { createSource } from "../../../grid/source";
import type { MutableSource } from "../../../grid/source";
import type {
  AutofillSession,
  EndedRun,
  Fix,
  FixesState,
  RunState,
  SurveyState,
  WordsState,
  TraceLog,
} from "../autofill";

export interface FakeAutofill extends AutofillSession {
  readonly survey: MutableSource<SurveyState>;
  readonly run: MutableSource<RunState>;
  readonly letters: MutableSource<ReadonlyMap<number, string>>;
  readonly fixes: MutableSource<FixesState>;
  readonly words: MutableSource<WordsState>;
  readonly scores: MutableSource<ReadonlyMap<string, number | null>>;
  /** What was asked of it, oldest first: "start", "stop", "applyFix clearEntry". */
  readonly asked: readonly string[];
  /** Hand a full grid to whoever is presenting, as the session does. False when nobody is. */
  show(place: () => void): boolean;
}

export function fakeAutofill(): FakeAutofill {
  const asked: string[] = [];
  let present: ((place: () => void) => void) | null = null;
  const note = (what: string) => (): void => void asked.push(what);
  return {
    survey: createSource<SurveyState>({ status: "loading", share: 0 }),
    run: createSource<RunState>({ status: "idle" }),
    letters: createSource<ReadonlyMap<number, string>>(new Map()),
    fixes: createSource<FixesState>({ status: "idle", list: [] }),
    words: createSource<WordsState>({
      question: null,
      list: [],
      status: "idle",
      behind: false,
    }),
    scores: createSource<ReadonlyMap<string, number | null>>(new Map()),
    asked,
    start: note("start"),
    build: note("build"),
    cannotBuild: () => null,
    stop: note("stop"),
    resume: note("resume"),
    findFixes: note("findFixes"),
    applyFix: (fix: Fix) => void asked.push(`applyFix ${fix.change}`),
    retry: note("retry"),
    askWords: () => {},
    surveyWith: () => new Promise(() => {}),
    findWords: () => Promise.resolve({ requestId: "", total: 0, words: [] }),
    explainStep: () => new Promise(() => {}),
    present(show) {
      present = show;
      return () => {
        if (present === show) present = null;
      };
    },
    show(place) {
      present?.(place);
      return present !== null;
    },
  };
}

const NO_TRACE: TraceLog = { chunks: [] };
const newRun = () =>
  ({
    kind: "fill",
    first: false,
    squares: null,
    trace: NO_TRACE,
    progress: {
      filled: 0,
      entries: 0,
      hardest: [],
      arrangements: 0,
      patterns: 0,
    },
  }) as const;

/** A run at work, with whatever is worth saying about it. */
export const workingRun = (
  over: Partial<Extract<RunState, { status: "working" }>> = {},
): Extract<RunState, { status: "working" }> => ({
  ...newRun(),
  status: "working",
  startedAt: 0,
  ...over,
});

/** A run that has ended and whose letters are in the grid. */
export const endedRun = (over: Partial<EndedRun> = {}): EndedRun => ({
  ...newRun(),
  status: "ended",
  ending: "filled",
  result: null,
  letters: new Map(),
  placed: true,
  stale: false,
  gridChanged: false,
  error: null,
  fixes: createSource<FixesState>({ status: "idle", list: [] }),
  replayable: false,
  ...over,
});
