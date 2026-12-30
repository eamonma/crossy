// Stand-ins for the parts of the Studio that load something: autofill, definitions, and choices
// kept on the device. They answer at once and answer nothing much, so a screen can be built and
// tested without a word list.
import type { DefinitionSource } from "../definitions";
import { DEFAULT_PREFERENCES } from "../preferences";
import type { PreferenceStore, StudioPreferences } from "../preferences";
import { createIgnoredWarnings, createOwnWords } from "@crossy/studio-desk";
import type { LayoutControls, LayoutState } from "../layout";
import type { StudioServices } from "../panel";
import { fakeAutofill, fakeFill } from "@crossy/studio-desk/testing";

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
    newId: () => crypto.randomUUID(),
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
