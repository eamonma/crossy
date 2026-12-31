// Where the solve page has its frame: a desk, and a tablet either way up (design/solve/FRAME.md).
import { useSyncExternalStore } from "react";
import { usePlayedByTouch } from "../input/lastInput";

const DESK = "(min-width: 48rem)";
const watchDesk = (notify: () => void): (() => void) => {
  const query = window.matchMedia(DESK);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const isDesk = (): boolean => window.matchMedia(DESK).matches;

export const useDesk = (): boolean =>
  useSyncExternalStore(watchDesk, isDesk, () => true);

/** Whether the on-screen keys stand under the frame here: by touch, on a screen wide enough to have
 * one (W8). A phone has its keys whatever this says. */
export function useWideKeys(): boolean {
  const desk = useDesk();
  const touch = usePlayedByTouch();
  return desk && touch;
}
