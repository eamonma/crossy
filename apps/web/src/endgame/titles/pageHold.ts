// The finish's ceremony holds the page (ENDGAME-SURFACE.md 2.8 rule 21, owner ruling 2026-12-19):
// while it plays, everything on the page but the ceremony is inert, the page does not scroll or
// overscroll, and no key reaches the room's own handlers. The ceremony stays in place in the tree:
// every sibling of it and of each of its ancestors, up to the body, is made inert, so the room's
// layout never moves. When it is over, only what this made inert is given back.
import { useEffect } from "react";
import type { RefObject } from "react";

export function useHoldPage(
  ref: RefObject<HTMLElement | null>,
  held: boolean,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!held || el === null) return;
    const body = document.body;
    const html = document.documentElement;
    const made: Element[] = [];
    const still = (node: Element) => {
      if (node.hasAttribute("inert")) return;
      node.setAttribute("inert", "");
      made.push(node);
    };
    let node: Element = el;
    while (node !== body && node.parentElement !== null) {
      const parent: Element = node.parentElement;
      for (const sib of parent.children) if (sib !== node) still(sib);
      node = parent;
    }
    // A layer the page opens at the body while the ceremony plays (a toast, a dialog) is behind it too.
    const top = node;
    const late = new MutationObserver((records) => {
      for (const r of records)
        for (const added of r.addedNodes)
          if (added instanceof Element && added !== top) still(added);
    });
    if (top === body) late.observe(body, { childList: true });

    const was = {
      html: html.style.overflow,
      body: body.style.overflow,
      over: html.style.overscrollBehavior,
    };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    const stopScroll = (e: Event) => e.preventDefault();
    // Keys stop here, before any handler of the room's. The browser's own chords still work.
    const stopKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (!e.metaKey && !e.ctrlKey && !e.altKey) e.preventDefault();
    };
    const opts = { capture: true, passive: false } as const;
    window.addEventListener("wheel", stopScroll, opts);
    window.addEventListener("touchmove", stopScroll, opts);
    window.addEventListener("keydown", stopKey, true);
    window.addEventListener("keyup", stopKey, true);

    return () => {
      late.disconnect();
      for (const m of made) m.removeAttribute("inert");
      html.style.overflow = was.html;
      body.style.overflow = was.body;
      html.style.overscrollBehavior = was.over;
      window.removeEventListener("wheel", stopScroll, opts);
      window.removeEventListener("touchmove", stopScroll, opts);
      window.removeEventListener("keydown", stopKey, true);
      window.removeEventListener("keyup", stopKey, true);
    };
  }, [ref, held]);
}
