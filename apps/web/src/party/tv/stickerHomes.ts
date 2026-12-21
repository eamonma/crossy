// Where a reaction stands in the clue view, which has no board. A reaction names a square, so it
// lands on that square wherever the screen shows it: in the row of squares of a clue on screen,
// under the clue's text and right of its number, never over either. Where two clues on screen
// cross at the square, the sender's own word holds it, since that is the word they are on and
// cheering; else the first on screen, so a sticker stands once. A square no clue on screen holds
// (its words are done, or on another page) sends the sticker to the rail by the clock, where each
// keeps the slot it took until it leaves. Pure; ClueViewStickers.tsx draws them.
import type { Clue } from "../../domain/types";
import { clueKey } from "./roll";
import type { NewestWord } from "./words";

/** The clue a sticker stands in, by `clueKey`; null for the rail. `shown` is the clues on screen
 * in the order the screen sets them. */
export function stickerHome(
  at: { readonly cell: number; readonly userId: string },
  shown: readonly Pick<Clue, "number" | "direction" | "cells">[],
  words: readonly Pick<NewestWord, "userId" | "cells">[],
): string | null {
  const holding = shown.filter((c) => c.cells.includes(at.cell));
  if (holding.length === 0) return null;
  const own = words.find((w) => w.userId === at.userId);
  const mine =
    own === undefined
      ? undefined
      : holding.find(
          (c) =>
            c.cells.length === own.cells.length &&
            c.cells.every((x, i) => x === own.cells[i]),
        );
  return clueKey(mine ?? (holding[0] as (typeof holding)[number]));
}

/**
 * The rail's slots, from the clock outward: each sticker keeps the slot it took for as long as it
 * stands, and a newcomer takes the nearest free one. `keys` is the rail's stickers now, oldest
 * first.
 */
export function railSlots(
  prev: ReadonlyMap<string, number>,
  keys: readonly string[],
): Map<string, number> {
  const next = new Map<string, number>();
  for (const k of keys) {
    const slot = prev.get(k);
    if (slot !== undefined) next.set(k, slot);
  }
  const taken = new Set(next.values());
  for (const k of keys) {
    if (next.has(k)) continue;
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    next.set(k, slot);
    taken.add(slot);
  }
  return next;
}
