// The browser tab's title in a waiting room: that a puzzle is being made, then that it is ready, which
// stays until the person looks. It never holds the words or the puzzle's title: a tab's title goes with
// every page view (ANALYTICS.md, "Slop").
import { Copy } from "@crossy/copy/web";
import { pageTitle, setPageTitle } from "../ui/tabTitle";

let before: string | null = null;

function put(title: string): void {
  before ??= pageTitle();
  setPageTitle(title);
}
function back(): void {
  if (before !== null) setPageTitle(before);
  before = null;
}

export const sayMaking = (): void => put(Copy.slop.tab.making);
export const sayNothing = back;

const LOOKS = ["pointerdown", "keydown", "focus"] as const;
/** Someone already looking has seen the puzzle arrive by now. */
const SEEN_MS = 4_000;

export function sayReady(): void {
  put(Copy.slop.tab.ready);
  const looked = (): void => {
    for (const look of LOOKS) window.removeEventListener(look, looked);
    back();
  };
  for (const look of LOOKS) window.addEventListener(look, looked);
  if (document.hasFocus()) setTimeout(looked, SEEN_MS);
}
