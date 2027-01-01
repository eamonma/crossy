// A hand's shape: the parts to fill in one colour, by the nonzero rule (../HAND.md, "The shape").
import { curve, distance } from "./curve";
import type { Hand, HandPoint } from "./hand";

export interface HandPlace {
  readonly x: number;
  readonly y: number;
}

/** Each goes round as a clock's hands do on a screen, a circle too, so they may lie over each other. */
export type HandPart =
  | { readonly ribbon: readonly HandPlace[] }
  | { readonly round: HandPlace; readonly radius: number };

/** The line is cut, with a circle there, where the cosine of a turn is under this. */
const CUT = 0.8;

/** In squares. `until` is seconds into the writing, and `least` the thinnest a line may be. */
export const handOutline = (
  hand: Hand,
  until = Infinity,
  least = 0,
): HandPart[] =>
  hand.lines.flatMap((line) => ribbons(shown(curve(line), until), least));

/** What is written by then, the last of it on its way to the next place. */
function shown(places: readonly HandPoint[], until: number): HandPoint[] {
  const next = places.findIndex((place) => place.time > until);
  if (next < 0) return [...places];
  const written = places.slice(0, next);
  const [a, b] = [written.at(-1), places[next]!];
  if (a === undefined) return [];
  const part = (until - a.time) / (b.time - a.time);
  const x = a.x + (b.x - a.x) * part;
  const y = a.y + (b.y - a.y) * part;
  const width = a.width + (b.width - a.width) * part;
  return [...written, { x, y, width, time: until }];
}

interface Spot extends HandPlace {
  readonly radius: number;
}

function ribbons(places: readonly HandPoint[], least: number): HandPart[] {
  const spots: Spot[] = [];
  for (const { x, y, width } of places) {
    const radius = Math.max(width, least) / 2;
    const last = spots.at(-1);
    if (last === undefined || last.x !== x || last.y !== y)
      spots.push({ x, y, radius });
    else if (radius > last.radius) spots[spots.length - 1] = { x, y, radius };
  }
  const round = ({ x, y, radius }: Spot) => ({ round: { x, y }, radius });
  const parts: HandPart[] = spots.slice(0, 1).map(round);
  const ways = spots.slice(1).map((to, at) => {
    const from = spots[at]!;
    const long = distance(from, to);
    return { x: (to.x - from.x) / long, y: (to.y - from.y) / long, long };
  });
  let start = 0;
  for (let at = 1; at < spots.length; at++) {
    const { radius } = spots[at]!;
    if (at < ways.length && !isCut(ways[at - 1]!, ways[at]!, radius)) continue;
    const left: HandPlace[] = [];
    const right: HandPlace[] = [];
    for (let k = start; k <= at; k++) {
      const spot = spots[k]!;
      const before = ways[Math.max(start, k - 1)]!;
      const after = ways[Math.min(at - 1, k)]!;
      const way = { x: before.x + after.x, y: before.y + after.y };
      const long = Math.sqrt(way.x * way.x + way.y * way.y);
      const x = (way.y / long) * spot.radius;
      const y = (-way.x / long) * spot.radius;
      left.push({ x: spot.x + x, y: spot.y + y });
      right.push({ x: spot.x - x, y: spot.y - y });
    }
    parts.push({ ribbon: [...left, ...right.reverse()] }, round(spots[at]!));
    start = at;
  }
  return parts;
}

interface Way extends HandPlace {
  readonly long: number;
}

/** A sharp turn, or a bend tighter than the line's own radius, whose inner side would fold over and leave holes. */
function isCut(before: Way, after: Way, radius: number): boolean {
  const cosine = before.x * after.x + before.y * after.y;
  const short = Math.min(before.long, after.long);
  return cosine < CUT || 2 * radius * radius * (1 - cosine) > short * short;
}
