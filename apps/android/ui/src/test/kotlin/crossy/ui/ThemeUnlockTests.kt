package crossy.ui

import crossy.design.crosstopher.CrosstopherExpression
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The knock on the Colours page (ThemeUnlock.kt): five taps, each within two seconds of the one
// before, unlock the hidden themes; a longer pause starts the count over. The clock is injected.
class ThemeUnlockTests {
    private var clock = 0L
    private val taps = ThemeUnlockTaps { clock }

    private fun tapAfter(ms: Long): Boolean {
        clock += ms
        return taps.tap()
    }

    @Test
    fun fiveTapsInARowUnlock_onTheFifth_ID6() {
        repeat(4) { assertFalse(tapAfter(500), "tap ${it + 1} does not unlock") }
        assertTrue(tapAfter(500), "the fifth tap unlocks")
    }

    @Test
    fun fourTapsAndAPauseOverTwoSecondsDoNotCount_theRunStartsOver_ID6() {
        repeat(4) { assertFalse(tapAfter(400)) }
        assertFalse(tapAfter(2_001), "a pause over two seconds starts a new run")
        repeat(3) { assertFalse(tapAfter(400), "the new run is at ${it + 2}") }
        assertTrue(tapAfter(400), "five in the new run unlock")
    }

    @Test
    fun aTapExactlyTwoSecondsAfterTheLastStillCounts() {
        repeat(4) { assertFalse(tapAfter(2_000)) }
        assertTrue(tapAfter(2_000))
    }

    @Test
    fun theStreakFallsToZeroOnceTheWindowPasses() {
        tapAfter(100)
        tapAfter(100)
        assertEquals(2, taps.streak())
        clock += 2_001
        assertEquals(0, taps.streak())
    }

    @Test
    fun heGrowsMoreUneasyWithEachTap_andLooksAwayOnceUnlocked() {
        val faces = (0..4).map { ThemeUnlockTaps.expression(it, unlocked = false) }
        assertEquals(
            listOf(
                CrosstopherExpression.WATCHING,
                CrosstopherExpression.CURIOUS,
                CrosstopherExpression.SIDE_EYE,
                CrosstopherExpression.WORRIED,
                CrosstopherExpression.SHY,
            ),
            faces,
        )
        assertEquals(CrosstopherExpression.AWAY, ThemeUnlockTaps.expression(0, unlocked = true))
    }
}
