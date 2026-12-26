// A button that starts something is often replaced by what came of it, and the browser then gives the
// keyboard to the page as a whole. Where the button was takes the keyboard instead, so the next Tab
// goes on from there, and Escape and a screen reader are still in the same place. In a list that is the
// line the button was on, or the line that took its place.
import { useEffect, useRef } from "react";
import type { FocusEvent, RefObject } from "react";

export interface KeptFocus<T extends HTMLElement> {
  readonly ref: RefObject<T | null>;
  readonly tabIndex: -1;
  readonly onFocus: (e: FocusEvent) => void;
  readonly onBlur: () => void;
}

/** Where in a list something is. */
interface Spot {
  readonly line: HTMLElement;
  readonly list: HTMLElement;
  readonly index: number;
}
function spotOf(element: Element): Spot | null {
  const line = element.closest<HTMLElement>("li");
  const list = line?.parentElement;
  return line === null || !list
    ? null
    : { line, list, index: [...list.children].indexOf(line) };
}
/** What takes the keyboard for something that was here. */
function inPlaceOf({ line, list, index }: Spot): HTMLElement | null {
  const now = line.isConnected
    ? line
    : list.isConnected
      ? list.children[Math.min(index, list.children.length - 1)]
      : undefined;
  return now?.querySelector<HTMLElement>("a, button:not([disabled])") ?? null;
}

/** Spread it on the element that stays. With `lines`, a line of a list in it comes first. */
export function useKeptFocus<T extends HTMLElement>({
  lines = false,
} = {}): KeptFocus<T> {
  const ref = useRef<T>(null);
  /** What has the keyboard in here. */
  const on = useRef<Element | null>(null);
  const spot = useRef<Spot | null>(null);
  useEffect(() => {
    const went = on.current;
    if (went === null || went.isConnected) return;
    on.current = null;
    // It may have been taken somewhere else on purpose.
    const now = document.activeElement;
    if (now !== null && now !== document.body) return;
    const near = spot.current && inPlaceOf(spot.current);
    (near ?? ref.current)?.focus({ preventScroll: true });
  });
  return {
    ref,
    tabIndex: -1,
    onFocus: (e) => {
      // A dialog of this page's is drawn elsewhere, and gives the keyboard back itself.
      if (lines && !ref.current?.contains(e.target)) return;
      on.current = e.target;
      spot.current = lines ? spotOf(e.target) : null;
    },
    onBlur: () => {
      // Taken off the page, it has not been left.
      if (on.current?.isConnected) on.current = null;
    },
  };
}
