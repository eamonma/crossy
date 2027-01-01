// The smooth curve through a line's points (../HAND.md, "The curve"). Only + - * / and the square root, so that every
// platform gets the same bits.
import type { HandPoint } from "./hand";

/** A line turns sharply where the cosine of the turn is under this: 60 degrees. */
const SHARP = 0.5;
/** The curve is drawn in steps of about this, in squares. */
const STEP = 0.01;
const MOST_STEPS = 32;

/** A line's places, as closely as it is drawn. */
export function curve(line: readonly HandPoint[]): HandPoint[] {
  const places = line.slice(0, 1);
  for (let at = 0; at + 1 < line.length; at++) places.push(...gap(line, at));
  return places;
}

/** The places after the point `at`, up to the next one and with it. */
export function gap(line: readonly HandPoint[], at: number): HandPoint[] {
  const [b, c] = [line[at]!, line[at + 1]!];
  const [fromEnd, toEnd] = [isEnd(line, at), isEnd(line, at + 1)];
  if (fromEnd && toEnd) return [c];
  const a = fromEnd ? { x: 2 * b.x - c.x, y: 2 * b.y - c.y } : line[at - 1]!;
  const d = toEnd ? { x: 2 * c.x - b.x, y: 2 * c.y - b.y } : line[at + 2]!;
  const steps = Math.floor(distance(b, c) / STEP);
  const count = Math.max(1, Math.min(MOST_STEPS, steps));
  const places: HandPoint[] = [];
  for (let step = 1; step < count; step++) {
    const part = step / count;
    places.push({
      ...between(a, b, c, d, part),
      width: b.width + (c.width - b.width) * part,
      time: b.time + (c.time - b.time) * part,
    });
  }
  places.push(c);
  return places;
}

interface Place {
  readonly x: number;
  readonly y: number;
}

/** Not a library's hypot: two of those may differ in the last bit. */
export function distance(a: Place, b: Place): number {
  const [x, y] = [b.x - a.x, b.y - a.y];
  return Math.sqrt(x * x + y * y);
}

function isEnd(line: readonly HandPoint[], at: number): boolean {
  if (at === 0 || at === line.length - 1) return true;
  const [a, b, c] = [line[at - 1]!, line[at]!, line[at + 1]!];
  const long = distance(a, b) * distance(b, c);
  const along = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
  return long > 0 && along / long < SHARP;
}

/** Centripetal Catmull-Rom from `b` to `c`. */
function between(a: Place, b: Place, c: Place, d: Place, part: number): Place {
  const knot = (p: Place, q: Place) =>
    Math.max(0.0001, Math.sqrt(distance(p, q)));
  const t1 = knot(a, b);
  const t2 = t1 + knot(b, c);
  const t3 = t2 + knot(c, d);
  const t = t1 + (t2 - t1) * part;
  const mix = (p: Place, q: Place, from: number, to: number): Place => {
    const share = (t - from) / (to - from);
    return { x: p.x + (q.x - p.x) * share, y: p.y + (q.y - p.y) * share };
  };
  const [p, q, r] = [mix(a, b, 0, t1), mix(b, c, t1, t2), mix(c, d, t2, t3)];
  return mix(mix(p, q, 0, t2), mix(q, r, t1, t3), t1, t2);
}
