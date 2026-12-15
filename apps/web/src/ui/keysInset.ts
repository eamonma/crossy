// The on-screen keys' measured height, published as --keys-inset on <html> while they are
// mounted, so anything pinned to the bottom of the viewport (the Toaster) can ride above them
// instead of guessing a number. Zero wherever the keys are hidden (desktop: display none).
import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export const KEYS_INSET = "--keys-inset";

export function useKeysInset(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const root = document.documentElement;
    const publish = (): void =>
      root.style.setProperty(KEYS_INSET, `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(KEYS_INSET);
    };
  }, [ref]);
}
