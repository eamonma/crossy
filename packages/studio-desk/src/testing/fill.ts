// Autofill that answers at once and answers nothing much, so a puzzle can be opened without a word list.
import type {
  FillPort,
  FillRequest,
  FillResult,
  WordChoices,
  WordChoiceStore,
} from "../contracts";
import { createSource } from "../source";

const outOfTime = (requestId: string): FillResult => ({
  type: "result",
  requestId,
  ending: "ranOutOfTime",
  squares: [],
  filled: 0,
  entries: 0,
  trouble: null,
  hardest: [],
  ms: 0,
});

/** Autofill that knows `words` and never proves anything. */
export function fakeFill(words: readonly string[] = []): FillPort {
  const squares = (request: FillRequest): number =>
    [...request.pattern.join("")].length;
  return {
    ready: () => Promise.resolve(),
    survey: (request) =>
      Promise.resolve({
        requestId: request.requestId,
        entries: [],
        letters: Array.from({ length: squares(request) }, () => 0),
        fillable: "notSure",
        stuck: null,
        trouble: null,
      }),
    async *candidates(request) {
      for (const word of words.slice(0, request.limit))
        yield { word, score: 50, works: "notSure" };
    },
    async *autofill({ requestId }) {
      yield outOfTime(requestId);
    },
    async *resume(requestId) {
      yield outOfTime(requestId);
    },
    async *suggestFixes() {},
    findWords: ({ requestId, limit }) =>
      Promise.resolve({
        requestId,
        total: words.length,
        words: words.slice(0, limit).map((word) => ({ word, score: 50 })),
      }),
    explainStep: () => Promise.resolve({ counts: [], words: [], cause: null }),
    scores: (asked) =>
      Promise.resolve(asked.map((word) => (words.includes(word) ? 50 : null))),
    async *buildAround({ requestId, symmetry }) {
      yield {
        type: "result",
        requestId,
        symmetry,
        ending: "ranOutOfTime",
        pattern: null,
        places: null,
        arrangements: 0,
        patterns: 0,
        ms: 0,
      };
    },
    cancel: () => {},
  };
}

/** What a person chose about words, kept nowhere. */
export function fakeChoices(
  start: Partial<WordChoices> = {},
): WordChoiceStore & { set(change: WordChoices): void } {
  return createSource<WordChoices>({ crudeWords: false, ...start });
}
