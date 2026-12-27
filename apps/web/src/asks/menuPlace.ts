// Where the menu of a held clue opens, so that the clue's words stay where they were: the top left corner
// of the menu, its width, and the gutter that puts its names in line with those words.
import type { HeldClue } from "./useCluePress";

/** From the menu's top edge to its line of clue text: its border, its room, and the clue's name. */
const HEAD = 29;
/** The menu's line height for a clue from the band or the bar (asks.css). */
const LINE = 22;
const EDGE = 8;
const TOUCH = { gutter: 50, widest: 420 } as const;
const DESK = { gutter: 42, narrowest: 288, widest: 352 } as const;

export interface MenuPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly gutter: number;
  /** How far down the menu the held words are, where it opens from. */
  readonly words: number;
}

export function menuPlace({ on, by, element }: HeldClue): MenuPlace {
  const held = element.getBoundingClientRect();
  const words = element.querySelector("[data-clue-words]");
  const box = words?.getBoundingClientRect() ?? held;
  const pad = words === null ? null : getComputedStyle(words);
  const left = box.left + (parseFloat(pad?.paddingLeft ?? "") || 0);
  // The band sets its clue larger, on a taller line.
  const taller =
    on === "row" ? 0 : ((parseFloat(pad?.lineHeight ?? "") || LINE) - LINE) / 2;
  const top = box.top + (parseFloat(pad?.paddingTop ?? "") || 0) + taller;
  const wide = window.innerWidth;
  // A finger's menu is as wide as the phone.
  const phone = by === "touch" || on === "bar";
  const width = Math.min(
    wide - EDGE * 2,
    phone
      ? TOUCH.widest
      : Math.min(
          DESK.widest,
          Math.max(DESK.narrowest, on === "row" ? held.width + 2 : 0),
        ),
  );
  const gutter = phone ? TOUCH.gutter : DESK.gutter;
  const x = Math.max(EDGE, Math.min(left - gutter - 1, wide - EDGE - width));
  return { x, y: Math.max(EDGE, top - HEAD), width, gutter, words: HEAD };
}
