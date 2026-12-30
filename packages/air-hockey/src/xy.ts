/** A point of the rink, or a way across it. */
export interface XY {
  readonly x: number;
  readonly y: number;
}

export const xy = (x: number, y: number): XY => ({ x, y });
export const plus = (a: XY, b: XY, by = 1): XY =>
  xy(a.x + b.x * by, a.y + b.y * by);
export const minus = (a: XY, b: XY): XY => xy(a.x - b.x, a.y - b.y);
export const times = (a: XY, by: number): XY => xy(a.x * by, a.y * by);
export const dot = (a: XY, b: XY): number => a.x * b.x + a.y * b.y;
/** Not Math.hypot, which rounds in its own way: every platform gets the same from this. */
export const long = (a: XY): number => Math.sqrt(dot(a, a));
export const within = (v: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, v));
