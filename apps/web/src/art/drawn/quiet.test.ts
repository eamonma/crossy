// What a drawing may do under somebody's hands: on the open squares it is a tint, in every palette.
import { describe, expect, it } from "vitest";
import { BOARDS } from "../palettes.test-util";
import { contrast, over } from "../veil";
import type { Rgb } from "../veil";
import { apart } from "@crossy/boards";
import { QUIET, whileSolving } from "./quiet";

/** Every color there is, a few steps apart. */
const COLORS = Array.from({ length: 216 }, (_, n): Rgb => [
  (n % 6) * 51,
  (Math.floor(n / 6) % 6) * 51,
  Math.floor(n / 36) * 51,
]);
/** What a square's own color says while people solve. */
const SAYS = ["--cell-current", "--cell-wrong", "--cell-teammate"] as const;

describe("a drawing on the open squares while people solve", () => {
  it.each(BOARDS.map((board) => [board.name, board] as const))(
    "%s: is a tint, whatever its color, and the letter on it has 4.5 to 1",
    (_, { square, letter, block }) => {
      const need = whileSolving({ square, letter, block });
      for (const color of COLORS) {
        const seen = over(square, need(color), color);
        expect(apart(seen, square)).toBeLessThanOrEqual(QUIET);
        expect(contrast(letter, seen)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
  it("a color that is as quiet by itself is drawn as it is", () => {
    for (const { square, letter, block } of BOARDS)
      expect(whileSolving({ square, letter, block })(square)).toBe(0);
  });
  it.each(BOARDS.map((board) => [board.name, board] as const))(
    "%s: your square and a wrong one are plainer to see than any of it",
    (_, { square, mode, read }) => {
      for (const name of SAYS) {
        // By night a friend's square is the plain one under a coat of the friend's color.
        if (name === "--cell-teammate" && mode === "dark") continue;
        expect(apart(read(name), square), name).toBeGreaterThan(1.5 * QUIET);
      }
    },
  );
});
