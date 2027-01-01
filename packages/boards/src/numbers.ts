// The arithmetic that every player does alike: how a movement goes, and what is between two colors.
import type { Colors, Ease } from "@crossy/protocol/boards";

export const clamp = (value: number, low = 0, high = 1): number =>
  Math.min(high, Math.max(low, value));
export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

export const gentle = (u: number): number =>
  u < 0.5 ? 4 * u ** 3 : 1 - 4 * (1 - u) ** 3;
export const settle = (u: number): number => 1 - (1 - u) ** 3;
export const EASE: Readonly<Record<Ease, (u: number) => number>> = {
  even: (u) => u,
  gentle,
  settle,
  past: (u) => 1 - 2.4 * (1 - u) ** 3 + 1.4 * (1 - u) ** 2,
};

/** How far along a part of the whole is. A part with no length has happened from its moment on. */
export const along = (
  at: number,
  [from, to]: readonly [number, number],
): number =>
  to <= from ? (at >= from ? 1 : 0) : clamp((at - from) / (to - from));

const channels = (hex: string): readonly number[] =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
export function mixed(a: string, b: string, t: number): string {
  if (t <= 0 || a === b) return a;
  if (t >= 1) return b;
  const to = channels(b);
  return `#${channels(a)
    .map((v, i) =>
      Math.round(lerp(v, to[i]!, t))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
/** A color that one of the two does not have is the other's. */
export function colorsMixed(
  a: Colors | null,
  b: Colors | null,
  t: number,
): Colors | null {
  if (a === null || b === null || t <= 0 || t >= 1)
    return t >= 1 ? (b ?? a) : (a ?? b);
  const all = (x: readonly string[], y: readonly string[]): string[] =>
    Array.from({ length: Math.max(x.length, y.length) }, (_, i) =>
      mixed(x[i] ?? y[i]!, y[i] ?? x[i]!, t),
    );
  return { day: all(a.day, b.day), night: all(a.night, b.night) };
}
