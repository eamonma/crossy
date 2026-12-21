// The room's reactions as the party TV stages them (PROTOCOL.md §9 render guidance, §12b): the
// phone's stickers and the phone's model, tuned for a sofa three metres away. Pure numbers; the
// layer that draws them is TvStickers.tsx.
import type { Puzzle } from "../../domain/types";

/** How long a sticker stands on the TV: longer than a phone's 5 s, read from across a room. */
export const TV_REACTION_DECAY_MS = 7000;

/** The TV's sticker against the phone's, both measured in the board's own squares. */
export const TV_STICKER_SCALE = 1.4;

/** The clue view's sticker against its square (ClueViewStickers.tsx), a step under the board's:
 * at the entrance's 1.9x balloon it stays clear of the clue's text over the row (0.32em above a
 * square at most 1.2em), and at rest it sits on the square like the board's. */
export const TV_SQUARE_STICKER_SCALE = 1.2;

/** Squares of board per standing sticker: a burst never covers more than about one in six. */
const SQUARES_PER_STICKER = 6;
const CAP_MIN = 3;
const CAP_MAX = 6;

/**
 * The most stickers standing on the TV at once. A board's open squares over six, held between
 * three (a mini still shows a few people at once) and six (a full board never turns into confetti
 * over the moment it is staging). Past it the oldest steps out (reactionModel `cap`).
 */
export function tvReactionCap(
  puzzle: Pick<Puzzle, "cols" | "rows" | "blocks">,
): number {
  const open = puzzle.cols * puzzle.rows - puzzle.blocks.size;
  const cap = Math.floor(open / SQUARES_PER_STICKER);
  return Math.min(CAP_MAX, Math.max(CAP_MIN, cap));
}
