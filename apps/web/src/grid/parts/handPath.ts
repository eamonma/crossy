// A handwritten letter as one SVG path, in the grid's units from its square's corner: the shape every platform fills
// (packages/hand/HAND.md, "The shape"). It is drawn as it was written. Nothing here straightens, moves or scales it.
import { handOutline, readHandText } from "@crossy/hand";
import type { HandPlace } from "@crossy/hand";
import { UNIT } from "../units";

/** The thinnest a line is drawn, in squares: about a stem of the printed letter. A pen's lines are wider than this, so
 * it is for the ones that would fade on a phone. */
export const LEAST = 0.05;

/** In hundredths of a unit, which is finer than any screen. */
const fine = (squares: number): number => Math.round(squares * UNIT * 100);
const say = (hundredths: number): string => String(hundredths / 100);

/** Null for text that is not a hand: the letter is shown in print. */
export function handPath(text: string): string | null {
  const read = readHandText(text);
  if (!("hand" in read)) return null;
  return handOutline(read.hand, Infinity, LEAST)
    .map((part) =>
      "ribbon" in part
        ? ribbon(part.ribbon)
        : circle(part.round, fine(part.radius)),
    )
    .join("");
}

/** Each step is from where the last one was drawn, so rounding does not add up. */
function ribbon(places: readonly HandPlace[]): string {
  let [x, y] = [0, 0];
  return `${places
    .map((place, i) => {
      const [toX, toY] = [fine(place.x), fine(place.y)];
      const step = `${say(toX - x)} ${say(toY - y)}`;
      [x, y] = [toX, toY];
      return i === 0 ? `M${step}l` : step;
    })
    .join(" ")}Z`;
}

/** Round as a clock's hands go, as the ribbons are. */
function circle({ x, y }: HandPlace, radius: number): string {
  const r = say(radius);
  const half = `a${r} ${r} 0 1 1 `;
  return `M${say(fine(x) - radius)} ${say(fine(y))}${half}${say(2 * radius)} 0${half}${say(-2 * radius)} 0Z`;
}
