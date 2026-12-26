// The ink of an initial drawn on its person's colour (ui/identityRoster.ts): a face in the room's bar,
// a puck on a square, a chair at a crew's table. The colours are bright enough by night that white
// fades into them, so by night every initial is dark. By day it is white, but for a colour too light
// for white to reach the floor. initialInk.test.ts holds both on every palette.
import { contrastRatio } from "./checkVote/voteView";
import { WHITE } from "./mosaicReveal";

/** WCAG 1.4.11's floor for a mark, and 1.4.3's for bold letters at the size of a face. */
export const INITIAL_FLOOR = 3;

/** The two inks, as the board's own tokens. `light` is white by day, the only time it is used. */
export const INITIAL_INK = {
  light: "var(--presence-avatar-fg)",
  dark: "var(--cell-block)",
} as const;

/** The ink for an initial on `color`, a person's colour as painted on this ground. */
export function initialInk(color: string, isDark: boolean): string {
  if (isDark) return INITIAL_INK.dark;
  // A colour that is no hex is the grey of somebody not known yet, which white reads on.
  if (!color.startsWith("#")) return INITIAL_INK.light;
  return contrastRatio(WHITE, color) >= INITIAL_FLOOR
    ? INITIAL_INK.light
    : INITIAL_INK.dark;
}
