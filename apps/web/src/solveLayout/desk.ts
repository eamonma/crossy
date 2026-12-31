// Where the solve page has its frame: a desk, and a tablet either way up (design/solve/FRAME.md).
import { useReducer, useState, useSyncExternalStore } from "react";
import type { Dispatch } from "react";
import { primaryPointerIsCoarse } from "../input/coarsePointer";
import { keysAfter, keysAtStart } from "../input/wideKeys";
import type { KeysInput } from "../input/wideKeys";

const media = (query: string) => ({
  matches: (): boolean => window.matchMedia(query).matches,
  watch: (notify: () => void): (() => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", notify);
    return () => list.removeEventListener("change", notify);
  },
});
const DESK = media("(min-width: 48rem)");
/** A phone on its side is as wide as a tablet, and the keys would leave it a board too small to read. */
const HOLDS_KEYS = media("(min-width: 48rem) and (min-height: 500px)");

export const useDesk = (): boolean =>
  useSyncExternalStore(DESK.watch, DESK.matches, () => true);

const useHoldsKeys = (): boolean =>
  useSyncExternalStore(HOLDS_KEYS.watch, HOLDS_KEYS.matches, () => true);

/** Whether a room opens with the on-screen keys under its frame (W8), for the pages before it: they keep
 * the keys' room free, so the board stands where it will. */
export function useOpensWithKeys(): boolean {
  const holds = useHoldsKeys();
  const [coarse] = useState(primaryPointerIsCoarse);
  return holds && keysAtStart(coarse).shown;
}

/** The on-screen keys under the frame of one room (W8), for as long as it is open. A phone held upright
 * has its keys whatever this says. */
export function useWideKeys(): {
  readonly shown: boolean;
  /** Whether the room's bar has the button for them. */
  readonly offered: boolean;
  readonly tell: Dispatch<KeysInput>;
} {
  const holds = useHoldsKeys();
  const [keys, tell] = useReducer(keysAfter, null, () =>
    keysAtStart(primaryPointerIsCoarse()),
  );
  return { shown: holds && keys.shown, offered: holds && keys.touch, tell };
}
