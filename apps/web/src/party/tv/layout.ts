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
// clues (owner ruling 2026-12-20, a clue view without the board): the clue columns across the whole
// frame under the clock, each clue with its own row of squares (clueView.ts). The board fades out
// where it stands; everything else crossfades.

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
 * Open clues' frame: the head and the clock along the top (`headH` units), the clue columns across
 * the whole width under them. With the join code on, its QR takes a rail on the right (`rail` units
 * wide, `railGap` clear of the clues), so the room's code never sits over a clue.
 */
export const OPEN = {
  headH: 11.5,
  bottom: 64.5,
  rail: 14,
  railGap: 3,
} as const;

/** The open clues' box: the frame under the head, less the join code's rail while it is on. */
export function openCluesBox(join: boolean): Box {
  const x = ROLL_FRAME.x;
  const right = join ? RIGHT - OPEN.rail - OPEN.railGap : RIGHT;
  return { x, y: OPEN.headH, w: right - x, h: OPEN.bottom - OPEN.headH };
}

// ---- The screening's Page (owner ruling 2026-12-19, "page is good for tv endgame") -----------
// The board on the left, lit in place under a shown word; the right column the screening's side
// (clock, who moved it, the subtitle) until a word goes up, when it is Story's page for that word;
// the cast key, every member in their colour, along the foot.

export const PAGE = {
  head: { x: 3.5, y: 2.5, w: 50, h: 4 },
  board: { x: 3.5, y: 7.5, w: 49, h: 49 },
  column: { x: 58.5, y: 2.5, w: 58, h: 54 },
  // Clear of the row of controls' hint, which stands 1.3 units off the foot (Footlights.tsx).
  cast: { x: 3.5, y: 58.5, w: 113, h: 4.6 },
} as const;

const letters = new Intl.Segmenter("en", { granularity: "grapheme" });
const WIDE =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Extended_Pictographic}/u;

/** About how wide a line of the semibold sans is, in ems: a generous average for a letter, and a whole
 * em for a character as wide as it is tall. */
export function textEms(text: string): number {
  let ems = 0;
  for (const { segment } of letters.segment(text))
    ems += WIDE.test(segment) ? 1.05 : 0.55;
  return ems;
}

/** How the cast key sets its people so that every name stands whole for as long as it can: each
 * with a face while they fit along the foot, with a dot and a step smaller once faces would crowd
 * them, and on a second line past that. */
export type CastForm = "faces" | "dots" | "lines";

/** Each form's type size, mark with its gap, and gap between people, in units. */
const CAST = {
  faces: { em: 2.4, mark: 3.6 + 1.2, gap: 3 },
  dots: { em: 2.25, mark: 1.2 + 0.8, gap: 2.4 },
} as const;
/** The narrowest a long name is drawn: about eight letters and its ellipsis. */
const CAST_NAME_MIN = 10;

/** The form, and the widest a name may be in units: null while every name is whole. Two lines are all
 * the foot has, so past them the longest names end in an ellipsis and the short ones stay whole. */
export function castFit(names: readonly string[]): {
  readonly form: CastForm;
  readonly max: number | null;
} {
  /** How many lines they take, no name wider than `max`. */
  const lines = (form: "faces" | "dots", max = Infinity): number => {
    const { em, mark, gap } = CAST[form];
    let at = 0;
    let taken = 1;
    for (const name of names) {
      const width = mark + Math.min(max, textEms(name) * em);
      if (at > 0 && at + gap + width > PAGE.cast.w) {
        taken += 1;
        at = width;
      } else at += (at > 0 ? gap : 0) + width;
    }
    return taken;
  };
  if (lines("faces") === 1) return { form: "faces", max: null };
  if (lines("dots") === 1) return { form: "dots", max: null };
  if (lines("dots") <= 2) return { form: "lines", max: null };
  let max = PAGE.cast.w / 2;
  while (max > CAST_NAME_MIN && lines("dots", max) > 2) max -= 0.5;
  return { form: "lines", max };
}

/** The Page's board: as large as its room allows, its aspect kept, centred across that room. */
export function pageBoard(cols: number, rows: number): Box {
  const room = PAGE.board;
  const { w, h } = fitBox(cols, rows, room);
  return { x: room.x + (room.w - w) / 2, y: room.y, w, h };
}
