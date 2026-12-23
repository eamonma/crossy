// Definitions already asked for, so a screen can read one while it draws. It asks the source for
// each entry once, holds the answer while the puzzle is open, and tells React when one arrives.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type {
  Definition,
  DefinitionCoverage,
  DefinitionSource,
} from "@crossy/definitions";

export type DefinitionState =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  /** Null: no source knows the letters. */
  | { readonly status: "ready"; readonly definition: Definition | null };

const LOADING: DefinitionState = { status: "loading" };
const FAILED: DefinitionState = { status: "failed" };

/** Everything known at one moment. A new object each time something arrives. */
export interface KnownDefinitions {
  get(letters: string): DefinitionState;
  /** The definition when it has arrived, else null. */
  ready(letters: string): Definition | null;
  readonly coverage: DefinitionCoverage | null;
}

export interface DefinitionStore {
  /** Ask for some entries. Asking again for one that failed tries again. */
  want(letters: readonly string[]): void;
  read(): KnownDefinitions;
  subscribe(listener: () => void): () => void;
}

export function createDefinitionStore(
  source: DefinitionSource,
): DefinitionStore {
  const states = new Map<string, DefinitionState>();
  const listeners = new Set<() => void>();
  let coverage: DefinitionCoverage | null = null;
  let told = false;
  const snapshot = (): KnownDefinitions => {
    const at = coverage;
    return {
      get: (letters) => states.get(letters) ?? LOADING,
      ready(letters) {
        const state = states.get(letters);
        return state?.status === "ready" ? state.definition : null;
      },
      coverage: at,
    };
  };
  let known = snapshot();

  // A whole grid's entries arrive together, so they are told as one change.
  function tell(): void {
    if (told) return;
    told = true;
    queueMicrotask(() => {
      told = false;
      known = snapshot();
      for (const listener of [...listeners]) listener();
    });
  }

  return {
    want(letters) {
      for (const word of new Set(letters)) {
        const state = states.get(word);
        if (state !== undefined && state.status !== "failed") continue;
        states.set(word, LOADING);
        if (state !== undefined) tell();
        source.lookup(word).then(
          (definition) => {
            states.set(word, { status: "ready", definition });
            tell();
          },
          () => {
            states.set(word, FAILED);
            tell();
          },
        );
      }
      if (coverage === null)
        source.coverage().then(
          (value) => {
            coverage = value;
            tell();
          },
          () => {}, // the lookups say that loading failed
        );
    },
    read: () => known,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The definitions of some entries, asked for as they change. */
export function useDefinitions(
  source: DefinitionSource,
  letters: readonly string[],
): { readonly known: KnownDefinitions; readonly store: DefinitionStore } {
  const store = useMemo(() => createDefinitionStore(source), [source]);
  return { known: useKnownDefinitions(store, letters), store };
}
/** The same, from a store that others ask too. The letters are asked for when the list changes. */
export function useKnownDefinitions(
  store: DefinitionStore,
  letters: readonly string[],
): KnownDefinitions {
  const known = useSyncExternalStore(store.subscribe, store.read, store.read);
  const key = letters.join(" ");
  useEffect(() => store.want(key === "" ? [] : key.split(" ")), [store, key]);
  return known;
}
