// The endgame's open decisions (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted"). Each
// is one swappable thing, and this is the one place each is chosen. Today's choices are the
// web's reference rule; seams.test.ts pins them. The opening was one: it is ruled (one row, as
// the pick says), so it lives in told.ts and is no longer a choice.
import { holdTheBoard } from "./collision";
import type { CollisionRule } from "./collision";

/** A caption due while the last is still being read: today the board holds. */
export const COLLISION: CollisionRule = holdTheBoard;

/** Whether the band above the board keeps naming the open word while Story is open (it then
 * repeats the clue under Story's pager). Today it does. */
export const STORY_KEEPS_BAND: boolean = true;
