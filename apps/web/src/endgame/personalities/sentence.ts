// What everyone was like as one sentence (design/post-game/PERSONALITIES.md): "You were a wanderer
// tonight. Ivo was a workhorse, Sena was an early bird, and Dario was a homebody." You first, then
// everyone in the order the server sent, which is by first square and never by a number. The catalog
// owns the words and the order they come in; this splits them into each person's part and the text
// between, so each part can carry its person's colour and be pressed. Pure.
import { Copy } from "@crossy/copy/web";
import { joinList } from "../../ui/listJoin";
import { richParts } from "../../ui/richText";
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

/** Text between the parts, or a person's own part. */
export type SentencePiece =
  | { readonly text: string }
  | { readonly userId: string; readonly part: string };

/** The whole sentence about everyone else, in pieces. A name is set after the split, so nothing in
 * one can break it. */
export function othersSentence(
  others: readonly SaidPersonality[],
  nameOf: (userId: string) => string,
): SentencePiece[] {
  if (others.length === 0) return [];
  const at = others.map((_, i) => String(i));
  return richParts<string>(
    (marks) =>
      Copy.personality.others({
        people: joinList(at.map((i) => marks[i] as string)),
      }),
    at,
  ).map((piece): SentencePiece => {
    if ("text" in piece) return piece;
    const one = others[Number(piece.arg)] as SaidPersonality;
    return { userId: one.userId, part: theirs(one, nameOf(one.userId)) };
  });
}
