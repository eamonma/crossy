// The count on a reaction (PROTOCOL.md §9, the finish spam; DESIGN.md D34), pinned by
// vectors/reactions/count.json. One frame of `react` may stand for up to 20 stickers, so a held
// reaction streams up to 100 a second under the unchanged 5-frames-a-second limit. Pure: the
// session runs `reactionRelay` on every `react` that passed its emoji, cell and rate gates, and
// every device reads a received `reaction` through `reactionCount`.
import type { ReactionNotice, ReactMessage } from "./messages";

/** The most stickers one `react` frame may stand for (PROTOCOL.md §9). */
export const REACT_COUNT_MAX = 20;

/**
 * How long after completion the session still records reactions for the replay: ten minutes
 * (PROTOCOL.md §9, D34). The session's recorder stops at it, and the API's keystrokes read keeps
 * re-reading reactions until it has passed.
 */
export const REACTION_RECORD_WINDOW_MS = 600_000;

/** What the session does with a `react` that passed its other gates: relay and record, or drop. */
export interface ReactionRelay {
  /** The `reaction` every other connection receives. `count` only when above 1. */
  readonly notice: ReactionNotice;
  /** The stickers it stands for, 1 when the frame had no `count`: what the record adds. */
  readonly count: number;
}

/**
 * The count gate (PROTOCOL.md §9): a `count` absent or a whole number from 1 to 20 passes;
 * anything else drops the `react` silently (null), as a bad emoji does. The relayed notice
 * carries `count` only above 1, so a one-sticker reaction is byte-identical to one sent before
 * `count` existed.
 */
export function reactionRelay(
  userId: string,
  react: ReactMessage,
): ReactionRelay | null {
  const count = react.count ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > REACT_COUNT_MAX) {
    return null;
  }
  const base: ReactionNotice = {
    type: "reaction",
    userId,
    emoji: react.emoji,
    cell: react.cell,
  };
  return { notice: count > 1 ? { ...base, count } : base, count };
}

/** How many stickers a received `reaction` stands for: its `count`, or 1 when absent (§9). */
export function reactionCount(notice: ReactionNotice): number {
  return notice.count ?? 1;
}
