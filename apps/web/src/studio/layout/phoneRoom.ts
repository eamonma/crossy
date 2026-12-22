// How a phone's room is shared out. Held upright: the grid across the top, the row of tabs, and the
// tab in front below them. On its side: the grid at the left, at its full height, and the rest
// beside it. Where words are written the grid gives most of its room to them and shows a strip of
// itself, with the entry in hand in the middle. Pure.
import type { PhoneTab } from "../contracts";
import type { Rect } from "./solve";

export const PHONE_TABS = 48;
/** The most of the room the whole grid takes, so there is always something under it. */
const SHARE = 0.58;
/** The most of the width it takes at the left, so the letter keys are still wide enough. */
const SHARE_BESIDE = 0.48;
/** A square in the strip, in points, where the grid is not wider than the phone at that size. */
const SQUARE = 26;
/** The strip's height: five rows of a daily grid, and three over the system keyboard. */
const STRIP = 130;
const STRIP_TYPING = 78;
/** Over the system keyboard a short phone's strip is thinner still: the field comes first. */
const SHARE_TYPING = 0.22;

export interface PhoneRoom {
  readonly grid: Rect;
  /** The row of tabs; null while the system keyboard is up. */
  readonly tabs: Rect | null;
  /** What the tab in front has. */
  readonly front: Rect;
  /** A strip of the grid shows, with squares this large; null for the whole grid. */
  readonly strip: number | null;
}

export function phoneRoom({
  width,
  height,
  shape: { cols, rows },
  tab = "keyboard",
  typing = false,
}: {
  width: number;
  height: number;
  shape: { readonly cols: number; readonly rows: number };
  tab?: PhoneTab;
  /** The system keyboard is up for a field under the grid. The tabs are away while it is. */
  typing?: boolean;
}): PhoneRoom {
  const tabs = typing ? 0 : PHONE_TABS;
  const share = (x: number, y: number, grid: Rect, strip: number | null) => ({
    grid,
    tabs: typing ? null : { x, y, w: width - x, h: tabs },
    front: { x, y: y + tabs, w: width - x, h: height - y - tabs },
    strip,
  });
  // The system keyboard leaves an upright phone less height than width too, but never this little.
  if (width > (typing ? 2 : 1.2) * height) {
    const w = Math.min((height * cols) / rows, SHARE_BESIDE * width);
    // A line or two is all there is over the keyboard: the field has it, and the grid is away.
    if (typing) return share(0, 0, { x: 0, y: 0, w: 0, h: height }, null);
    return share(w, 0, { x: 0, y: 0, w, h: height }, null);
  }
  if (!typing && tab !== "clues") {
    const h = Math.min((width * rows) / cols, SHARE * height);
    return share(0, h, { x: 0, y: 0, w: width, h }, null);
  }
  const strip = Math.min(SQUARE, width / cols);
  const most = typing ? Math.min(STRIP_TYPING, SHARE_TYPING * height) : STRIP;
  const h = Math.min(most, strip * rows);
  return share(0, h, { x: 0, y: 0, w: width, h }, strip);
}
