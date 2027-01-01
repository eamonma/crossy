// The colors of the board a person has in front of them, read where it is drawn: of their own palette, by day or
// by night, or a TV's.
import type { Rgb } from "./veil";

/** What a board is painted in, under and over whatever lies on it. */
export interface Ground {
  readonly square: Rgb;
  readonly block: Rgb;
  readonly letter: Rgb;
}

/** Reads any color that CSS can say. Null where the page cannot draw at all. */
export function groundOf(at: Element): Ground | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const paint = canvas.getContext("2d", { willReadFrequently: true });
  if (!paint) return null;
  const style = getComputedStyle(at);
  const read = (name: string): Rgb => {
    paint.fillStyle = style.getPropertyValue(name).trim();
    paint.fillRect(0, 0, 1, 1);
    return [...paint.getImageData(0, 0, 1, 1).data] as unknown as Rgb;
  };
  return {
    square: read("--cell-default"),
    block: read("--cell-block"),
    letter: read("--letter"),
  };
}
