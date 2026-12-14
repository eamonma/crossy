// The log takes one gesture (ENDGAME-SURFACE.md section 2.4, "Android should follow"): a drag
// scrolls wherever it starts, and only a clear tap acts, read from where the rows are drawn. A word
// row is one target: a tap anywhere on it, its time and gaps included, opens a word, the tapped
// line deciding first and then the nearest word on it. A tap on a sentence row or the end row
// brings that row under the line. Twin of apps/ios Sources/CrossyUI/EndgameTouch.swift's `target`.

package crossy.store.endgame

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LogTapTests {
    // A word row of two lines: 1A and 2D on the first, 5A on the second; then a sentence row.
    private val rows = listOf(
        DrawnRow(0.0, 70.0, listOf(LogRect(70.0, 10.0, 150.0, 30.0), LogRect(170.0, 10.0, 250.0, 30.0), LogRect(70.0, 40.0, 140.0, 60.0))),
        DrawnRow(70.0, 160.0, null),
        DrawnRow(160.0, 208.0, null),
    )

    @Test
    fun aClearTapIsShortAndStill() {
        assertTrue(isLogTap(distanceDp = 4.0, durationMs = 120))
        assertFalse(isLogTap(distanceDp = 10.0, durationMs = 120), "it travelled")
        assertFalse(isLogTap(distanceDp = 4.0, durationMs = 250), "a slow press does nothing")
    }

    @Test
    fun aTapAnywhereOnAWordRowOpensAWord_itsTimeAndGapsIncluded() {
        assertEquals(LogTarget.Word(0, 0), logTarget(100.0, 20.0, rows), "on 1A")
        assertEquals(LogTarget.Word(0, 0), logTarget(10.0, 20.0, rows), "on the row's time")
        assertEquals(LogTarget.Word(0, 1), logTarget(165.0, 20.0, rows), "in the gap, nearer 2D")
        assertEquals(LogTarget.Word(0, 1), logTarget(400.0, 20.0, rows), "in the trailing space")
    }

    @Test
    fun whereWordsStack_theTappedLineDecidesFirst() {
        assertEquals(LogTarget.Word(0, 2), logTarget(240.0, 55.0, rows), "the second line has only 5A")
        assertEquals(LogTarget.Word(0, 2), logTarget(240.0, 66.0, rows), "below the last line")
        assertEquals(LogTarget.Word(0, 1), logTarget(240.0, 2.0, rows), "above the first line")
    }

    @Test
    fun aTapOnASentenceRowOrTheEndRowIsItsMoment() {
        assertEquals(LogTarget.Moment(1), logTarget(30.0, 100.0, rows))
        assertEquals(LogTarget.Moment(2), logTarget(300.0, 200.0, rows))
    }

    @Test
    fun pastEitherEndOfTheLog_aTapIsNothing() {
        assertNull(logTarget(30.0, -5.0, rows))
        assertNull(logTarget(30.0, 400.0, rows))
    }
}
