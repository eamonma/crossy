// The header mark's join beat, in ms: his eyes open on the flat mark, look at the gold, blink once
// (blink.json's blink), and close again, the whole beat a second. `lids` is how shut, as a blink's
// amount (1 the lids met); `alpha` is how much of the eyes is drawn, so the beat begins and ends on
// the mark as it always is, eyes not drawn (brand.md: asleep, eyes not drawn at small sizes).
import { JOIN_BEAT_MS } from "./joinBlink";
import { BLINK, blinkAt } from "./rig";

const BLINK_MS = BLINK.closeMs + BLINK.holdMs + BLINK.openMs;

export const MARK_BEAT = {
  /** The eyes fade in as they open. */
  openMs: 150,
  /** The one blink begins. */
  blinkAt: 400,
  /** The eyes close as they fade out. */
  closeAt: 840,
  closeMs: 160,
  /** Over: the mark is the mark again. */
  doneMs: JOIN_BEAT_MS,
} as const;

function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

export function markBeat(t: number): { lids: number; alpha: number } {
  const { openMs, blinkAt: blinkStart, closeAt, closeMs, doneMs } = MARK_BEAT;
  if (t <= 0 || t >= doneMs) return { lids: 1, alpha: 0 };
  if (t < openMs) {
    const s = smooth(t / openMs);
    return { lids: 1 - s, alpha: s };
  }
  if (t >= closeAt) {
    const s = smooth((t - closeAt) / closeMs);
    return { lids: s, alpha: 1 - s };
  }
  if (t >= blinkStart && t < blinkStart + BLINK_MS)
    return { lids: blinkAt(t - blinkStart), alpha: 1 };
  return { lids: 0, alpha: 1 };
}
