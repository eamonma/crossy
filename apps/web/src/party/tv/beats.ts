// Crosstopher on the TV (brand.md). Front row, his render made for the TV, greets the room in the
// lobby and sees it out at the finish: him on the screen's own night floor, his eyes on the board,
// the board his only light (cool in the lobby, gold at the finish; docs/design/crosstopher/tv/).
// Between them he is the flat mark, asleep where people dwell: he blinks when someone joins (the
// header's join beat, crosstopher/joinBlink.ts decides who counts), dozes through a stall as the
// lights go down, and wakes on the letter that ends it. One Crosstopher per screen, so the mark is
// never on screen with Front row. Nothing moves under Reduce Motion: the blink and the wake do not
// play, the doze is one still level, and the finish is the gold still from its first frame. Pure.
import { BLOOM_UP_MS } from "./phase";
import type { TvPhase } from "./phase";

/** Which of him the screen carries: Front row at the bookends, the flat mark between. */
export function crosstopherFor(phase: TvPhase): "front-row" | "mark" {
  return phase === "lobby" || phase === "finish" ? "front-row" : "mark";
}

/**
 * The board's light on Front row: cool while the room gathers, gold once the finish bloom has
 * risen over the board (`sinceFinishMs` past its rise), so the gold still cross-fades in as the
 * bloom lands. Under Reduce Motion the finish is gold from its first frame, with no cross-fade.
 */
export function frontRowLight(
  phase: TvPhase,
  sinceFinishMs: number,
  reduced: boolean,
): "cool" | "gold" {
  if (phase !== "finish") return "cool";
  return reduced || sinceFinishMs >= BLOOM_UP_MS ? "gold" : "cool";
}

/** A join blinks the mark; Front row is a still and cannot. */
export function blinksOnJoin(phase: TvPhase): boolean {
  return crosstopherFor(phase) === "mark";
}

/** How low the lights sit through a stall, held still under Reduce Motion. */
export const DOZE_STILL = 0.6;
/** The doze deepens over this long after the stall begins, to its floor. */
const DOZE_RAMP_MS = 100_000;
const DOZE_FLOOR = 0.5;

/**
 * The light on the board, the mark and the strip, 1 for full: full until the room has been quiet
 * for the grid's stall threshold (`stallMs`, phase.ts), then down slowly to half over the next
 * hundred seconds (the moonlit board as the room's lamp). A letter brings it straight back.
 */
export function stallDim(
  quietMs: number,
  stallMs: number,
  reduced: boolean,
): number {
  if (quietMs < stallMs) return 1;
  if (reduced) return DOZE_STILL;
  const t = Math.min(1, (quietMs - stallMs) / DOZE_RAMP_MS);
  return 1 - (1 - DOZE_FLOOR) * t;
}

/** The typing that ends a stall wakes him: the phase went from stall back to solving. A letter
 * that finishes the board is the finish's, and Front row takes it. */
export function wakes(before: TvPhase, after: TvPhase): boolean {
  return before === "stall" && after === "solving";
}
