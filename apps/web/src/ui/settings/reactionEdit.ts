// The reaction set's edit rules, pure (design/settings/UX.md, "Reactions"). The popover saves on
// pick, so each pick becomes exactly one PATCH /me; these decide what that write carries.
import { DEFAULT_REACTION_SET } from "../../reactions/reactionSet";

/** The five the strip shows: the personal set when it is a full five, else the defaults. */
export function effectiveReactionSet(
  personal: readonly string[] | null | undefined,
): readonly string[] {
  return personal !== null &&
    personal !== undefined &&
    personal.length === DEFAULT_REACTION_SET.length
    ? personal
    : DEFAULT_REACTION_SET;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The free-entry field holds one emoji: the newest grapheme typed or pasted wins. Whether that
 *  grapheme is an emoji at all is isReactionEmoji's call at commit, not this filter's. */
export function newestGrapheme(value: string): string {
  let last = "";
  for (const { segment } of graphemes.segment(value)) last = segment;
  return last;
}

/**
 * Put `emoji` at `index`. When the set already holds it elsewhere, the two swap, so a pick can
 * rearrange but never duplicate. Null when the pick changes nothing (no write to send).
 */
export function replaceReaction(
  set: readonly string[],
  index: number,
  emoji: string,
): string[] | null {
  if (set[index] === emoji) return null;
  const next = [...set];
  const at = next.indexOf(emoji);
  if (at !== -1) next[at] = next[index] ?? "";
  next[index] = emoji;
  return next;
}
