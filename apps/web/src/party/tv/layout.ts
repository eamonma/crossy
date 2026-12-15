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
