// What somebody asks Slop for, before it is sent.
import { SLOP_WORDS_MAX } from "@crossy/protocol";
import type { AskSlopRequest, SlopLevel, SlopSize } from "@crossy/protocol";

export interface Asking {
  readonly words: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  /** Friends in the waiting room can read the words. */
  readonly show: boolean;
  /** The crew that was chosen, or null for just this person. */
  readonly crewId: string | null;
}
export const NOTHING_ASKED: Asking = {
  words: "",
  size: 15,
  level: "medium",
  show: true,
  crewId: null,
};

/** Only a choice to keep the words is a choice (PROTOCOL.md section 12e, "Words"). Whom for is added where
 * the crews are known (useAsk.ts). */
export const requestOf = ({
  words,
  size,
  level,
  show,
}: Asking): AskSlopRequest => ({
  words,
  size,
  level,
  ...(!show && { wordsPrivate: true as const }),
});

export const lengthOf = (words: string): number => [...words].length;
/** From here on the page says how many characters there are. */
export const COUNT_FROM = SLOP_WORDS_MAX - 20;
