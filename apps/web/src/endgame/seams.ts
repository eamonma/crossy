// The endgame's open decisions (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted"). Each
// is one swappable thing, and this is the one place each is chosen; seams.test.ts pins them. The
// opening was one: it is ruled (one row, as the pick says), so it lives in told.ts.
import { PAIR } from "./collision";
import type { CollisionRule } from "./collision";

/** A caption due while the last is still being read: two at a time, then A (B+A, owner ruling
 * 2026-12-13). */
export const COLLISION: CollisionRule = PAIR;

/** Whether the band above the board keeps naming the open word while Story is open (it then
 * repeats the clue under Story's pager). Today it does. */
export const STORY_KEEPS_BAND: boolean = true;
