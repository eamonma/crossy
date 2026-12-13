// What a touch on the board is (design/post-game/ENDGAME-SURFACE.md section 2.4). One rule, play
// running or not (owner ruling 2026-12-13: a board tap skipping play ahead was "undefined behavior").
// Pure: a touch's travel and length in, a meaning out. Twin of apps/ios
// Sources/CrossyUI/EndgameTouch.swift's `board`.

package crossy.store.endgame

enum class BoardTouch {
    /** A clear tap: open the word under it by the board-tap rule. Play pauses and resumes when the
     *  word closes. */
    OPEN_WORD,

    /** A still touch from [HOLD_AFTER_MS] while play runs: twice the chosen speed until it lifts. Its
     *  lift is no tap. */
    HOLD,

    /** Travel, or a still touch between the tap and the hold. */
    NOTHING,
}

/** A clear tap travels less than this, in dp. */
const val TAP_SLOP_DP = 10.0

/** A clear tap lifts before this. */
const val TAP_MS = 250L

/** HOLD_AFTER: a still touch becomes a hold this far in. A tenth of a second past [TAP_MS], so the
 *  same touch never reads as either; a still touch between the two does nothing. */
const val HOLD_AFTER_MS = 350L

/** The touch as it stands `durationMs` in, `distanceDp` from where it landed. `playing`: the board is
 *  playing, so a hold has something to speed up. */
fun boardTouch(distanceDp: Double, durationMs: Long, playing: Boolean): BoardTouch = when {
    distanceDp < TAP_SLOP_DP && durationMs < TAP_MS -> BoardTouch.OPEN_WORD
    playing && distanceDp < TAP_SLOP_DP && durationMs >= HOLD_AFTER_MS -> BoardTouch.HOLD
    else -> BoardTouch.NOTHING
}
