// How far the on-screen keys reach up from the bottom of the viewport, published as --keys-inset on
// <html> while they are mounted, so anything pinned there (the Toaster) can ride above them instead
// of guessing a number. Zero wherever the keys are hidden (display none).
//
// On a phone that is the keys' own height. On a wide screen the page has a margin, so the keys end
// above the window's edge, and what is between counts too. It is read from what holds the keys, which
// stands still while they slide in.
import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export const KEYS_INSET = "--keys-inset";

export function useKeysInset(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const root = document.documentElement;
    const publish = (): void => {
      const height = el.offsetHeight;
      const holder = el.parentElement;
      let under = 0;
      if (height > 0 && holder !== null && el.dataset["wide"] !== undefined) {
        const foot =
          holder.getBoundingClientRect().top +
          holder.clientTop +
          holder.clientHeight;
        under = Math.max(0, window.innerHeight - foot);
      }
      root.style.setProperty(KEYS_INSET, `${height + under}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(KEYS_INSET);
    };
  }, [ref]);
}
