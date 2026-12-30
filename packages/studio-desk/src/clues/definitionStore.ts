// Definitions already asked for, so a screen can read one while it draws. It asks the source for
// each entry once, holds the answer while the puzzle is open, and tells whoever listens when one
// arrives.
import type { Definition, DefinitionSource } from "@crossy/definitions";
import { createListeners } from "../store/listeners";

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
  const listeners = createListeners();
  let told = false;
  const snapshot = (): KnownDefinitions => ({
    get: (letters) => states.get(letters) ?? LOADING,
    ready(letters) {
      const state = states.get(letters);
      return state?.status === "ready" ? state.definition : null;
    },
  });
  let known = snapshot();

  // A whole grid's entries arrive together, so they are told as one change.
  function tell(): void {
    if (told) return;
    told = true;
    void Promise.resolve().then(() => {
      told = false;
      known = snapshot();
      listeners.tell();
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
    },
    read: () => known,
    subscribe: listeners.subscribe,
  };
}
