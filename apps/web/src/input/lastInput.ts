// The last input wins (design/solve/FRAME.md W8). A page cannot ask whether a tablet has a keyboard
// attached, so it goes by what the person last played with: a finger or a pen on the board, or our own
// keys, is touch, and a letter from a keyboard is a keyboard. `playedWith` is the whole rule. The store
// under it holds the answer for the page and keeps it for this browser, so the next room is drawn right
// from its first frame.
import { useSyncExternalStore } from "react";
import { primaryPointerIsCoarse } from "./coarsePointer";

export type Hand = "touch" | "hardware";

export type Input =
  /** A press on the board, by its PointerEvent's `pointerType`. */
  | { readonly kind: "press"; readonly pointer: string }
  /** A keydown on the board. `plain` is no modifier but Shift; `trusted` is the browser's word that a
   * person made it. */
  | {
      readonly kind: "key";
      readonly key: string;
      readonly plain: boolean;
      readonly trusted: boolean;
    }
  /** A press of a key of our own. */
  | { readonly kind: "ours" };

const TYPED = /^(?:[A-Za-z]|Backspace|Arrow(?:Up|Down|Left|Right))$/;

/** What one input says of how the person plays, or null where it says nothing. */
function said(input: Input): Hand | null {
  switch (input.kind) {
    case "ours":
      return "touch";
    case "press":
      return input.pointer === "touch" || input.pointer === "pen"
        ? "touch"
        : null;
    case "key":
      return input.trusted && input.plain && TYPED.test(input.key)
        ? "hardware"
        : null;
  }
}

/** What the person plays with: the last input that says, else what this browser last used, else what
 * its primary pointer suggests. */
export function playedWith(
  start: {
    readonly coarse: boolean;
    /** As it was read from storage: anything at all, or null for nothing. */
    readonly remembered: string | null;
  },
  inputs: readonly Input[],
): Hand {
  const { coarse, remembered } = start;
  const first: Hand =
    remembered === "touch" || remembered === "hardware"
      ? remembered
      : coarse
        ? "touch"
        : "hardware";
  return inputs.reduce<Hand>((was, input) => said(input) ?? was, first);
}

export const LAST_INPUT_KEY = "crossy:last-input";

function read(): string | null {
  try {
    return window.localStorage.getItem(LAST_INPUT_KEY);
  } catch {
    return null;
  }
}

let hand: Hand | null = null;
/** What the storage holds, so that a letter typed writes nothing the last one did not. */
let kept: string | null = null;
const listeners = new Set<() => void>();

function get(): Hand {
  if (hand === null) {
    kept = read();
    hand = playedWith(
      { coarse: primaryPointerIsCoarse(), remembered: kept },
      [],
    );
  }
  return hand;
}

export const lastInput = {
  get,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  note(input: Input): void {
    if (said(input) === null) return;
    const was = get();
    const now = playedWith({ coarse: false, remembered: was }, [input]);
    hand = now;
    if (kept !== now) {
      kept = now;
      try {
        window.localStorage.setItem(LAST_INPUT_KEY, now);
      } catch {
        // It still holds for this page.
      }
    }
    if (now !== was) listeners.forEach((listener) => listener());
  },
  /** For tests: forget what was read. */
  forget(): void {
    hand = null;
  },
};

/** Whether touch is how the person is playing, so that a wide screen has the keys too. */
export const usePlayedByTouch = (): boolean =>
  useSyncExternalStore(lastInput.subscribe, get, () => "hardware" as Hand) ===
  "touch";
