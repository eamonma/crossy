// The flare showing, as the board paints it (design/solve/FLARE.md F8, F14, F19): the called word
// washed in the newest caller's roster colour, each caller's square solid in their own, with their
// initial in whichever ink reads on it. Someone the roster does not hold is painted neutral. The
// room's TV paints people in its own lifted colours, so it passes its own `paint`.
import { initialOf } from "@crossy/protocol";
import type { BoardFlare } from "../ui/CrosswordGrid";
import { identityColor } from "../ui/identityRoster";
import { FLARE_INK, flareInk, solidFill, washFill } from "../ui/flareMarks";
import { callerNames } from "./lines";
import type { FlareCaller, FlareShown } from "./model";

/** A neutral for a caller the roster does not hold (F15). */
const NEUTRAL = "var(--color-sand-9)";

export function boardFlare(
  shown: FlareShown,
  phase: "on" | "fading",
  isDark: boolean,
  /** A caller's colour on this screen, or null for none; the roster slot by default. */
  paint: (caller: FlareCaller) => string | null = (c) =>
    c.color === null ? null : identityColor(c.color, isDark),
): BoardFlare {
  const names = callerNames(shown);
  const newest = shown.callers[shown.callers.length - 1]!;
  return {
    word: shown.clue.cells,
    wash: washFill(paint(newest) ?? NEUTRAL, isDark),
    squares: new Map(
      shown.callers.map((c, i) => {
        const s = paint(c);
        return [
          c.cell,
          {
            userId: c.userId,
            fill: s === null ? NEUTRAL : solidFill(s, isDark),
            ink: FLARE_INK[s === null ? "light" : flareInk(s, isDark)],
            initial: initialOf(names[i] ?? ""),
          },
        ];
      }),
    ),
    leaving: phase === "fading",
  };
}
