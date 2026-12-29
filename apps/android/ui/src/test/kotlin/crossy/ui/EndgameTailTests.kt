// The finished room's timeline past its last row (design/post-game/ENDGAME.md section 5.10): where the page
// stands at rest and at its end, the one length a finger moves along, and where a throw comes to rest.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EndgameTailTests {
    private fun tail(view: Float = 190f, line: Float = 95f, row: Float = 48f, end: Float = 48f, tail: Float = 300f) =
        EndgameTail.of(view = view, line = line, row = row, end = end, tail = tail, least = 64f, air = 12f)

    /** Where Finished board's top is with the page drawn up by [past]. */
    private fun top(line: Float, end: Float, past: Float) = line - end / 2 - past

    @Test
    fun atRestFinishedBoardStandsOneRowDown_theRowBeforeItInSight() {
        val t = tail()
        assertEquals(48f, top(95f, 48f, t.home))
    }

    @Test
    fun withNothingAfterItFinishedBoardStandsOnTheLineAsEveryRowDoes() {
        assertEquals(EndgameTail.NONE, tail(tail = 0f))
        assertEquals(0f, EndgameTail.NONE.home)
        assertEquals(0f, EndgameTail.NONE.most)
    }

    @Test
    fun aShortPageKeepsSomeOfTheRowBefore_andShowsTheStartOfWhatFollows() {
        val t = tail(view = 140f, line = 70f)
        val peek = top(70f, 48f, t.home)
        assertTrue(peek in 20f..30f, "$peek")
        assertTrue(140f - (peek + 48f) >= 64f)
    }

    @Test
    fun aRowBeforeTallerThanAWordRowIsNotShownWhole_whereThatWouldHideWhatFollows() {
        val t = tail(row = 130f)
        assertTrue(190f - (top(95f, 48f, t.home) + 48f) >= 64f)
    }

    @Test
    fun theEndOfThePageStandsJustOverTheFoot() {
        val t = tail()
        // The last of what follows ends `air` over the page's foot.
        assertEquals(190f - 12f, 95f + 24f + 300f - t.most)
    }

    @Test
    fun aPageThatFitsGoesNoFurtherThanItsRest() {
        val t = tail(tail = 40f)
        assertEquals(t.home, t.most)
    }

    @Test
    fun whenThePageChangesUnderItAReaderKeepsTheirPlace_andOneAtRestStaysAtRest() {
        val was = tail()
        val now = tail(tail = 500f)
        assertEquals(now.home, now.keeps(was.home, was))
        assertEquals(150f, now.keeps(150f, was))
        assertEquals(tail(tail = 60f).most, tail(tail = 60f).keeps(150f, was))
        assertEquals(now.home, now.keeps(0f, EndgameTail.NONE), "what follows has just come")
    }

    // MARK: One length

    private val centres = doubleArrayOf(24.0, 72.0, 120.0, 200.0)
    private val track = EndgamePageTrack(centres, EndgameTail.of(190f, 95f, 48f, 48f, 300f, 64f, 12f))
    private val last = 176f

    @Test
    fun thePageIsOneLengthFromTheFirstRowToTheEndOfWhatFollows() {
        assertEquals(last + track.tail.most, track.length)
        assertEquals(0f, track.offset(24.0, 0f))
        assertEquals(last + 30f, track.offset(200.0, 30f))
        assertEquals(EndgamePageTrack.Place(74.0, null), track.place(50f))
        assertEquals(EndgamePageTrack.Place(200.0, 0f), track.place(last))
        assertEquals(EndgamePageTrack.Place(200.0, 41f), track.place(last + 41f))
    }

    @Test
    fun itComesToRestOnTheNearestRow_atHomeOnTheLast_andAnywhereAfterThat() {
        assertEquals(EndgamePageTrack.Rest(48f, 1), track.rest(60f))
        assertEquals(EndgamePageTrack.Rest(0f, 0), track.rest(-900f))
        assertEquals(EndgamePageTrack.Rest(96f, 2), track.rest(110f))
        val home = EndgamePageTrack.Rest(last + track.tail.home, 3)
        assertEquals(home, track.rest(170f), "nearest the last row")
        assertEquals(home, track.rest(last + 3f))
        assertEquals(EndgamePageTrack.Rest(last + 120f, 3), track.rest(last + 120f))
        assertEquals(EndgamePageTrack.Rest(track.length, 3), track.rest(9_000f))
    }

    // MARK: A throw

    private fun approach(at: Float, decay: Float) = track.approach(at, decay, snap = 40f)

    @Test
    fun aThrowInTheLogKeepsItsSpeedUntilItIsNearItsRow() {
        // Thrown 80 on from the first row: it rests on row 2, at 96, and the last 40 of that are the snap's.
        assertEquals(56f, approach(0f, 100f))
        // Up from Finished board at rest, onto row 1: the same, the other way.
        val home = last + track.tail.home
        assertEquals(-(home - 48f - 40f), approach(home, -(home - 50f)))
    }

    @Test
    fun aThrowThroughTheLastRowIntoWhatFollowsIsLeftToItself() {
        assertEquals(last + 100f, approach(0f, last + 100f))
        assertEquals(60f, approach(last + 60f, 60f))
    }

    @Test
    fun aThrowPastAnEndRunsIntoIt_soTheEndStretches() {
        assertEquals(5_000f, approach(last + 60f, 5_000f))
        assertEquals(-5_000f, approach(50f, -5_000f))
    }

    @Test
    fun aThrowThatRestsBehindWhereItIsOnlySnaps() {
        // Let go 10 past row 1 with hardly any speed: back to row 1.
        assertEquals(0f, approach(58f, 3f))
        assertEquals(0f, approach(58f, 0f))
    }

    // MARK: What a press opens

    @Test
    fun aPressedRowStaysUnderTheFinger_whileAnotherLineClosesOverIt() {
        assertEquals(-20f, TailHold.shift(was = TailEdges(100f, 148f), now = TailEdges(80f, 148f - 20f), under = 0f, room = 500f))
    }

    @Test
    fun thePageGoesUpWithALineThatOpensOutOfSight_noFurtherThanItGrew_norPastTheRowsOwnHead() {
        val was = TailEdges(100f, 148f)
        assertEquals(12f, TailHold.shift(was, TailEdges(100f, 160f), under = 40f, room = 500f))
        assertEquals(5f, TailHold.shift(was, TailEdges(100f, 160f), under = 5f, room = 500f))
        assertEquals(3f, TailHold.shift(was, TailEdges(100f, 160f), under = 40f, room = 3f))
        assertEquals(0f, TailHold.shift(was, TailEdges(100f, 160f), under = -10f, room = 500f), "all of it is in sight")
    }
}
