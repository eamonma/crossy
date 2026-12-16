// The endgame's open decisions (design/post-game/ENDGAME-WEB-ROOM-PROTO.md, "Promoted"). Each
// is one swappable thing, and this is the one place each is chosen; seams.test.ts pins them. The
// opening was one: it is ruled (one row, as the pick says), so it lives in told.ts. So is the
// collision: one moment at a time (clock.ts, ENDGAME-SURFACE.md 2.8).

/** Whether the band above the board keeps naming the open word while Story is open (it then
 * repeats the clue under Story's pager). Today it does. */
export const STORY_KEEPS_BAND: boolean = true;
