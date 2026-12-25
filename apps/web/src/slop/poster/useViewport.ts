// The part of a phone's window that the keyboard leaves. The keyboard lies over the page and takes nothing
// from its layout: only `visualViewport` tells, and iOS can also slide the page up under it. So the poster
// stands where that says, at that height.
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

/** A keyboard takes more than this, and the browser's own bars take less. */
const KEYS = 120;

/** Keeps `--tall` and `--over` on the element, in pixels, and `data-keys` while the keyboard is up. The
 * answer is for when the keyboard is about to go: the page has its whole height at once, and the keyboard
 * leaves from over it. */
export function useViewport(page: RefObject<HTMLElement | null>): () => void {
  const tallest = useRef(0);
  const stand = useRef((tall: number, over: number): void => {
    const { current } = page;
    if (current === null) return;
    current.style.setProperty("--tall", `${tall.toFixed(1)}px`);
    current.style.setProperty("--over", `${over.toFixed(1)}px`);
    current.toggleAttribute("data-keys", tallest.current - tall > KEYS);
  }).current;
  useLayoutEffect(() => {
    // Not in every browser.
    const view = window.visualViewport ?? null;
    let wide = 0;
    const look = (): void => {
      // Somebody has zoomed in to read: the page stays as it is under the glass.
      if (view !== null && view.scale > 1.01) return;
      const tall = view?.height ?? window.innerHeight;
      // Turned on its side, or a window made narrower: another height is the whole height.
      if (window.innerWidth !== wide) {
        wide = window.innerWidth;
        tallest.current = 0;
      }
      tallest.current = Math.max(tallest.current, tall, window.innerHeight);
      stand(tall, view?.offsetTop ?? 0);
    };
    look();
    view?.addEventListener("resize", look);
    view?.addEventListener("scroll", look);
    window.addEventListener("resize", look);
    return () => {
      view?.removeEventListener("resize", look);
      view?.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [stand]);
  return () => {
    if (tallest.current > 0) stand(tallest.current, 0);
  };
}
