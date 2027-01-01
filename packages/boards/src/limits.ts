// What is too much. The heaviest look there is, Window Box on a grid of 25 by 25, has 700 shapes and 22 KB (15 by
// 15: 310 and 15 KB), so a strip has room for that and for what a maker adds. An ending of this size comes with
// the answer that says there is one, and nobody waits for it after the last letter.
import type { Drawing, Strip } from "@crossy/protocol/boards";
import { countOf } from "./drawing";

/** How long a board takes to come, where nothing says. */
export const MS = 1_000;

export const LIMITS = {
  boards: 6,
  /** Everybody waits for an ending, `hold` and all. */
  ms: 15_000,
  things: 20,
  /** In all things together: each is drawn again at every frame. */
  shapes: 1_200,
  /** Of the strip's JSON. */
  bytes: 96 * 1024,
} as const;
export type Limit = keyof typeof LIMITS;

/** What no one drawing may pass, so that it can be read in no time. */
export const COLORS_MAX = 64;
export const VALUES_MAX = 256;
export const DEEPEST = 4;

/** In UTF-8. */
export function bytesOf(value: unknown): number {
  let bytes = 0;
  for (const letter of JSON.stringify(value) ?? "") {
    const code = letter.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Which limits a strip passes. Whoever makes one asks before it is kept, and whoever reads one asks again. */
export function overLimits(strip: Strip): readonly Limit[] {
  const much: Readonly<Record<Limit, number>> = {
    boards: strip.boards.length,
    ms: strip.boards
      .slice(1)
      .reduce((sum, { ms = MS, hold = 0 }) => sum + ms + hold, 0),
    things: strip.things.length,
    shapes: strip.things.reduce(
      (sum, { drawing }) => sum + (drawing ? countOf(drawing.marks) : 0),
      0,
    ),
    bytes: bytesOf(strip),
  };
  return (Object.keys(LIMITS) as Limit[]).filter(
    (limit) =>
      much[limit] > LIMITS[limit] || (limit === "boards" && much.boards < 2),
  );
}
export const layerFits = (drawing: Drawing): boolean =>
  countOf(drawing.marks) <= LIMITS.shapes && bytesOf(drawing) <= LIMITS.bytes;
