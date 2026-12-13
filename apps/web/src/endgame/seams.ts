// The endgame's open decisions (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted"). Each
// is one swappable thing, and this is the one place each is chosen. Today's choices are the
// web's reference rule; seams.test.ts pins them.
import { holdTheBoard } from "./collision";
import type { CollisionRule } from "./collision";
import { splitOpening } from "./told";
import type { OpeningRule } from "./told";

/** A caption due while the last is still being read: today the board holds. */
export const COLLISION: CollisionRule = holdTheBoard;

/** How the opening pick is told: today the first placement, then the first word's sentence as
 * a row of its own at the moment the word was finished. */
export const OPENING: OpeningRule = splitOpening;

/** Whether the band above the board keeps naming the open word while Story is open (it then
 * repeats the clue under Story's pager). Today it does. */
export const STORY_KEEPS_BAND: boolean = true;
