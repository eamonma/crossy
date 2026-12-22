// How a phone's room is shared out: the grid across the top, the row of tabs, and the tab in front
// below them. Where words are written the grid gives most of its room to them and shows a strip of
// itself, with the entry in hand in the middle. Pure.
import type { PhoneTab } from "../editor/PhoneTabs";

export const PHONE_TABS = 48;
/** The most of the room the whole grid takes, so there is always something under it. */
const SHARE = 0.58;
/** A square in the strip, in points, where the grid is not wider than the phone at that size. */
const SQUARE = 26;
/** The strip's height: five rows of a daily grid, and three over the system keyboard. */
const STRIP = 130;
const STRIP_TYPING = 78;
/** Over the system keyboard a short phone's strip is thinner still: the field comes first. */
const SHARE_TYPING = 0.22;

export interface PhoneRoom {
  /** The grid's height. */
  readonly grid: number;
  /** Where what is under the grid and the tabs starts. */
  readonly below: number;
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
  if (!typing && tab !== "clues") {
    const grid = Math.min((width * rows) / cols, SHARE * height);
    return { grid, below: grid + PHONE_TABS, strip: null };
  }
  const strip = Math.min(SQUARE, width / cols);
  const most = typing ? Math.min(STRIP_TYPING, SHARE_TYPING * height) : STRIP;
  const grid = Math.min(most, strip * rows);
  return { grid, below: typing ? grid : grid + PHONE_TABS, strip };
}

/** How far down the grid the strip starts, in points: the entry in the middle, or the cursor where
 * the entry is longer than the strip. `first`, `last` and `at` are rows. */
export function stripScroll({
  cell,
  rows,
  height,
  first,
  last,
  at,
}: {
  cell: number;
  rows: number;
  height: number;
  first: number;
  last: number;
  at: number;
}): number {
  const top = first * cell;
  const end = (last + 1) * cell;
  const middle =
    end - top <= height
      ? (top + end - height) / 2
      : Math.min(end - height, Math.max(top, (at + 0.5) * cell - height / 2));
  return Math.min(Math.max(0, middle), Math.max(0, cell * rows - height));
}
