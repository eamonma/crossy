// What a wide room says in a toast lies over the reactions, where the line it answers stood (asks/AskLine.tsx), and
// so over no clue, no letter and no key, in any arrangement. The Toaster is the app's and stands outside the room, so
// the place is published on <html>, as the keys' is (ui/keysInset.ts). With none it keeps to the foot of the window.
import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import type { Rect } from "./layout";

/** How far the middle of the tray is from the window's own. */
const ACROSS = "--toasts-across";
/** The foot of a toast of one line in the middle of the tray, over the foot of the window. */
const FOOT = "--toasts-foot";
const HALF_A_TOAST = "1.125rem";

export function useToastsOnTray(
  frame: RefObject<HTMLElement | null>,
  tray: Rect | null,
): void {
  useLayoutEffect(() => {
    const el = frame.current;
    if (el === null || tray === null) return;
    const root = document.documentElement;
    const { left, top } = el.getBoundingClientRect();
    const across = left + tray.x + tray.w / 2 - window.innerWidth / 2;
    const up = window.innerHeight - (top + tray.y + tray.h / 2);
    root.style.setProperty(ACROSS, `${across}px`);
    root.style.setProperty(FOOT, `calc(${up}px - ${HALF_A_TOAST})`);
    return () => {
      root.style.removeProperty(ACROSS);
      root.style.removeProperty(FOOT);
    };
  }, [frame, tray]);
}
