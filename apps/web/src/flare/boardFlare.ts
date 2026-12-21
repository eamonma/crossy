// The flare showing, as the board paints it (design/solve/FLARE.md F8, F14): the called word washed
// in the newest caller's roster colour, each caller's square solid in their own, with their
// initial in whichever ink reads on it. Someone the roster does not hold is painted neutral.
import type { BoardFlare } from "../ui/CrosswordGrid";
import { identityColor } from "../ui/identityRoster";
import { FLARE_INK, flareInk, solidFill, washFill } from "../ui/flareMarks";
import { callerNames } from "./lines";
import type { FlareShown } from "./model";

/** A neutral for a caller the roster does not hold (F15). */
const NEUTRAL = "var(--color-sand-9)";

export function boardFlare(
  shown: FlareShown,
  phase: "on" | "fading",
  isDark: boolean,
): BoardFlare {
  const names = callerNames(shown);
  const newest = shown.callers[shown.callers.length - 1]!;
  const slot = (color: string | null) =>
    color === null ? null : identityColor(color, isDark);
  const newestSlot = slot(newest.color);
  return {
    word: shown.clue.cells,
    wash: washFill(newestSlot ?? NEUTRAL, isDark),
    squares: new Map(
      shown.callers.map((c, i) => {
        const s = slot(c.color);
        return [
          c.cell,
          {
            userId: c.userId,
            fill: s === null ? NEUTRAL : solidFill(s, isDark),
            ink: FLARE_INK[s === null ? "light" : flareInk(s, isDark)],
            initial: (names[i] ?? "").slice(0, 1).toUpperCase(),
          },
        ];
      }),
    ),
    leaving: phase === "fading",
  };
}
