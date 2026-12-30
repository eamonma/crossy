// The styles of printed page there are to choose from, and the one this person chose last, kept on this
// browser. Another style is another entry here, with the pages it draws.
import { Copy } from "@crossy/copy/web";
import type { Ink } from "./PrintedPages";

export interface PageStyle {
  readonly id: string;
  readonly name: string;
  readonly says: string;
  readonly ink: Ink;
}
/** What the browser's own Print command prints, and what is chosen the first time. */
export const EVERYDAY: PageStyle = {
  id: "everyday",
  ...Copy.print.style.everyday,
  ink: "full",
};
export const PAGE_STYLES: readonly PageStyle[] = [
  EVERYDAY,
  { id: "little-ink", ...Copy.print.style.littleInk, ink: "little" },
];

export const STYLE_KEY = "crossy:print-style";
/** A style that is not there any more, or storage that cannot be read, is the everyday page. */
export function lastStyle(): PageStyle {
  try {
    const id = window.localStorage.getItem(STYLE_KEY);
    return PAGE_STYLES.find((style) => style.id === id) ?? EVERYDAY;
  } catch {
    return EVERYDAY;
  }
}
export function keepStyle(style: PageStyle): void {
  try {
    window.localStorage.setItem(STYLE_KEY, style.id);
  } catch {
    // Kept for this page only.
  }
}
