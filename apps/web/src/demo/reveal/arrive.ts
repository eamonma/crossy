// Prototype only (`?demo=reveal`). How a title arrives big and settles into Spotlight's band, for
// round two's children of 1b. The title lands big over the dimmed board, holds still long enough
// to read, then settles into the caption band as the deed's squares light: the settle starts with
// the deed step, so 1b's steps and the reading rule hold as they were. Pure: a pose from a clock.
//
//   anvil   A heavy drop. It falls from above, overshoots a little and stops dead; the board
//           flinches once. It holds, then glides down into the band.
//   stamp   A press. It comes down from oversized onto the board, the ink spreads and settles
//           into a deboss. It holds, then lifts and shrinks into the band.
//   slam    Lands hard where it will stay, at the band's line. It does not travel: it shrinks in
//           place while the board and the deed rise up to meet it.
//
// Reduce Motion: the title is simply there, big, and crossfades into the band. No fall, no press,
// no flinch, no rise.
import { easeInOut, easeOut } from "./paint";
import type { Card } from "./sequence";

export type Arrival = "none" | "anvil" | "stamp" | "slam";

/** The settle, big into the band, may take this long at most. */
export const SETTLE_BUDGET = 0.6;
/** How long each settle takes, and Reduce Motion's crossfade. */
const SETTLE: Record<Arrival, number> = {
  none: 0,
  anvil: 0.55,
  stamp: 0.55,
  slam: 0.45,
};
const CROSSFADE = 0.45;

/** When each title hits, seconds into its title step. */
const IMPACT: Record<Arrival, number> = {
  none: 0,
  anvil: 0.34,
  stamp: 0.26,
  slam: 0.28,
};
/** After the hit, how long until it is still. */
const STOP: Record<Arrival, number> = {
  none: 0,
  anvil: 0.16,
  stamp: 0.2,
  slam: 0.14,
};

export interface Pose {
  /** How big: 1 the big pose, 0 the band's own. Eased. */
  readonly big: number;
  /** The title's own opacity, before the card's lines fade it. */
  readonly opacity: number;
  /** The fall: an offset in screen heights, negative above. */
  readonly drop: number;
  /** Extra scale across and down: the stamp's oversize and lift, the anvil's squash. */
  readonly sx: number;
  readonly sy: number;
  /** The board's flinch, in screen heights, down positive. */
  readonly flinch: number;
  /** The board's press under the stamp, a scale at or below 1. */
  readonly press: number;
  /** The stamp's ink, spreading at the hit and drawing back, 0 to 1. */
  readonly ink: number;
  /** The stamp's deboss, pressed into the board through the hold, 0 to 1. */
  readonly deboss: number;
  /** Slam: how far the board and the deed have risen to meet the title, 0 to 1. */
  readonly rise: number;
  /** Reduce Motion's crossfade, 0 all big, 1 all band. */
  readonly cross: number;
}

/** The band's own pose, still: 1b's title. */
export const BAND: Pose = {
  big: 0,
  opacity: 1,
  drop: 0,
  sx: 1,
  sy: 1,
  flinch: 0,
  press: 1,
  ink: 0,
  deboss: 0,
  rise: 1,
  cross: 1,
};

/** The arrivals round two tries, in the tree's order. */
export const arrivalsOf = (): Exclude<Arrival, "none">[] => [
  "anvil",
  "stamp",
  "slam",
];

/** Seconds into the title step when the title hits. */
export const impactOf = (kind: Arrival): number => IMPACT[kind];

/** Seconds into the title step when the landing is over and the title is still. */
export const stillAt = (kind: Arrival): number => IMPACT[kind] + STOP[kind];

/** When the settle starts, seconds after the card does: with the deed, as its squares begin to
 * light. Solo has no deed after its title (the title is the reveal), so it stays big. */
export function settleAt(card: Card, solo: boolean): number | null {
  if (solo) return null;
  const deed = card.steps.find((s) => s.step === "deed");
  return deed === undefined ? null : deed.start - card.start;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** A single bump, 0 to 1 and back: up over `up`, down over the rest of `over`. */
const bump = (x: number, over: number, up: number): number => {
  if (x <= 0 || x >= over) return 0;
  return x < up ? easeOut(x / up) : 1 - easeInOut((x - up) / (over - up));
};

/** A title's pose `since` seconds after its card began. Its title step starts at `titleAt`, and
 * its settle at `settle` (null: it stays big). */
export function poseAt(
  kind: Arrival,
  since: number,
  titleAt: number,
  settle: number | null,
  reduced: boolean,
): Pose {
  if (kind === "none") return BAND;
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

  const done = q >= SETTLE[kind];
  if (done) return BAND;
  const settling = q >= 0;
  const p = settling ? q / SETTLE[kind] : 0;
  const hit = IMPACT[kind];
  const after = s - hit;

  if (kind === "stamp") {
    // Pressed down from oversized, accelerating into the board; a small give at the hit.
    const press = s < 0 ? 0 : clamp01(s / hit);
    const down = 1 + 0.9 * (1 - press * press);
    const give = after > 0 ? 1 - 0.03 * bump(after, STOP.stamp, 0.05) : 1;
    // The ink spreads at the hit and draws back; the deboss sinks in and holds.
    const ink = after > 0 ? Math.max(0, 1 - after / 0.5) : 0;
    const deboss = after > 0 ? easeOut(after / 0.25) : 0;
    // Lifting off, then shrinking into the band.
    const lift = settling ? 1 + 0.05 * Math.sin(Math.PI * clamp01(p / 0.5)) : 1;
    const shrink = settling ? easeInOut(clamp01((p - 0.15) / 0.85)) : 0;
    const scale = (s < hit ? down : give) * lift;
    return {
      big: 1 - shrink,
      opacity: s < 0 ? 0 : easeOut(s / 0.1),
      drop: settling ? -0.01 * Math.sin(Math.PI * clamp01(p / 0.5)) : 0,
      sx: scale,
      sy: scale,
      flinch: 0,
      press: after > 0 ? 1 - 0.006 * bump(after, 0.3, 0.05) : 1,
      ink: settling ? ink * (1 - p) : ink,
      deboss: settling ? deboss * (1 - clamp01(p / 0.4)) : deboss,
      rise: 1,
      cross: 0,
    };
  }

  // Anvil and slam: a fall under gravity, a slight overshoot past the floor, then dead still.
  const from = kind === "slam" ? -0.55 : -0.9;
  const over = kind === "slam" ? 0.008 : 0.014;
  let drop = 0;
  if (s < 0) drop = from;
  else if (s < hit) drop = from * (1 - (s / hit) ** 2);
  else drop = over * bump(after, STOP[kind], 0.05);
  const squash = after > 0 ? bump(after, 0.12, 0.03) : 0;
  const settled = settling ? easeInOut(p) : 0;
  return {
    big: 1 - (kind === "slam" && settling ? easeOut(p) : settled),
    opacity: s < 0 ? 0 : easeOut(s / 0.08),
    drop,
    sx: 1 + 0.03 * squash,
    sy: 1 - 0.06 * squash,
    flinch:
      after > 0
        ? (kind === "slam" ? 0.016 : 0.011) * bump(after, 0.26, 0.05)
        : 0,
    press: 1,
    ink: 0,
    deboss: 0,
    rise: kind === "slam" ? settled : 1,
    cross: 0,
  };
}
