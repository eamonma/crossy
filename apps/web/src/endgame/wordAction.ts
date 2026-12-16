// The word view's one slot for something the endgame does not own: a control drawn in Story's
// header beside the word's name, for the word open there. The endgame knows nothing of rooms or
// TVs; whatever is mounted inside it (the room's remote, party/remote) offers the control, and
// StoryHead draws it. A slot, not a prop, because the remote lives beside the column, not above
// it: Endgame holds the slot, the remote fills it, the header reads it.
import type { ReactNode } from "react";
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import type { ClueRef } from "./wire";

/** What the slot draws for a word: the open word, beside its name in the word view; or, with
 * `named`, the word a moment names, at rest on that moment, where the control names the word. */
export type WordAction = (word: ClueRef, named?: boolean) => ReactNode;

export interface WordActionSlot {
  get(): WordAction | null;
  set(action: WordAction | null): void;
  subscribe(listener: () => void): () => void;
}

export function createWordActionSlot(): WordActionSlot {
  let action: WordAction | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => action,
    set(next) {
      if (next === action) return;
      action = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const WordActionContext = createContext<WordActionSlot | null>(null);

const NONE = (): (() => void) => () => {};

/** The control for the open word, or null when nothing offers one. */
export function useWordAction(): WordAction | null {
  const slot = useContext(WordActionContext);
  return useSyncExternalStore(
    slot?.subscribe ?? NONE,
    () => slot?.get() ?? null,
    () => null,
  );
}

/** Offer `action` in the word view for as long as the caller is mounted. */
export function useOfferWordAction(action: WordAction | null): void {
  const slot = useContext(WordActionContext);
  useEffect(() => {
    if (slot === null || action === null) return;
    slot.set(action);
    return () => {
      if (slot.get() === action) slot.set(null);
    };
  }, [slot, action]);
}
