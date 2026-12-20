// Names in a row stay a row while it fits at full size; otherwise they stack one to a line, each at
// full size, never shrunk to fit and never cut short (owner ruling 2026-12-19, as on iOS's
// EndgameNameStack). The reveal's band and name tag and the Marquee all set names this way. These
// pin the pure decisions; EndgameNameStackLayoutTests pins the laid-out Compose.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EndgameNameStackTests {
    // The row or the stack

    @Test
    fun aRowThatFitsStaysARow() {
        assertFalse(NameStack.stacks(listOf(60f, 40f, 50f), spacing = 16f, within = 200f))
        // Exactly the width: 60 + 40 + 50 and two gaps of 16 is 182.
        assertFalse(NameStack.stacks(listOf(60f, 40f, 50f), spacing = 16f, within = 182f))
    }

    @Test
    fun aRowAPointTooWideStacks() {
        assertTrue(NameStack.stacks(listOf(60f, 40f, 50f), spacing = 16f, within = 181f))
    }

    @Test
    fun oneNameWiderThanTheLineStacks_soItWraps() {
        assertTrue(NameStack.stacks(listOf(400f), spacing = 16f, within = 335f))
    }

    @Test
    fun noLimitNeverStacks() {
        assertFalse(NameStack.stacks(listOf(400f, 400f, 400f), spacing = 16f, within = null))
        assertFalse(NameStack.stacks(listOf(400f, 400f, 400f), spacing = 16f, within = Float.POSITIVE_INFINITY))
    }

    @Test
    fun noNamesIsAnEmptyRow() {
        assertFalse(NameStack.stacks(emptyList(), spacing = 16f, within = 0f))
        assertEquals(0f, NameStack.rowWidth(emptyList(), spacing = 16f))
    }

    // The name tag on the board

    @Test
    fun aTagStaysCentredOnItsSquares_whereTheBoardHasRoom() {
        assertEquals(100f, NameTagPlace.left(centre = 160f, width = 120f, board = 400f))
    }

    @Test
    fun aTagNearAnEdgeSlidesInsideTheBoard() {
        assertEquals(0f, NameTagPlace.left(centre = 20f, width = 120f, board = 400f))
        assertEquals(280f, NameTagPlace.left(centre = 390f, width = 120f, board = 400f))
    }

    @Test
    fun aTagAsWideAsTheBoardFillsIt_neverPastEitherEdge() {
        // The whole cast of a big room, stacked: the tag is the board's width, flush with both edges.
        assertEquals(0f, NameTagPlace.left(centre = 300f, width = 400f, board = 400f))
    }

    @Test
    fun aTagAboveItsSquaresStandsOnTheirRowLine_however_tallItIs() {
        // Row 6 of 30 px squares: the line is at 180; a gap of 6 under the tag.
        assertEquals(134f, NameTagPlace.top(line = 180f, below = false, height = 40f, gap = 6f, ceiling = -100f))
        assertEquals(24f, NameTagPlace.top(line = 180f, below = false, height = 150f, gap = 6f, ceiling = -100f))
    }

    @Test
    fun aTagUnderItsSquaresHangsFromTheirRowLine() {
        assertEquals(96f, NameTagPlace.top(line = 90f, below = true, height = 150f, gap = 6f, ceiling = -100f))
    }

    @Test
    fun aTallTagNeverRisesPastTheCeiling() {
        assertEquals(-60f, NameTagPlace.top(line = 90f, below = false, height = 200f, gap = 6f, ceiling = -60f))
    }

    @Test
    fun aTagThatFitsOverItsSquares_staysOnTheBoard() {
        assertTrue(NameTagPlace.fits(line = 180f, below = false, height = 150f, gap = 6f, ceiling = -100f, floor = 500f))
        assertTrue(NameTagPlace.fits(line = 90f, below = true, height = 150f, gap = 6f, ceiling = -100f, floor = 500f))
    }

    @Test
    fun aTagTooTallForTheRoomOverItsSquares_goesToTheBand() {
        // Six long names stacked and wrapped on a small phone: taller than the room's top to the line.
        assertFalse(NameTagPlace.fits(line = 180f, below = false, height = 300f, gap = 6f, ceiling = -100f, floor = 500f))
        // Hanging under squares near the top, it would run into the band.
        assertFalse(NameTagPlace.fits(line = 90f, below = true, height = 420f, gap = 6f, ceiling = -100f, floor = 500f))
    }

    // The reveal's band, its names stacked

    @Test
    fun aBandThatFitsStaysUnderTheBoard() {
        assertEquals(400f, TitlesBand.top(under = 400f, height = 200f, floor = 800f, ceiling = 16f))
    }

    @Test
    fun aBandTooTallForThePage_risesUntilItsFootClearsTheFloor() {
        assertEquals(300f, TitlesBand.top(under = 400f, height = 500f, floor = 800f, ceiling = 16f))
    }

    @Test
    fun aBandNeverRisesPastTheCeiling() {
        assertEquals(16f, TitlesBand.top(under = 400f, height = 900f, floor = 800f, ceiling = 16f))
    }

    // The Marquee's credit

    @Test
    fun aCreditThatFitsKeepsWhoBesideTheTitle() {
        // "The seesaw" 90, a gap of 10, "Ivo and Sena" with its dots 110.
        assertEquals(MarqueeCredit.Form.BESIDE, MarqueeCredit.form(title = 90f, together = 110f, gap = 10f, within = 300f))
        assertEquals(MarqueeCredit.Form.BESIDE, MarqueeCredit.form(title = 90f, together = 110f, gap = 10f, within = 210f))
    }

    @Test
    fun whoDoesNotFitBesideTheTitle_goesBeneathIt_onOneLineWhileThatFits() {
        assertEquals(MarqueeCredit.Form.BENEATH, MarqueeCredit.form(title = 90f, together = 250f, gap = 10f, within = 300f))
    }

    @Test
    fun whoTooLongForALineOfItsOwn_stacksOneToALine() {
        assertEquals(MarqueeCredit.Form.STACKED, MarqueeCredit.form(title = 90f, together = 900f, gap = 10f, within = 300f))
    }

    @Test
    fun aRoomCreditOrAnUnboundedLine_staysBeside() {
        assertEquals(MarqueeCredit.Form.BESIDE, MarqueeCredit.form(title = 90f, together = 900f, gap = 10f, within = null))
    }

    // Where the Marquee stands

    @Test
    fun aOneLineCreditStandsAboveTheBoard_whereThereIsSlack() {
        assertEquals(MarqueeHead.Place(y = 68f, height = 52f, clear = 0f), MarqueeHead.place(boardY = 120f, bayY = 520f, need = 44f))
        // Less slack than the head's height, but enough for a line: the head takes what there is.
        assertEquals(MarqueeHead.Place(y = 0f, height = 44f, clear = 0f), MarqueeHead.place(boardY = 44f, bayY = 520f, need = 44f))
    }

    @Test
    fun aOneLineCreditWithNoSlackAbove_standsAtTheBayTop() {
        assertEquals(MarqueeHead.Place(y = 520f, height = 52f, clear = 0f), MarqueeHead.place(boardY = 20f, bayY = 520f, need = 44f))
    }

    @Test
    fun aStackedCreditRisesFromTheBoard_whenTheSlackHoldsIt() {
        assertEquals(MarqueeHead.Place(y = 0f, height = 150f, clear = 0f), MarqueeHead.place(boardY = 150f, bayY = 520f, need = 150f))
    }

    @Test
    fun aStackedCreditTallerThanTheSlack_standsAtTheBayTop_andTheBayClearsForIt() {
        // The bay already leaves the head's 52 to it; it clears the rest.
        assertEquals(MarqueeHead.Place(y = 520f, height = 150f, clear = 98f), MarqueeHead.place(boardY = 120f, bayY = 520f, need = 150f))
    }
}
