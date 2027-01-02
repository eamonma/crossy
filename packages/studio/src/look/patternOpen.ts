// A pattern on the open squares is under the letters. A letter can have its 4.5 to 1 on every mark and still be hard to
// read: marks about as wide as its own strokes, and as dark, look like more strokes. So there every color is pale enough
// by day, and near enough to the square by night, that the letters are the only strong thing on the square. What the
// maker chose is kept as it was chosen, and the colors are held back where the board is drawn.
import { apart } from "@crossy/boards";
import type { Rgb } from "@crossy/boards";
import type { Colors } from "@crossy/protocol/boards";
import { mixed } from "./kit";

/** An open square. */
export const OPEN_SQUARE = { day: "#fdfdfc", night: "#303640" } as const;
/** As far from the square as a color may look, as `apart` measures. By eye: at 0.16 a word with marks across it is slow
 * to read, and at half of these a picture is lost. By night a strong color is louder. */
const MOST = { day: 0.11, night: 0.08 } as const;
type Light = keyof typeof MOST;

const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  ) as unknown as Rgb;
function heldBack(color: string, light: Light): string {
  const square = OPEN_SQUARE[light];
  const isCalm = (one: string): boolean =>
    apart(rgb(one), rgb(square)) <= MOST[light];
  if (isCalm(color)) return color;
  let [low, high] = [0, 1];
  for (let step = 0; step < 8; step += 1) {
    const middle = (low + high) / 2;
    if (isCalm(mixed(color, square, middle))) high = middle;
    else low = middle;
  }
  return mixed(color, square, high);
}
export const underLetters = ({ day, night }: Colors): Colors => ({
  day: day.map((color) => heldBack(color, "day")),
  night: night.map((color) => heldBack(color, "night")),
});
