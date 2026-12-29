// What each person was like in words (design/post-game/PERSONALITIES.md): "You were a wanderer tonight." and
// "Ivo was a workhorse". You first, then everyone in the order the server sent, which is by first square and
// never by a number. Pure.
import { Copy } from "@crossy/copy/web";
import type { SaidPersonality } from "./reader";

/** The room's people as this page says them. */
export interface Told {
  /** The reader's own, or null for someone who placed nothing. */
  readonly mine: SaidPersonality | null;
  /** Everyone else, in the order sent. */
  readonly others: readonly SaidPersonality[];
}

export function tell(
  people: readonly SaidPersonality[],
  self: string | null,
): Told {
  return {
    mine: people.find((p) => p.userId === self) ?? null,
    others: people.filter((p) => p.userId !== self),
  };
}

/** "You were a wanderer tonight." */
export const yours = (mine: SaidPersonality, tonight: boolean): string =>
  tonight
    ? Copy.personality.yours({ personality: mine.name })
    : Copy.personality.yoursAnyTime({ personality: mine.name });

/** "Ivo was a workhorse" */
export const theirs = (one: SaidPersonality, name: string): string =>
  Copy.personality.theirs({ name, personality: one.name });
