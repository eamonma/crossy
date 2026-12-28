// The browser tab's title. A page has its own, and while nobody looks at the tab another may stand over it:
// that something waits (design/solve/ASKING.md A24). Neither ever holds a name, a clue or a puzzle's title,
// since a tab's title goes with every page view (ANALYTICS.md).
import { Copy } from "@crossy/copy/web";

/** The page's own title while the other stands over it. */
let under: string | null = null;

export const pageTitle = (): string => under ?? document.title;
export function setPageTitle(title: string): void {
  if (under === null) document.title = title;
  else under = title;
}

export function sayWaiting(waits: boolean): void {
  if (waits === (under !== null)) return;
  if (waits) {
    under = document.title;
    document.title = Copy.asking.tab;
  } else {
    document.title = under!;
    under = null;
  }
}
