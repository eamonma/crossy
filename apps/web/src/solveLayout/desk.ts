// Where the solve page has its frame: a desk, and a tablet either way up (design/solve/FRAME.md).
import { useSyncExternalStore } from "react";
import { usePlayedByTouch } from "../input/lastInput";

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

/** Whether the on-screen keys stand under the frame here: by touch, on a screen with the room for both
 * (W8). A phone held upright has its keys whatever this says. */
export function useWideKeys(): boolean {
  const room = useSyncExternalStore(
    HOLDS_KEYS.watch,
    HOLDS_KEYS.matches,
    () => true,
  );
  const touch = usePlayedByTouch();
  return room && touch;
}
