// What a drawing may do under somebody's hands. While people solve, a colored square is somebody: the square you are
// on, your word, a friend, a square a check marked wrong. A drawing that colored whole squares as strongly would say
// those things where nobody is. So on the open squares it is a tint until the puzzle is solved: each square holds
// back until what shows is no farther from the plain square than QUIET, for every color alike. The black squares say
// nothing and are the maker's, as strong as they like, and after the last letter so is the whole board.
import type { Ground } from "../ground";
import { needOf, over } from "../veil";
import type { Rgb } from "../veil";
import type { Need } from "./hold";

/** In OKLab, where two pairs of colors as far apart look as different. */
export const QUIET = 0.04;

type Lab = readonly [l: number, a: number, b: number];
function labOf(color: Rgb): Lab {
  const [r, g, b] = color.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as unknown as Lab;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export function apart(one: Rgb, other: Rgb): number {
  const [a, b] = [labOf(one), labOf(other)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** What a square holds back of a color while people solve: as much as its letter needs, and until it is a tint. */
export const whileSolving =
  ({ square, letter }: Ground): Need =>
  (under) => {
    const needs = needOf(under, square, letter);
    const isTint = (veil: number): boolean =>
      apart(over(square, veil, under), square) <= QUIET;
    if (isTint(needs)) return needs;
    let [low, high] = [needs, 1];
    for (let step = 0; step < 7; step += 1) {
      const middle = (low + high) / 2;
      if (isTint(middle)) high = middle;
      else low = middle;
    }
    return high;
  };
