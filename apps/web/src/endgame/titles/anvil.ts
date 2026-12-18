// Anvil: how a title arrives. It lands big over the dimmed board, falling from above under gravity,
// overshoots the floor a touch and stops dead, and the board flinches once. It holds still long
// enough to read, then settles into the caption band as the deed's squares lift: the settle starts
// with the deed step, so the steps and the reading rule hold as they are. Pure: a pose from a clock.
//
// Reduce Motion: the title is simply there, big, and crossfades into the band. No fall, no
// overshoot, no flinch.
import { clamp01, easeInOut, easeOut } from "./ease";
import type { Card } from "./sequence";

/** The settle, big into the band, takes this long at most. */
export const SETTLE_BUDGET = 0.6;
const SETTLE = 0.55;
/** Reduce Motion's crossfade from big to the band. */
const CROSSFADE = 0.45;
/** When the title hits, seconds into its title step, and how long until it is still. */
const IMPACT = 0.34;
const STOP = 0.16;
/** Where the fall starts, in screen heights above, and how far past the floor it overshoots. */
const FROM = -0.9;
const OVER = 0.014;
/** The board's one flinch at the hit, in screen heights, down. */
const FLINCH = 0.011;

export interface Pose {
  /** How big: 1 the big pose, 0 the band's own. Eased. */
  readonly big: number;
  /** The title's own opacity, before its line's fade. */
  readonly opacity: number;
  /** The fall: an offset in screen heights, negative above. */
  readonly drop: number;
  /** The squash at the hit, across and down. */
  readonly sx: number;
  readonly sy: number;
  /** The board's flinch, in screen heights, down positive. */
  readonly flinch: number;
  /** Reduce Motion's crossfade, 0 all big, 1 all band. */
  readonly cross: number;
}

/** The band's own pose, still. */
export const BAND: Pose = {
  big: 0,
  opacity: 1,
  drop: 0,
  sx: 1,
  sy: 1,
  flinch: 0,
  cross: 1,
};

/** Seconds into the title step when the landing is over and the title is still. */
export const stillAt = IMPACT + STOP;

/** When the settle starts, seconds after the card does: with the deed. Alone there is no deed
 * after the title (the title is the reveal), so it stays big. */
export function settleAt(card: Card, solo: boolean): number | null {
  if (solo) return null;
  const deed = card.steps.find((s) => s.step === "deed");
  return deed === undefined ? null : deed.start - card.start;
}

/** A single bump, 0 to 1 and back: up over `up`, down over the rest of `over`. */
const bump = (x: number, over: number, up: number): number => {
  if (x <= 0 || x >= over) return 0;
  return x < up ? easeOut(x / up) : 1 - easeInOut((x - up) / (over - up));
};

/** A title's pose `since` seconds after its card began, its title step starting at `titleAt` and
 * its settle at `settle` (null: it stays big). */
export function poseAt(
  since: number,
  titleAt: number,
  settle: number | null,
  reduced: boolean,
): Pose {
  const s = since - titleAt;
  const q = settle === null ? -1 : since - settle;

  if (reduced) {
    const cross = q < 0 ? 0 : clamp01(q / CROSSFADE);
    return {
      ...BAND,
      big: cross >= 1 ? 0 : 1,
      opacity: s >= 0 ? 1 : 0,
      cross,
    };
  }

  if (q >= SETTLE) return BAND;
  const settling = q >= 0;
  const after = s - IMPACT;
  let drop = 0;
  if (s < 0) drop = FROM;
  else if (s < IMPACT) drop = FROM * (1 - (s / IMPACT) ** 2);
  else drop = OVER * bump(after, STOP, 0.05);
  const squash = after > 0 ? bump(after, 0.12, 0.03) : 0;
  return {
    big: 1 - (settling ? easeInOut(q / SETTLE) : 0),
    opacity: s < 0 ? 0 : easeOut(s / 0.08),
    drop,
    sx: 1 + 0.03 * squash,
    sy: 1 - 0.06 * squash,
    flinch: after > 0 ? FLINCH * bump(after, 0.26, 0.05) : 0,
    cross: 0,
  };
}
