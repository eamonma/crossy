// A strip of boards: what each has, and where everything is at a given millisecond. A change holds from its
// board on, until a later board changes the same property.
import type {
  Board,
  Colors,
  Part,
  SquaresChange,
  Strip,
  Thing,
  ThingChange,
  Way,
} from "@crossy/protocol/boards";
import { MS } from "./limits";
import { along, clamp, colorsMixed, gentle, lerp } from "./numbers";
import { listedAt } from "./squares";
import type { GridSize } from "./squares";

export type Frame = NonNullable<ThingChange["frame"]>;

/** All there is to say of a thing on one board. */
export interface ThingOn {
  readonly id: string;
  readonly shown: number;
  readonly way: Way;
  readonly state: number;
  readonly strength: number;
  readonly colors: Colors | null;
  readonly frame: Frame;
  readonly alt: string | null;
}
export interface BoardOn {
  /** What is there, the lowest first. */
  readonly things: readonly ThingOn[];
  readonly dark: number;
  readonly gone: readonly number[];
  readonly lit: readonly number[];
  readonly line: string | null;
}

type Held = Omit<ThingOn, "frame"> & { readonly frame: Frame | null };
const UNTIL_SAID: Omit<Held, "id"> = {
  shown: 0,
  way: "once",
  state: 0,
  strength: 1,
  colors: null,
  frame: null,
  alt: null,
};

/** What the first board says that is never on it: it would take a letter, or tell of the end. */
const saysOnFirst = (
  thing: Thing<unknown>,
  change: ThingChange,
): ThingChange =>
  change.shown === undefined
    ? change
    : {
        ...change,
        shown: change.shown > 0 && thing.over !== "letters" ? 1 : 0,
      };

/** What has been said of a thing by board `k`, whether or not it is there. */
export function heldAt(
  strip: Strip<unknown>,
  thing: Thing<unknown>,
  k: number,
): Held {
  let held: Held = { id: thing.id, ...UNTIL_SAID };
  for (let i = 0; i <= k; i += 1) {
    const said = strip.boards[i]!.things?.[thing.id];
    if (said === undefined) continue;
    const change = i === 0 ? saysOnFirst(thing, said) : said;
    const pick = <K extends keyof Held & keyof ThingChange>(key: K): Held[K] =>
      change[key] === undefined ? held[key] : (change[key] as Held[K]);
    held = {
      id: thing.id,
      shown: pick("shown"),
      way: pick("way"),
      state: pick("state"),
      strength: pick("strength"),
      colors: pick("colors"),
      frame: pick("frame"),
      alt: pick("alt"),
    };
  }
  return held;
}
export const isThere = (held: Held): held is ThingOn =>
  held.shown > 0 && held.frame !== null;

/** The last board up to `k` that says something of the letters or the light. The first never does. */
function lastSaid<K extends "dark" | "gone" | "lit">(
  strip: Strip<unknown>,
  k: number,
  key: K,
): Board[K] | undefined {
  for (let i = k; i > 0; i -= 1) {
    const said = strip.boards[i]![key];
    if (said !== undefined) return said;
  }
  return undefined;
}

/** All that is on board `k`, its own and what holds from the boards before. */
export function boardAt(strip: Strip<unknown>, k: number): BoardOn {
  const lit = lastSaid(strip, k, "lit");
  const cells = lit?.cells ?? [];
  return {
    things: strip.things
      .map((thing) => heldAt(strip, thing, k))
      .filter(isThere),
    dark: lastSaid(strip, k, "dark")?.to ?? 0,
    gone: lastSaid(strip, k, "gone")?.cells ?? [],
    lit: cells,
    line: cells.length === 0 ? null : (lit?.line ?? null),
  };
}

// ---- Along one clock

/** A thing at one moment. What is drawn for it is found by its id. */
export type ThingAt = Omit<ThingOn, "alt">;
/** A square, and how far its letter has gone or how brightly it shines. */
export type SquareAt = readonly [cell: number, p: number];
export interface Moment {
  /** The board that is there, or on its way. */
  readonly k: number;
  readonly things: readonly ThingAt[];
  readonly dark: number;
  readonly gone: readonly SquareAt[];
  readonly lit: readonly SquareAt[];
}

export const lengthOf = (strip: Strip<unknown>): number =>
  strip.boards
    .slice(1)
    .reduce((sum, { ms = MS, hold = 0 }) => sum + ms + hold, 0);

const WHOLE: Part = [0, 1];
const numbersBetween = (a: Frame, b: Frame, t: number): Frame => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  w: lerp(a.w, b.w, t),
  h: lerp(a.h, b.h, t),
});

/** A thing as it is seen. Its words are its board's, and are spoken once. */
const seenAs = (
  { id, shown, way, state, strength, colors, frame }: ThingOn,
  more: Partial<ThingAt> = {},
): ThingAt => ({
  id,
  shown,
  way,
  state,
  strength,
  colors,
  frame,
  ...more,
});
function thingBetween(
  was: Held,
  is: Held,
  said: ThingChange | undefined,
  p: number,
): ThingAt | null {
  const q = along(p, said?.when ?? WHOLE);
  const moved = along(p, said?.moves ?? said?.when ?? WHOLE);
  const before = isThere(was) ? was : null;
  const after = isThere(is) ? is : null;
  const shown = lerp(before?.shown ?? 0, after?.shown ?? 0, q);
  if (shown <= 0) return null;
  const coming = { shown, way: is.way };
  // What goes, goes as it was. What comes is as it will be, its own way still to go.
  if (after === null) return before && seenAs(before, coming);
  if (before === null)
    return seenAs(after, { ...coming, state: after.state * moved });
  const t = gentle(q);
  return seenAs(after, {
    ...coming,
    state: lerp(before.state, after.state, moved),
    strength: lerp(before.strength, after.strength, t),
    colors: colorsMixed(before.colors, after.colors, q),
    frame: numbersBetween(before.frame, after.frame, t),
  });
}

/** Where some go and some come, the going has this much of the time. */
const GOING = 0.25;
function squaresBetween(
  grid: GridSize,
  was: readonly number[],
  is: readonly number[],
  said: SquaresChange | undefined,
  p: number,
): readonly SquareAt[] {
  const q = along(p, said?.when ?? WHOLE);
  const going = was.filter((cell) => !is.includes(cell));
  const coming = is.filter((cell) => !was.includes(cell));
  const both = going.length > 0 && coming.length > 0;
  const gone = clamp(both ? q / GOING : q);
  const come = clamp(both ? (q - GOING) / (1 - GOING) : q);
  return [
    ...is.map((cell): SquareAt => {
      const i = coming.indexOf(cell);
      return [cell, i < 0 ? 1 : listedAt(grid, coming, i, said?.way, come)];
    }),
    ...going.map((cell): SquareAt => [cell, 1 - gentle(gone)]),
  ].filter(([, s]) => s > 0);
}

/** Where everything is, `ms` after the last letter landed. */
export function momentAt(
  strip: Strip<unknown>,
  grid: GridSize,
  ms: number,
): Moment {
  const last = strip.boards.length - 1;
  let [k, from] = [0, 0];
  // The board whose time it is: on its way until `ms` of its own, and then there until `hold` is over.
  while (k < last && ms > from) {
    k += 1;
    const { ms: takes = MS, hold = 0 } = strip.boards[k]!;
    if (k === last || ms <= from + takes + hold) break;
    from += takes + hold;
  }
  if (k === 0) return still(strip, 0);
  const board = strip.boards[k]!;
  const takes = board.ms ?? MS;
  if (ms - from >= takes) return still(strip, k);
  const p = (ms - from) / takes;
  const [a, b] = [boardAt(strip, k - 1), boardAt(strip, k)];
  return {
    k,
    things: strip.things.flatMap((thing) => {
      const [was, is] = [heldAt(strip, thing, k - 1), heldAt(strip, thing, k)];
      const at = thingBetween(was, is, board.things?.[thing.id], p);
      return at === null ? [] : [at];
    }),
    dark: lerp(a.dark, b.dark, gentle(along(p, board.dark?.when ?? WHOLE))),
    gone: squaresBetween(grid, a.gone, b.gone, board.gone, p),
    lit: squaresBetween(grid, a.lit, b.lit, board.lit, p),
  };
}
function still(strip: Strip<unknown>, k: number): Moment {
  const { things, dark, gone, lit } = boardAt(strip, k);
  const whole = (cells: readonly number[]): SquareAt[] =>
    cells.map((cell) => [cell, 1]);
  return {
    k,
    things: things.map((one) => seenAs(one)),
    dark,
    gone: whole(gone),
    lit: whole(lit),
  };
}

const LESS_MOTION_MS = 600;
/** Where somebody asks for less motion: how solid the last board is over the first. Nothing else changes. */
export const lessMotionAt = (ms: number): number =>
  gentle(clamp(ms / LESS_MOTION_MS));
