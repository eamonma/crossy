// Crosstopher on the TV, Bookends (brand.md). The shipped render greets the room in the lobby and
// sees it out at the finish. Between them he is the flat mark, asleep where people dwell: he blinks
// when someone joins (the header's join beat, crosstopher/joinBlink.ts decides who counts), dozes
// through a stall as the lights go down, and wakes on the letter that ends it. One Crosstopher per
// screen, so the mark is never on screen with the render. Nothing moves under Reduce Motion: the
// blink and the wake do not play, and the doze is one still level. Pure.
import { STALL_MS } from "./phase";
import type { TvPhase } from "./phase";

/** Which of him the screen carries: the 3D render at the bookends, the flat mark between. */
export function crosstopherFor(phase: TvPhase): "render" | "mark" {
  return phase === "lobby" || phase === "finish" ? "render" : "mark";
}

/** A join blinks the mark; the render is a still and cannot. */
export function blinksOnJoin(phase: TvPhase): boolean {
  return crosstopherFor(phase) === "mark";
}

/** How low the lights sit through a stall, held still under Reduce Motion. */
export const DOZE_STILL = 0.6;
/** The doze deepens over this long after the stall begins, to its floor. */
const DOZE_RAMP_MS = 100_000;
const DOZE_FLOOR = 0.5;

/**
 * The light on the board, the mark and the strip, 1 for full: full until the room stalls, then
 * down slowly to half over the next hundred seconds (the moonlit board as the room's lamp). A
 * letter brings it straight back.
 */
export function stallDim(quietMs: number, reduced: boolean): number {
  if (quietMs < STALL_MS) return 1;
  if (reduced) return DOZE_STILL;
  const t = Math.min(1, (quietMs - STALL_MS) / DOZE_RAMP_MS);
  return 1 - (1 - DOZE_FLOOR) * t;
}

/** The letter that ends a stall wakes him: the phase went from stall back to solving. A letter
 * that finishes the board is the finish's, and the render takes it. */
export function wakes(before: TvPhase, after: TvPhase): boolean {
  return before === "stall" && after === "solving";
}
