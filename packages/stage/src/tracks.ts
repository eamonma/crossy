// One thing about one actor over time. An event goes from what was there as it begins, so two that overlap run into
// each other.
import type { StageEase } from "@crossy/protocol/stage";

export const clamp = (value: number, low = 0, high = 1): number =>
  Math.min(high, Math.max(low, value));

const bounced = (u: number): number => {
  const [n, d] = [7.5625, 2.75];
  if (u < 1 / d) return n * u * u;
  if (u < 2 / d) return n * (u - 1.5 / d) ** 2 + 0.75;
  if (u < 2.5 / d) return n * (u - 2.25 / d) ** 2 + 0.9375;
  return n * (u - 2.625 / d) ** 2 + 0.984375;
};
export const EASE: Readonly<Record<StageEase, (u: number) => number>> = {
  even: (u) => u,
  glide: (u) => (u < 0.5 ? 4 * u ** 3 : 1 - 4 * (1 - u) ** 3),
  settle: (u) => 1 - (1 - u) ** 3,
  past: (u) => 1 - 2.7 * (1 - u) ** 3 + 1.7 * (1 - u) ** 2,
  fall: bounced,
  rush: (u) => u ** 3,
};

export interface Leg {
  readonly at: number;
  readonly for: number;
  readonly ease: StageEase;
  /** Where it goes, or how much further than where it is. */
  readonly to?: number;
  readonly add?: number;
  /** How high it jumps on the way. */
  readonly hop?: number;
}

/** How far on something that takes this long is. */
export const farOn = (
  { at, for: takes }: Pick<Leg, "at" | "for">,
  t: number,
): number => (takes > 0 ? clamp((t - at) / takes) : 1);

/** Legs in the order of their times. */
export function valueAt(
  legs: readonly Leg[] | undefined,
  t: number,
  before: number,
): number {
  let value = before;
  let hop = 0;
  for (const leg of legs ?? []) {
    if (t < leg.at) break;
    const u = farOn(leg, t);
    const to = leg.to ?? value + (leg.add ?? 0);
    value += (to - value) * EASE[leg.ease](u);
    if (leg.hop !== undefined && u < 1) hop += leg.hop * Math.sin(Math.PI * u);
  }
  return value - hop;
}
