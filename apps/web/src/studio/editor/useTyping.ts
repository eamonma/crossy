// A phone's system keyboard, when it comes up for a field under the grid. It covers half the page and
// tells it nothing: the page keeps its size, and iOS slides it up to show the field, bars and all. So
// the editor takes the height that is left, from the moment the field has the focus, which leaves
// iOS nothing to slide.
import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { slide } from "./slide";

/** Less than this is the browser's own bars coming and going. */
const KEYBOARD = 120;
/** The share of the page a keyboard takes, until one has been seen. */
const USUAL = 0.47;
/** With no keyboard on screen by now, there is one on the desk. */
const LATE_MS = 1500;
/** What it has taken, by the width of the page: it is lower on a phone on its side. */
const seen = new Map<number, number>();

const FIELD =
  'textarea, [contenteditable="true"], input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="range"])';
const isWriting = (within: HTMLElement): boolean => {
  const at = document.activeElement;
  return (
    at !== null &&
    within.contains(at) &&
    at.matches(FIELD) &&
    at.closest('.st-panel:not([data-panel="grid"])') !== null
  );
};

/** iOS slides the page until a field it has focused is in the middle of what the keyboard leaves,
 * even one that is in full view. It never slides for a field above the page, so for the frame in
 * which it looks, this one is. */
function stayPut(field: HTMLElement | null): void {
  if (field === null) return;
  field.style.transform = "translateY(-200vh)";
  requestAnimationFrame(() => {
    field.style.transform = "";
  });
}

/** Whether it is up. The height left over it is written on the editor's own element, `--st-room`. */
export function useTyping(
  ref: RefObject<HTMLElement | null>,
  phone: boolean,
): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const editor = ref.current;
    const view = window.visualViewport;
    if (editor === null || view == null || !phone) return;
    const page = document.documentElement;
    let on = false;
    let late = 0;
    // The page's own height, by its width. Safari can count the page as short as what is left over
    // the keyboard for a moment, so the most it has been is what it is.
    const heights = new Map<number, number>();
    const whole = (): number => {
      const { clientWidth, clientHeight } = page;
      const most = Math.max(heights.get(clientWidth) ?? 0, clientHeight);
      heights.set(clientWidth, most);
      return most;
    };
    whole();
    const covered = (): number => whole() - view.height;
    let field: HTMLElement | null = null;
    const top = (element: Element | null): number =>
      element?.getBoundingClientRect().top ?? 0;
    const set = (next: boolean, height = 0): void => {
      if (next) editor.style.setProperty("--st-room", `${height}px`);
      if (next === on) {
        if (next) field?.scrollIntoView({ block: "nearest" });
        return;
      }
      on = next;
      if (next) field = document.activeElement as HTMLElement;
      const grid = editor.querySelector('[data-panel="grid"]');
      const was = [top(field), top(grid)] as const;
      // On the page before the browser looks for somewhere to put the field.
      flushSync(() => setTyping(next));
      if (next) field?.scrollIntoView({ block: "nearest" });
      slide(field?.closest(".st-panel"), was[0] - top(field));
      slide(grid, was[1] - top(grid));
      if (next) stayPut(field);
    };
    const onFocus = (): void => {
      if (!isWriting(editor)) return;
      window.clearTimeout(late);
      if (covered() > KEYBOARD) {
        stayPut(document.activeElement as HTMLElement);
        return set(true, view.height);
      }
      if (!window.matchMedia("(pointer: coarse)").matches) return;
      set(true, whole() - (seen.get(page.clientWidth) ?? USUAL * whole()));
      late = window.setTimeout(() => {
        if (covered() <= KEYBOARD) set(false);
      }, LATE_MS);
    };
    // The focus may be on its way to another field.
    const onBlur = (): void => {
      requestAnimationFrame(() => {
        if (isWriting(editor)) return;
        window.clearTimeout(late);
        set(false);
      });
    };
    const onView = (): void => {
      // Zoomed in by hand, less of the page shows for another reason.
      if (view.scale > 1.01) return;
      const up = covered() > KEYBOARD;
      if (!up) return set(false);
      seen.set(page.clientWidth, covered());
      if (!isWriting(editor)) return;
      window.clearTimeout(late);
      set(true, view.height);
      if (view.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
    };
    editor.addEventListener("focusin", onFocus);
    editor.addEventListener("focusout", onBlur);
    view.addEventListener("resize", onView);
    view.addEventListener("scroll", onView);
    return () => {
      window.clearTimeout(late);
      editor.removeEventListener("focusin", onFocus);
      editor.removeEventListener("focusout", onBlur);
      view.removeEventListener("resize", onView);
      view.removeEventListener("scroll", onView);
      setTyping(false);
    };
  }, [ref, phone]);
  return typing;
}
