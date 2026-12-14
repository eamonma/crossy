// What a touch on the board is (ENDGAME-SURFACE.md section 2.4; the 2026-12-13 ruling that took the
// board tap's skip-ahead out: "undefined behavior"). One rule, play running or not: a clear tap opens
// the word under it; a still touch from HOLD_AFTER while play runs is a hold, twice the speed until it
// lifts; anything else does nothing. Twin of apps/ios Sources/CrossyUI/EndgameTouch.swift's `board`.

package crossy.store.endgame

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class BoardTouchTests {
    @Test
    fun aClearTapOpensTheWord_playRunningOrNot() {
        assertEquals(BoardTouch.OPEN_WORD, boardTouch(distanceDp = 2.0, durationMs = 120, playing = true))
        assertEquals(BoardTouch.OPEN_WORD, boardTouch(distanceDp = 2.0, durationMs = 120, playing = false))
        assertEquals(BoardTouch.OPEN_WORD, boardTouch(distanceDp = 9.9, durationMs = 249, playing = true))
    }

    @Test
    fun aStillTouchFromHoldAfterIsAHold_onlyWhilePlaying() {
        assertEquals(BoardTouch.HOLD, boardTouch(distanceDp = 3.0, durationMs = 350, playing = true))
        assertEquals(BoardTouch.HOLD, boardTouch(distanceDp = 3.0, durationMs = 2_000, playing = true))
        assertEquals(BoardTouch.NOTHING, boardTouch(distanceDp = 3.0, durationMs = 2_000, playing = false))
    }

    @Test
    fun betweenTheTapAndTheHold_orTravelled_aTouchDoesNothing() {
        assertEquals(BoardTouch.NOTHING, boardTouch(distanceDp = 3.0, durationMs = 250, playing = true))
        assertEquals(BoardTouch.NOTHING, boardTouch(distanceDp = 3.0, durationMs = 349, playing = true))
        assertEquals(BoardTouch.NOTHING, boardTouch(distanceDp = 10.0, durationMs = 100, playing = true))
        assertEquals(BoardTouch.NOTHING, boardTouch(distanceDp = 30.0, durationMs = 900, playing = true))
    }
}
