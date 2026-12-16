// The page's quiet: a switch the endgame does not own. Whatever is mounted inside the endgame (the
// room's remote, party/remote) turns it on while a TV plays the room, and the column reads it:
// the page keeps the board, the one-line strip and the bar, and the log steps away
// (design/post-game/ENDGAME-SURFACE.md 2.8, "The TV stages, the phones glance"). The endgame knows
// nothing of rooms or TVs; a slot, as the word view's action is (wordAction.ts).
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";

export interface QuietSlot {
  get(): boolean;
  set(on: boolean): void;
  subscribe(listener: () => void): () => void;
}

export function createQuietSlot(): QuietSlot {
  let on = false;
  const listeners = new Set<() => void>();
  return {
    get: () => on,
    set(next) {
      if (next === on) return;
      on = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const QuietContext = createContext<QuietSlot | null>(null);

const NONE = (): (() => void) => () => {};

/** Whether the page is quiet. */
export function usePageQuiet(): boolean {
  const slot = useContext(QuietContext);
  return useSyncExternalStore(
    slot?.subscribe ?? NONE,
    () => slot?.get() ?? false,
    () => slot?.get() ?? false,
  );
}

/** Keep the page quiet while `on` and the caller is mounted. */
export function useOfferQuiet(on: boolean): void {
  const slot = useContext(QuietContext);
  useEffect(() => {
    if (slot === null || !on) return;
    slot.set(true);
    return () => slot.set(false);
  }, [slot, on]);
}
