// Where everyone stands when the board steps back (the owner's ruling of 2026-12-25, from the prototype's
// `table/`): the board gets smaller about its middle and the people in the room stand at its edges, the
// reader in the middle of the near one. Free colours come out in the gaps between them. Pure: sizes in,
// numbers out, in CSS pixels.
//
// A place is a number from 0 to 4, a walk round the board: 0 to 1 is the near edge from right to left and
// the corner after it, then the left edge, the far one and the right one. So somebody can go round a corner
// on their way to another place, and "the short way round" is arithmetic.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The board stepped back. */
export interface Back {
  /** The middle of the small board. */
  readonly cx: number;
  readonly cy: number;
  /** The small board's own size, and that size over the board's. */
  readonly w: number;
  readonly h: number;
  readonly ratio: number;
  /** How big a person's place is. */
  readonly place: number;
  /** Names on one line, where there is little room. */
  readonly tight: boolean;
}

/** The most people who stand round a board. A room with more keeps its list. */
export const MOST = 24;
/** A board smaller than this is no picture of the puzzle, and a place smaller than this is no target. */
const LEAST_BOARD = 116;
const LEAST_PLACE = 30;
/** How far a place reaches past the board's edge, in places: its own half and how far out its middle is, and
 * at the sides half of a name, which is wider than the place. */
const REACH = 1.18;
const REACH_NAMED = 1.65;

const clamp = (v: number, a: number, b: number): number =>
  Math.min(b, Math.max(a, v));
const mod = (a: number, b: number): number => ((a % b) + b) % b;

/** How many stand at each edge: near, left, far, right. */
const EDGES: readonly (readonly [number, number, number, number])[] = [
  [1, 0, 0, 0],
  [1, 0, 1, 0],
  [1, 1, 0, 1],
  [1, 1, 1, 1],
  [1, 1, 2, 1],
  [1, 2, 1, 2],
  [1, 2, 2, 2],
  [2, 2, 2, 2],
  [2, 2, 3, 2],
  [2, 3, 2, 3],
  [2, 3, 3, 3],
  [3, 3, 3, 3],
];
export function edgesFor(people: number): readonly number[] {
  if (people < 1) return [0, 0, 0, 0];
  const edges = EDGES[people - 1];
  if (edges !== undefined) return edges;
  // The far edge is crowded first and the reader's own last.
  const last = [3, 1, 0, 2];
  return last.map(
    (turn) => Math.floor(people / 4) + (turn < people % 4 ? 1 : 0),
  );
}

/** The share of each quarter of the walk that is the edge. The rest is the corner after it. */
const EDGE = 0.84;

/**
 * How the board and the places stand in the room there is, or null where there is too little of it.
 * `board` is the board as it is solved on and `room` what the picture may cover.
 */
export function stepBack(board: Box, room: Box, people: number): Back | null {
  if (people > MOST || board.w <= 0 || board.h <= 0) return null;
  const tight = room.h < 420 || room.w < 600;
  const name = tight ? 18 : 36;
  const tall = board.h / board.w;
  // A place is about a fifth of the board, and never less than a finger's width asks for on a phone.
  const wide = room.w / (1 + 2 * REACH_NAMED * 0.19);
  let place = clamp(wide * 0.19, Math.min(50, room.w * 0.127), 74);
  if (room.h < 420) place = Math.min(place, 44);
  const across = room.w - 2 * REACH_NAMED * place;
  const down = (room.h - 2 * (REACH * place + name)) / tall;
  const w = Math.min(across, down, board.w * 0.72);
  // Not so big that the ones at one edge touch.
  const most = Math.max(...edgesFor(people));
  place = Math.min(place, (EDGE * Math.min(w, w * tall)) / most, w * 0.24);
  if (w < LEAST_BOARD || w * tall < LEAST_BOARD || place < LEAST_PLACE)
    return null;
  return {
    cx: room.x + room.w / 2,
    cy: room.y + room.h / 2,
    w,
    h: w * tall,
    ratio: w / board.w,
    place,
    tight,
  };
}

export interface Spot {
  /** From the middle of the board: right and down are positive. */
  readonly x: number;
  readonly y: number;
  /** How far somebody here is turned, in degrees, so that they face the board. */
  readonly turn: number;
}

/** Where on the page a place is, `out` past the edge of a board of this size. */
export function spotAt(walk: number, w: number, h: number, out: number): Spot {
  const at = mod(walk, 4);
  const edge = Math.floor(at);
  const along = at - edge;
  const long = edge % 2 === 0 ? w : h;
  const half = (edge % 2 === 0 ? h : w) / 2;
  let x: number;
  let y: number;
  let corner = 0;
  if (along <= EDGE) {
    x = (0.5 - along / EDGE) * long;
    y = half + out;
  } else {
    corner = (((along - EDGE) / (1 - EDGE)) * Math.PI) / 2;
    x = -long / 2 - Math.sin(corner) * out;
    y = half + Math.cos(corner) * out;
  }
  const turned = (edge * Math.PI) / 2;
  const c = Math.cos(turned);
  const s = Math.sin(turned);
  return {
    x: x * c - y * s,
    y: x * s + y * c,
    turn: 180 + edge * 90 + (corner * 180) / Math.PI,
  };
}

/** The edge a place is at, 0 to 3. */
export const edgeOf = (walk: number): number => Math.floor(mod(walk, 4));

/** Each person's place, in the order given, the reader first. */
export function placesFor(ids: readonly string[]): ReadonlyMap<string, number> {
  const at = new Map<string, number>();
  let next = 0;
  edgesFor(ids.length).forEach((here, edge) => {
    for (let i = 0; i < here; i++)
      at.set(ids[next++]!, edge + ((i + 0.5) / here) * EDGE);
  });
  return at;
}

/** The place `to`, counted so that going there from `from` is the short way round. */
export const nearest = (to: number, from: number): number =>
  from + mod(to - from + 2, 4) - 2;

/** The same people with one of them first and the rest following round. */
export function startingAt<T>(
  people: readonly T[],
  first: (one: T) => boolean,
): T[] {
  const i = people.findIndex(first);
  return i < 1 ? [...people] : [...people.slice(i), ...people.slice(0, i)];
}

/** Round the colour wheel, so that the free colours stand in an order the eye knows. */
export const WHEEL: readonly number[] = [10, 1, 4, 6, 2, 9, 5, 0, 8, 3, 7, 11];

/**
 * Where this many free colours come out between people who stand at `taken`: in the widest gap first, and
 * evenly within each. In order round the board.
 */
export function gapsFor(count: number, taken: readonly number[]): number[] {
  if (count === 0) return [];
  if (taken.length === 0)
    return Array.from({ length: count }, (_, i) => (4 * (i + 0.5)) / count);
  const at = taken.map((walk) => mod(walk, 4)).sort((a, b) => a - b);
  const gaps = at.map((start, i) => {
    const next = at[i + 1] ?? at[0]! + 4;
    const long = mod(next - start, 4) || 4;
    // Two at one side have a name under each, so little room between them.
    const side = edgeOf(start);
    const same = side % 2 === 1 && Math.floor(next) === side;
    return { start, long, holds: 0, worth: long * (same ? 0.45 : 1) };
  });
  for (let i = 0; i < count; i++)
    gaps.reduce((best, gap) =>
      gap.worth / (gap.holds + 1) > best.worth / (best.holds + 1) + 1e-6
        ? gap
        : best,
    ).holds++;
  return gaps.flatMap(({ start, long, holds }) =>
    Array.from({ length: holds }, (_, i) =>
      mod(start + (long * (i + 1)) / (holds + 1), 4),
    ),
  );
}

/**
 * The free colours in the order they stand in, from the order they stood in before. A colour that was taken
 * gives its place to the one that was given up for it, so that the two change over and nothing else moves.
 */
export function standing(
  before: readonly number[],
  free: readonly number[],
): readonly number[] {
  const all = WHEEL.filter((slot) => free.includes(slot));
  const fresh = all.filter((slot) => !before.includes(slot));
  const gone = before.filter((slot) => !free.includes(slot));
  if (before.length === 0 || fresh.length !== gone.length) return all;
  return before.map((slot) =>
    free.includes(slot) ? slot : fresh[gone.indexOf(slot)]!,
  );
}
