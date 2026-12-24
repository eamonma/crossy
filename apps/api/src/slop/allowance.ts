// How many puzzles an account may have. This is the one place that knows the numbers, and the one that knows
// what they depend on: everything else is handed an allowance and holds the person to it (limits.ts).
import type { Feature } from "@crossy/protocol";

/** In any 24 hours, counted back from now. */
export interface Allowance {
  /** Puzzles that were made, are being made, or were stopped once the model had been asked anything. */
  readonly puzzles: number;
  /** Asks of any kind, those and every one that failed. */
  readonly asks: number;
}

/**
 * Five puzzles is an evening with friends and some to spare. Ten asks, because a failure is ours and takes no
 * puzzle from them, but it has cost money, and words can be typed to fail: twice the puzzles is room for bad
 * luck and an end to the other.
 */
const USUAL: Allowance = { puzzles: 5, asks: 10 };

/** What an account may have, or null when nobody counts its puzzles. Money is counted all the same. */
export const allowanceOf = (account: {
  readonly features: readonly Feature[];
}): Allowance | null =>
  account.features.includes("slopunlimited") ? null : USUAL;
