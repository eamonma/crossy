// Stand-ins for the parts of the Studio that load something: autofill, definitions, and choices
// kept on the device. They answer at once and answer nothing much, so a screen can be built and
// tested without a word list.
import type { DefinitionSource } from "../definitions";
import type { FillPort, FillRequest, FillResult } from "../fill";
import { DEFAULT_PREFERENCES } from "../preferences";
import type { PreferenceStore, StudioPreferences } from "../preferences";
import { createIgnoredWarnings } from "../../storage/ignoredWarnings";
import { createOwnWords } from "../../storage/ownWords";
import type { LayoutControls, LayoutState } from "../layout";
import type { StudioServices } from "../panel";
import { fakeAutofill } from "./autofill";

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

export const fakeDefinitions: DefinitionSource = {
  lookup: () => Promise.resolve(null),
  coverage: () => Promise.resolve({ complete: false, words: 0 }),
};

export function fakePreferences(
  start: Partial<StudioPreferences> = {},
): PreferenceStore {
  let now = { ...DEFAULT_PREFERENCES, ...start };
  const listeners = new Set<() => void>();
  return {
    read: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(change) {
      now = { ...now, ...change };
      for (const listener of listeners) listener();
    },
  };
}

export function fakeServices(
  over: Partial<StudioServices> = {},
): StudioServices {
  return {
    fill: fakeFill(),
    ownWords: createOwnWords(null),
    ignored: createIgnoredWarnings(null),
    autofill: fakeAutofill(),
    definitions: fakeDefinitions,
    preferences: fakePreferences(),
    ...over,
  };
}

const noLayout: LayoutState = {
  current: "fill",
  panels: ["grid"],
  changed: false,
  maximized: null,
};
export const fakeLayout: LayoutControls = {
  read: () => noLayout,
  subscribe: () => () => {},
  select: () => {},
  show: () => {},
  front: () => {},
  close: () => {},
  maximize: () => {},
  reset: () => {},
};
