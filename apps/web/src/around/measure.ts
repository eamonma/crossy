// Where the board is in its room, and what there is to step back in. Read from the page, since the board is
// placed by the solve page's frame on a desk and by its own rules on a phone (solveLayout/, styles.css).
import { outlinesFor, stepBack } from "./places";
import type { Back, Box } from "./places";

export interface Measured {
  readonly board: HTMLElement;
  readonly from: Box;
  readonly back: Back;
  /** How many of those still to come have a place (places.ts, `outlinesFor`). */
  readonly outlines: number;
  /** What the picture covers: a press here that is on nobody goes back. */
  readonly room: Box;
  /** The row under the board, where the line of a person pressed lies, and what stands there without it. */
  readonly tray: Box | null;
  readonly trayEl: HTMLElement | null;
}

/** The line's height where no tray gives it one: a person's face and a finger's room round it. */
const LINE = 52;

export function measure(
  frame: HTMLElement,
  people: number,
  toCome: number,
): Measured | null {
  const board = frame.querySelector<HTMLElement>("[data-place=board]");
  if (board === null) return null;
  const home = frame.getBoundingClientRect();
  const boxOf = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return {
      x: r.left - home.left - frame.clientLeft,
      y: r.top - home.top - frame.clientTop,
      w: r.width,
      h: r.height,
    };
  };
  // Its own size, whatever the camera has made of it since.
  const drawn = board.style.transform;
  board.style.transform = "none";
  const from = boxOf(board);
  board.style.transform = drawn;

  // A finished room on a phone has no tray.
  const found = frame.querySelector<HTMLElement>("[data-place=tray]");
  const trayEl = found?.offsetParent == null ? null : found;
  const tray = trayEl === null ? null : boxOf(trayEl);
  const stage = board.closest("[data-place=stage]");
  // On a desk the stage is no box of its own and the frame gives the board its room. On a phone the stage
  // is what there is between the clue and the keys, and the tray stands in it.
  const onDesk =
    stage === null || getComputedStyle(stage).display === "contents";
  let room = from;
  let row = tray;
  if (!onDesk) {
    const all = boxOf(stage);
    // The tray scrolls with a board that is taller than its stage. The line does not.
    const top =
      tray === null
        ? all.y + all.h
        : Math.min(tray.y, all.y + all.h - tray.h - 4);
    room = { ...all, h: top - all.y - 4 };
    row = { x: all.x, y: top, w: all.w, h: tray?.h ?? LINE };
  }
  const outlines = outlinesFor(from, room, people, toCome);
  const back = stepBack(from, room, people + outlines);
  return back === null
    ? null
    : { board, from, back, outlines, room, tray: row, trayEl };
}
