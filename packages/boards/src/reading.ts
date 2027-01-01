// What came over the wire, read as though anybody had written it. What cannot be read was never said, and a name
// nobody knows is passed over, so no part of a board can take the board with it.
import { PICTURE_HASH } from "@crossy/protocol";
import type { ArtFrame, ArtLayer } from "@crossy/protocol";
import { EASES, ONS, OVERS, WAYS } from "@crossy/protocol/boards";
import type {
  Board,
  Colors,
  Drawing,
  DrawnLayer,
  Mark,
  Part,
  Place,
  SquaresChange,
  StillMark,
  Strip,
  Thing,
  ThingChange,
  Track,
} from "@crossy/protocol/boards";
import {
  COLORS_MAX,
  DEEPEST,
  LIMITS,
  VALUES_MAX,
  layerFits,
  overLimits,
} from "./limits";
import { clamp } from "./numbers";
import { pathOf, wordsOf } from "./paths";

type Raw = Readonly<Record<string, unknown>>;
const rawOf = (value: unknown): Raw | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : null;
const listOf = (value: unknown): readonly unknown[] | null =>
  Array.isArray(value) ? value : null;
/** What was said and could be read. Null and undefined were not. */
const said = <T extends object>(all: {
  readonly [K in keyof T]: T[K] | null | undefined;
}): T =>
  Object.fromEntries(
    Object.entries(all).filter(([, value]) => value != null),
  ) as T;

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const numberOf = (value: unknown): number | null =>
  isNumber(value) ? value : null;
const timeOf = (value: unknown): number | null =>
  isNumber(value) ? Math.max(0, value) : null;
const countFrom0 = (value: unknown): number | null =>
  isNumber(value) && Number.isInteger(value) && value >= 0 ? value : null;
const shareOf = (value: unknown): number | null =>
  isNumber(value) ? clamp(value) : null;
const oneOf = <T extends string>(all: readonly T[], value: unknown): T | null =>
  all.find((one) => one === value) ?? null;
const numbersOf = (value: unknown, count: number): number[] | null => {
  const list = listOf(value);
  return list?.length === count && list.every(isNumber) ? [...list] : null;
};
const partOf = (value: unknown): Part | null => {
  const [from, to] = numbersOf(value, 2) ?? [];
  return from !== undefined && to !== undefined && from <= to
    ? [from, to]
    : null;
};
const ALT_MAX = 500;
const wordsSaid = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== ""
    ? [...value.trim()].slice(0, ALT_MAX).join("")
    : null;

/** PROTOCOL.md section 12: within 25 of the grid's corner, and no side over 75. */
function frameOf(value: unknown): ArtFrame | null {
  const raw = rawOf(value);
  const all = raw && numbersOf([raw["x"], raw["y"], raw["w"], raw["h"]], 4);
  if (!all) return null;
  const [x, y, w, h] = all as [number, number, number, number];
  return Math.abs(x) <= 25 &&
    Math.abs(y) <= 25 &&
    w > 0 &&
    h > 0 &&
    w <= 75 &&
    h <= 75
    ? { x, y, w, h }
    : null;
}
const COLOR = /^#[0-9a-f]{6}$/i;
function colorsOf(value: unknown): Colors | null {
  const raw = rawOf(value);
  const [day, night] = [listOf(raw?.["day"]), listOf(raw?.["night"])];
  const sound = (list: readonly unknown[]): list is readonly string[] =>
    list.every((one) => typeof one === "string" && COLOR.test(one));
  return day &&
    night &&
    day.length === night.length &&
    day.length <= COLORS_MAX &&
    sound(day) &&
    sound(night)
    ? { day: [...day], night: [...night] }
    : null;
}

// ---- A drawing

const trackOf = (value: unknown): Track | null => {
  if (isNumber(value)) return value;
  const list = listOf(value);
  return list &&
    list.length > 0 &&
    list.length <= VALUES_MAX &&
    list.every(isNumber)
    ? [...list]
    : null;
};
const placeOf = (value: unknown): Place | null => {
  const list = listOf(value);
  return list && list.length >= 2 && list.length <= 5 && list.every(isNumber)
    ? ([...list] as unknown as Place)
    : null;
};
type Ink =
  | { readonly path: number }
  | { readonly glow: number }
  | { readonly marks: readonly Mark[] };
function inkOf(raw: Raw, paths: number, deep: number): Ink | null {
  const path = countFrom0(raw["path"]);
  if (path !== null && path < paths) return { path };
  const glow = numberOf(raw["glow"]);
  if (glow !== null && glow > 0) return { glow };
  const marks = deep < DEEPEST ? marksOf(raw["marks"], paths, deep + 1) : [];
  return marks.length > 0 ? { marks } : null;
}
const marksOf = (value: unknown, paths: number, deep: number): Mark[] =>
  (listOf(value) ?? []).flatMap((one): Mark[] => {
    const raw = rawOf(one);
    const ink = raw && inkOf(raw, paths, deep);
    if (!raw || !ink) return [];
    const at = listOf(raw["at"])?.flatMap((one) => {
      const place = placeOf(one);
      return place ? [place] : [];
    });
    if (at?.length === 0) return [];
    const color = trackOf(raw["color"]);
    const inside = countFrom0(raw["in"]);
    const sound =
      color !== null &&
      (typeof color === "number" ? [color] : color).every(
        (v) => countFrom0(v) !== null,
      );
    return [
      {
        ...ink,
        ...said<Omit<Mark, keyof Ink>>({
          color: sound ? color : null,
          line: trackOf(raw["line"]),
          cut: raw["cut"] === true || null,
          see: trackOf(raw["see"]),
          at,
          in: inside !== null && inside < paths ? inside : null,
          x: trackOf(raw["x"]),
          y: trackOf(raw["y"]),
          turn: trackOf(raw["turn"]),
          size: trackOf(raw["size"]),
          when: partOf(raw["when"]),
          ease: oneOf(EASES, raw["ease"]),
        }),
      } as Mark,
    ];
  });

function drawingOf(value: unknown): Drawing | null {
  const raw = rawOf(value);
  const box = numbersOf(raw?.["box"], 4) as Drawing["box"] | null;
  const marks = listOf(raw?.["marks"]);
  if (!raw || !box || !marks || !(box[2] > 0 && box[3] > 0)) return null;
  const paths = (listOf(raw["paths"]) ?? []).map((one) => {
    const words = typeof one === "string" ? wordsOf(one) : null;
    return words === null ? "" : pathOf(words);
  });
  return { box, paths, marks: marksOf(marks, paths.length, 1) };
}
export function readDrawing(value: unknown): Drawing | null {
  const drawing = drawingOf(value);
  return drawing && layerFits(drawing) ? drawing : null;
}

// ---- The first board, as it is in `art`

/** Only what never moves: a layer that said otherwise would not be from `cutStrip`. */
const stillOf = (drawing: Drawing): Drawing<StillMark> => ({
  ...drawing,
  marks: drawing.marks.map(function still(mark): StillMark {
    const first = (track: Track | undefined): number | undefined =>
      typeof track === "object" ? track[0] : track;
    const { path, glow, marks, cut, at } = mark;
    return said<StillMark>({
      path,
      glow,
      marks: marks?.map(still),
      cut,
      at,
      in: mark.in,
      color: first(mark.color),
      line: first(mark.line),
      see: first(mark.see),
    } as StillMark);
  }),
});

/** The layers of `art`, a maker's pictures and drawings alike. One that nothing known draws is passed over. */
export const readLayers = (
  value: unknown,
): readonly (ArtLayer | DrawnLayer)[] =>
  (listOf(value) ?? []).flatMap((one): (ArtLayer | DrawnLayer)[] => {
    const raw = rawOf(one);
    const frame = frameOf(raw?.["frame"]);
    if (!raw || !frame) return [];
    const rest = {
      alt: wordsSaid(raw["alt"]),
      frame,
      ...said({
        on: oneOf(ONS, raw["on"]),
        strength: shareOf(raw["strength"]),
      }),
    };
    const picture = raw["picture"];
    if (typeof picture === "string" && PICTURE_HASH.test(picture))
      return [{ picture, ...rest }];
    const drawing = readDrawing(raw["drawing"]);
    const colors = colorsOf(raw["colors"]);
    return drawing && colors
      ? [{ drawing: stillOf(drawing), colors, ...rest }]
      : [];
  });

// ---- A strip

function thingsOf(value: unknown): Thing[] {
  const things = new Map<string, Thing>();
  for (const one of listOf(value) ?? []) {
    const raw = rawOf(one);
    const id = raw?.["id"];
    if (!raw || typeof id !== "string" || id === "" || things.has(id)) continue;
    const rest = {
      id,
      ...said({
        on: oneOf(ONS, raw["on"]),
        over: oneOf(OVERS, raw["over"]),
        ms: timeOf(raw["ms"]),
      }),
    };
    const picture = raw["picture"];
    const drawing = drawingOf(raw["drawing"]);
    if (typeof picture === "string" && PICTURE_HASH.test(picture))
      things.set(id, { ...rest, picture });
    else if (drawing) things.set(id, { ...rest, drawing });
  }
  return [...things.values()];
}
const changeOf = (raw: Raw): ThingChange =>
  said<ThingChange>({
    shown: shareOf(raw["shown"]),
    way: oneOf(WAYS, raw["way"]),
    state: shareOf(raw["state"]),
    strength: shareOf(raw["strength"]),
    colors: colorsOf(raw["colors"]),
    frame: frameOf(raw["frame"]),
    alt: wordsSaid(raw["alt"]),
    when: partOf(raw["when"]),
    moves: partOf(raw["moves"]),
  });
function squaresOf(value: unknown): SquaresChange | null {
  const raw = rawOf(value);
  const list = listOf(raw?.["cells"]);
  if (!raw || !list) return null;
  const cells = new Set(list.flatMap((one) => countFrom0(one) ?? []));
  return {
    cells: [...cells],
    ...said({ way: oneOf(WAYS, raw["way"]), when: partOf(raw["when"]) }),
  };
}
function boardOf(value: unknown, k: number, things: readonly Thing[]): Board {
  const raw = rawOf(value) ?? {};
  const changes = rawOf(raw["things"]) ?? {};
  const of = things.flatMap(({ id }) => {
    const change = Object.hasOwn(changes, id) ? rawOf(changes[id]) : null;
    return change ? [[id, changeOf(change)] as const] : [];
  });
  const dark = rawOf(raw["dark"]);
  const to = shareOf(dark?.["to"]);
  const lit = squaresOf(raw["lit"]);
  const line = wordsSaid(rawOf(raw["lit"])?.["line"]);
  return {
    ...said<Board>({
      ms: k > 0 ? timeOf(raw["ms"]) : null,
      hold: k > 0 ? timeOf(raw["hold"]) : null,
      things: of.length > 0 ? Object.fromEntries(of) : null,
      dark:
        to === null ? null : { to, ...said({ when: partOf(dark?.["when"]) }) },
      gone: squaresOf(raw["gone"]),
      lit: lit && { ...lit, ...said({ line }) },
    }),
  };
}

/** A strip to play, or null where there is none: the puzzle then finishes as it does without one. */
export function readStrip(value: unknown): Strip | null {
  const raw = rawOf(value);
  const boards = listOf(raw?.["boards"]);
  if (!raw || !boards || boards.length < 2 || boards.length > LIMITS.boards)
    return null;
  const things = thingsOf(raw["things"]);
  const strip = {
    things,
    boards: boards.map((one, k) => boardOf(one, k, things)),
  };
  return overLimits(strip).length > 0 ? null : strip;
}
