// Stand-ins for the parts of the Studio that load something: autofill, definitions, and choices
// kept on the device. They answer at once and answer nothing much, so a screen can be built and
// tested without a word list.
import type { DefinitionSource } from "../definitions";
import type { FillPort, FillRequest } from "../fill";
import { DEFAULT_PREFERENCES } from "../preferences";
import type { PreferenceStore, StudioPreferences } from "../preferences";
import { publishNotAvailable } from "../publish";
import type { LayoutControls, LayoutState } from "../layout";
import type { StudioServices } from "../panel";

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
      }),
    async *candidates(request) {
      for (const word of words.slice(0, request.limit))
        yield { word, score: 50, works: "notSure" };
    },
    async *autofill(request) {
      yield {
        type: "result",
        requestId: request.requestId,
        ending: "ranOutOfTime",
        squares: [],
        filled: 0,
        entries: 0,
      };
    },
    suggestFixes: () => Promise.resolve([]),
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
    definitions: fakeDefinitions,
    publish: publishNotAvailable,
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
  close: () => {},
  maximize: () => {},
  reset: () => {},
};
