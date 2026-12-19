// The TV's frame, in TV units (1 unit is 16 px on a 1920 by 1080 screen; tv.css `--u`): the board
// in the middle at the largest size its aspect allows, the words either side of it, the strip of
// names and faces under it, and the QR in the lobby's corner alone. Pure.
import type { TvPhase } from "./phase";

/** The board's room: the middle column's width and the height above the strip. */
export const BOARD_MAX = { w: 56, h: 50 } as const;

/** The board's box for a grid, in TV units: as large as fits, its aspect kept. */
export function boardBox(cols: number, rows: number): { w: number; h: number } {
  const aspect = cols / rows;
  if (BOARD_MAX.h * aspect <= BOARD_MAX.w)
    return { w: BOARD_MAX.h * aspect, h: BOARD_MAX.h };
  return { w: BOARD_MAX.w, h: BOARD_MAX.w / aspect };
}

/** The QR and its words show in the lobby only. Once letters land the room is underway, and a
 * finished room has nothing to join. */
export function joinShown(phase: TvPhase): boolean {
  return phase === "lobby";
}

/** The room code in groups of four, the form a person reads aloud. */
export function spacedCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, "$1 ");
}

// ---- The solve frame (owner ruling 2026-12-19): Roll call every day, open clues in a stall ----
// One 120 by 67.5 unit frame. Roll call: the roll on the left, the board large on the right. Open
// clues: the clue columns across the left, the board small in the right column under the clock.
// The board moves between its two boxes; everything else crossfades.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A grid's box inside `max`, as large as fits, its aspect kept. */
export function fitBox(
  cols: number,
  rows: number,
  max: { readonly w: number; readonly h: number },
): { w: number; h: number } {
  const aspect = cols / rows;
  if (max.h * aspect <= max.w) return { w: max.h * aspect, h: max.h };
  return { w: max.w, h: max.w / aspect };
}

/** The roll's column: from the left edge's margin, the board's column after it. */
export const ROLL_FRAME = { x: 3.5, y: 4.75, w: 51, h: 58 } as const;
/** The frame's right margin, where the board's right edge stands in both modes. */
const RIGHT = 116.5;

/** Roll call's board: up to 58 units square, right-aligned, centred down the roll's height. */
export function rollBoard(cols: number, rows: number): Box {
  const { w, h } = fitBox(cols, rows, { w: 58, h: 58 });
  return { x: RIGHT - w, y: ROLL_FRAME.y + (58 - h) / 2, w, h };
}

/**
 * Open clues' frame: the board's column on the right (`side` units wide, the clock over it), and
 * the clue columns across the rest. Sized so 25 open clues of a daily 15 by 15 fit one screen at
 * 1080p within the 2.25-unit floor (owner ruling 2026-12-19: the board smaller in this mode).
 */
export const OPEN = {
  side: 21,
  boardY: 11,
  cluesX: 3.5,
  cluesY: 7,
  cluesW: 88.5,
  cluesH: 59.5,
} as const;

/** Open clues' board: small in the right column, under the clock. */
export function openBoard(cols: number, rows: number): Box {
  const { w, h } = fitBox(cols, rows, { w: OPEN.side, h: OPEN.side });
  return { x: RIGHT - w, y: OPEN.boardY, w, h };
}
