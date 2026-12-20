// The word view folded to a remote: a slot the endgame does not own. While the word open here is
// up on a TV in the room, whatever is mounted inside the endgame (the room's remote, party/remote)
// offers a fold, and the column keeps only the word's controls: its name, the pager, the word
// action (Show again and Close) and a transport that plays the room on. Story's rows, its tape
// and this screen's own replay of the word step away, because the TV is telling the word and the
// phone in a hand is its remote. Taking the fold away brings Story back. The endgame knows nothing
// of rooms or TVs; a slot, as the word action (wordAction.ts) and the page's quiet
// (pageQuiet.ts) are.
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";

export interface WordFold {
  /** Said where the word's page was: what is up, and where. */
  readonly line: string;
  /** The pager: the previous or next word, which goes up on the TV in this one's place. */
  page(delta: number): void;
  /** The transport: play the room on from where it rests, which takes the word down. */
  play(): void;
}

export interface WordFoldSlot {
  get(): WordFold | null;
  set(fold: WordFold | null): void;
  subscribe(listener: () => void): () => void;
}

export function createWordFoldSlot(): WordFoldSlot {
  let fold: WordFold | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => fold,
    set(next) {
      if (next === fold) return;
      fold = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const WordFoldContext = createContext<WordFoldSlot | null>(null);

const NONE = (): (() => void) => () => {};

/** The fold the open word is in, or null for Story as it stands. */
export function useWordFold(): WordFold | null {
  const slot = useContext(WordFoldContext);
  return useSyncExternalStore(
    slot?.subscribe ?? NONE,
    () => slot?.get() ?? null,
    () => slot?.get() ?? null,
  );
}

/** Fold the word view with `fold` while it is set and the caller is mounted. */
export function useOfferWordFold(fold: WordFold | null): void {
  const slot = useContext(WordFoldContext);
  useEffect(() => {
    if (slot === null || fold === null) return;
    slot.set(fold);
    return () => {
      if (slot.get() === fold) slot.set(null);
    };
  }, [slot, fold]);
}
