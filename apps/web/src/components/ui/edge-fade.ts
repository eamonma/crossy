// A scrolled list that goes under its edges softly. The paint is the .edge-fade mask in styles.css;
// this sets how tall each fade is, and which row is drawn whole through it. shadcn's scroll-fade
// class is not used: where there is no scroll-driven animation it fades a list at its ends and one
// that fits, and it has no way to leave a row out.
import { useLayoutEffect, type RefObject } from "react";

/** The fades at full height, in px: one row and a little at the top, two at the bottom. The
 *  scroll-padding in styles.css goes with these. */
const TOP = 40;
const BOTTOM = 64;

export interface Fade {
  top: number;
  bottom: number;
}

/** How tall each fade stands: what is left to scroll past that edge, up to its full height, and on
 *  a very short list at most a fifth and a quarter of it. */
export function edgeFade({
  scrollTop,
  clientHeight,
  scrollHeight,
}: {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}): Fade {
  const fade = (left: number, most: number) =>
    left < 1 ? 0 : Math.min(left, most);
  return {
    top: fade(scrollTop, Math.min(TOP, clientHeight / 5)),
    bottom: fade(
      scrollHeight - clientHeight - scrollTop,
      Math.min(BOTTOM, clientHeight / 4),
    ),
  };
}

/** Whether any of a row, placed from the list's top, is in a fade. */
export function inFade(
  row: { top: number; height: number },
  clientHeight: number,
  fade: Fade,
): boolean {
  return (
    row.top < fade.top || row.top + row.height > clientHeight - fade.bottom
  );
}

/** Keeps the list's fades and its whole rows in step with scrolling, its size and its rows. The
 *  list's rows are its `li`s. */
export function useEdgeFade(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const list = ref.current;
    if (list === null) return;
    // On a touch screen :hover stays on the row last tapped.
    const hovers = window.matchMedia("(hover: hover)");
    const written = new Map<string, string>();
    const put = (name: string, px: number) => {
      const value = `${px}px`;
      if (written.get(name) === value) return;
      written.set(name, value);
      list.style.setProperty(name, value);
    };

    const paint = () => {
      const { clientHeight } = list;
      const fade = edgeFade(list);
      put("--fade-top", fade.top);
      put("--fade-bottom", fade.bottom);
      const keep = (name: "hover" | "focus", row: Element | null) => {
        let top = 0;
        let height = 0;
        if (row !== null) {
          const box = row.getBoundingClientRect();
          const place = {
            top: box.top - list.getBoundingClientRect().top,
            height: box.height,
          };
          if (inFade(place, clientHeight, fade)) ({ top, height } = place);
        }
        put(`--fade-${name}-top`, top);
        put(`--fade-${name}-height`, height);
      };
      keep("hover", hovers.matches ? list.querySelector("li:hover") : null);
      keep("focus", list.querySelector("li:has(:focus-visible)"));
    };

    let frame = 0;
    const ask = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    };
    const events = [
      "scroll",
      "pointerover",
      "pointerleave",
      "focusin",
      "focusout",
    ];
    for (const event of events)
      list.addEventListener(event, ask, { passive: true });
    const sizes = new ResizeObserver(ask);
    sizes.observe(list);
    for (const child of list.children) sizes.observe(child);
    paint();
    return () => {
      cancelAnimationFrame(frame);
      for (const event of events) list.removeEventListener(event, ask);
      sizes.disconnect();
    };
  }, [ref]);
}
