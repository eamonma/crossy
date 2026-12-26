// A button that starts something is often replaced by what came of it, and the browser then gives the
// keyboard to the page as a whole. Where the button was takes the keyboard instead, so the next Tab
// goes on from there, and Escape and a screen reader are still in the same place.
import { useEffect, useRef } from "react";
import type { FocusEvent, RefObject } from "react";

export interface KeptFocus<T extends HTMLElement> {
  readonly ref: RefObject<T | null>;
  readonly tabIndex: -1;
  readonly onFocus: (e: FocusEvent) => void;
  readonly onBlur: () => void;
}

/** Spread it on the element that stays. */
export function useKeptFocus<T extends HTMLElement>(): KeptFocus<T> {
  const ref = useRef<T>(null);
  /** What has the keyboard in here. */
  const on = useRef<Element | null>(null);
  useEffect(() => {
    const went = on.current;
    if (went === null || went.isConnected) return;
    on.current = null;
    // It may have been taken somewhere else on purpose.
    const now = document.activeElement;
    if (now === null || now === document.body)
      ref.current?.focus({ preventScroll: true });
  });
  return {
    ref,
    tabIndex: -1,
    onFocus: (e) => void (on.current = e.target),
    onBlur: () => {
      // Taken off the page, it has not been left.
      if (on.current?.isConnected) on.current = null;
    },
  };
}
