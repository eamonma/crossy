// How hard each level is, in numbers. This is the one file to change when a level plays too easy or
// too hard; vectors/slop/level.json says what the change does to boards people have played.
import type { SlopLevel, SlopSize } from "./wire";

export interface LevelLimits {
  /** Clues got at once, as a share of all of them: at least and at most, in hundredths. */
  readonly once: readonly [least: number, most: number];
  /** Hard clues, the same way. */
  readonly hard: readonly [least: number, most: number];
  /** The most hard clues joined to one another through squares they share: a count. */
  readonly joined: readonly [least: number, most: number];
  /** The fewest clues got at once in any part of the board. Never less than one. */
  readonly waysIn: number;
}

export const LEVELS: Readonly<
  Record<SlopLevel, Readonly<Record<SlopSize, LevelLimits>>>
> = {
  // A Monday.
  easy: {
    9: { once: [70, 100], hard: [0, 5], joined: [0, 1], waysIn: 3 },
    15: { once: [70, 100], hard: [0, 10], joined: [0, 1], waysIn: 3 },
  },
  // A Wednesday's mix: about half at once.
  medium: {
    9: { once: [45, 65], hard: [0, 10], joined: [0, 2], waysIn: 2 },
    15: { once: [45, 65], hard: [0, 25], joined: [0, 3], waysIn: 2 },
  },
  // At least as tough as the first case of level.json: 4 hard clues in 30, all joined.
  hard: {
    9: { once: [40, 100], hard: [12, 25], joined: [4, 6], waysIn: 1 },
    15: { once: [40, 100], hard: [12, 30], joined: [4, 12], waysIn: 1 },
  },
};
