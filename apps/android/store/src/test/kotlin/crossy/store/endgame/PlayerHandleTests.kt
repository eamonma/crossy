// The player's one door for code that drives it ([PlayerHandle]) and the touches a person's gestures
// report ([Touch]). A call through the handle moves the player and reports its row and state, never
// a touch, so a follower moving the player never reads as the person moving it. Each gesture of the
// open endgame reports exactly one touch, its row and state where the player is after it. Synthetic
// rooms only.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.synthetic
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlayerHandleTests {
    private val pair = synthetic(372, 3.0, picksAt = listOf(150, 154))

    /** A player laid out like the tests' log, a handle on it with a clock the test turns, and every
     *  event the handle's subscribers hear. */
    private inner class Rig {
        var now = 0.0
        val player = Player(pair.log, pair.rows).also { it.layout(pair.centres) }
        val handle = PlayerHandle(player) { now }
        val heard = ArrayList<PlayerEvent>()
        val cancel = handle.subscribe { heard += it }
        val touches: List<Touch> get() = heard.filterIsInstance<Touch>()
        val moves: List<PlayerEvent.Moved> get() = heard.filterIsInstance<PlayerEvent.Moved>()
        val stops: List<Int> get() = pair.rows.indices.filter { pair.rows[it] !is LogRow.Word }
    }

    // ---- The handle: it moves the player and never reports a touch ------------------------------

    @Test
    fun aSeekThroughTheHandleReportsNoTouch() {
        val r = Rig()
        r.handle.seek(r.stops[1], glide = false)
        r.handle.seek(r.stops[2], glide = true)
        r.now = 5.0
        r.player.tick(r.now)
        r.player.settle(r.now)
        r.player.tick(r.now)
        assertTrue(r.touches.isEmpty(), "a seek is never the person's: ${r.touches}")
        assertEquals(r.stops[2], r.handle.row)
    }

    @Test
    fun aPlayThroughTheHandleReportsNoTouch() {
        val r = Rig()
        r.handle.play()
        r.now = 3.0
        r.player.tick(r.now)
        assertTrue(r.touches.isEmpty(), "a play is never the person's: ${r.touches}")
        assertEquals(PlayState.PLAYING, r.handle.state)
    }

    @Test
    fun aPauseThroughTheHandleReportsNoTouch() {
        val r = Rig()
        r.handle.play()
        r.now = 9.37
        r.handle.pause()
        r.now = 11.0
        r.player.tick(r.now)
        r.player.settle(r.now)
        r.player.tick(r.now)
        assertTrue(r.touches.isEmpty(), "a pause is never the person's: ${r.touches}")
        assertEquals(PlayState.PAUSED, r.handle.state)
    }

    @Test
    fun aSeekLandsAtOnceOrGlidesThere_keepingThePlayState() {
        val r = Rig()
        val a = r.stops[1]
        r.handle.seek(a, glide = false)
        assertEquals(a, r.handle.row)
        assertEquals(PlayState.PAUSED, r.handle.state)
        assertTrue(r.player.motion is Player.Motion.Still, "landed at once")

        r.handle.play()
        r.now = 1.0
        val b = r.stops[2]
        r.handle.seek(b, glide = false)
        assertEquals(PlayState.PLAYING, r.handle.state, "a seek keeps play running")
        assertTrue(r.player.isPlaying)
        assertEquals(b, r.handle.row)

        r.now = 2.0
        val c = r.stops[1]
        r.handle.seek(c, glide = true)
        assertEquals(c, r.handle.row, "a glide counts as its row at once, as a step does")
        assertEquals(PlayState.PLAYING, r.handle.state, "a glide while playing plays on when it lands")
        assertTrue(r.player.motion is Player.Motion.Gliding)
        r.now = 3.0
        r.player.settle(r.now)
        assertTrue(r.player.isPlaying, "landed, it plays on from the row")
        ClockRooms.close(r.player.timeline.arrivals[c], r.player.frame(r.now).playSecond, 1e-6)
    }

    @Test
    fun aSeekToTheEndRowStopsPlayAtRest() {
        val r = Rig()
        r.handle.seek(r.stops[1], glide = false)
        r.handle.play()
        r.now = 1.0
        r.handle.seek(r.player.endRow, glide = false)
        assertEquals(PlayState.PAUSED, r.handle.state)
        assertTrue(r.player.atRestOnFinish(r.now))

        r.handle.seek(r.stops[1], glide = false)
        r.handle.play()
        r.now = 2.0
        r.handle.seek(r.player.endRow, glide = true)
        assertEquals(PlayState.PAUSED, r.handle.state)
        r.now = 3.0
        r.player.settle(r.now)
        assertFalse(r.player.isPlaying)
        assertTrue(r.player.atRestOnFinish(r.now))
    }

    @Test
    fun aPauseThroughTheHandleStopsAGlideThatWouldPlay_andPlayWhilePlayingChangesNothing() {
        val r = Rig()
        r.handle.seek(r.stops[1], glide = false)
        r.handle.play()
        r.now = 1.0
        val before = r.player.frame(r.now)
        r.handle.play()
        ClockRooms.close(before.playSecond, r.player.frame(r.now).playSecond, 1e-9, "a second play")
        r.handle.seek(r.stops[2], glide = true)
        r.handle.pause()
        assertEquals(PlayState.PAUSED, r.handle.state)
        assertEquals(r.stops[2], r.handle.row, "the glide goes on to its row")
        r.now = 2.0
        r.player.settle(r.now)
        assertFalse(r.player.isPlaying)
        assertEquals(r.stops[2], r.handle.row)
    }

    @Test
    fun theRowIsAnIndexIntoTheLogsRows_thePlayersCurrentRow() {
        val r = Rig()
        assertEquals(r.player.endRow, r.handle.row, "a finished room opens on the end row")
        r.handle.play()
        for (t in listOf(0.5, 4.0, 20.0, 41.0)) {
            r.now = t
            assertEquals(r.player.currentRow(t), r.handle.row)
        }
    }

    // ---- Row and state: reported as they change -----------------------------------------------

    @Test
    fun playReportsEachRowItPasses_notEveryFrame() {
        val r = Rig()
        r.handle.play()
        r.heard.clear()
        var t = 0.0
        val seen = ArrayList<Int>()
        while (t < 30.0) {
            r.now = t
            r.player.tick(t)
            seen += r.handle.row
            t += 1.0 / 60
        }
        val changes = seen.zipWithNext().count { (a, b) -> a != b }
        assertTrue(changes > 3, "play passed rows: $changes")
        assertEquals(changes, r.moves.size, "one report a change of row, none between")
        assertEquals(seen.last(), r.moves.last().row)
        assertTrue(r.moves.all { it.state == PlayState.PLAYING })
    }

    @Test
    fun aChangeOfStateIsReported_andACancelledSubscriberHearsNothing() {
        val r = Rig()
        r.handle.play()
        assertEquals(PlayerEvent.Moved(r.handle.row, PlayState.PLAYING), r.moves.last())
        r.cancel()
        r.heard.clear()
        r.now = 5.0
        r.handle.pause()
        r.player.tick(r.now)
        assertTrue(r.heard.isEmpty())
    }

    // ---- The person's gestures: exactly one touch each -----------------------------------------

    @Test
    fun playAndPauseArePresses_withTheStateAfter() {
        val r = Rig()
        r.player.pressToggle(0.0)
        assertEquals(listOf<Touch>(Touch.Press(r.handle.row, PlayState.PLAYING)), r.touches)
        r.now = 9.37
        r.player.pressToggle(r.now)
        assertEquals(2, r.touches.size)
        assertEquals(Touch.Press(r.handle.row, PlayState.PAUSED), r.touches[1])
    }

    @Test
    fun aStepIsAPress_whetherItTravelsOrLands() {
        val r = Rig()
        val first = r.player.pressStep(1, 0.0, travel = true)
        assertEquals(listOf<Touch>(Touch.Press(first, PlayState.PAUSED)), r.touches)
        r.player.settle(1.0)
        val second = r.player.pressStep(1, 1.0, travel = false)
        assertEquals(Touch.Press(second, PlayState.PAUSED), r.touches[1])
        assertEquals(2, r.touches.size)
    }

    @Test
    fun aDragScrubsOncePerRowItCrosses_thenReleasesOnce() {
        val r = Rig()
        val end = r.player.endRow
        val at = r.player.centres.last()
        r.player.beginDrag(0.0)
        r.player.dragTo(at - 10.0)
        assertTrue(r.touches.isEmpty(), "still on the end row: no scrub")
        r.player.dragTo(at - 30.0)
        r.player.dragTo(at - 35.0)
        r.player.dragTo(at - 100.0)
        r.player.dragTo(at - 101.0)
        assertEquals(listOf<Touch>(Touch.Scrub(end - 1), Touch.Scrub(end - 2)), r.touches)
        r.player.letGo(end - 2, 0.5)
        assertEquals(3, r.touches.size)
        assertEquals(Touch.Release(end - 2, PlayState.PAUSED), r.touches.last())
        assertEquals(end - 2, r.handle.row)
    }

    @Test
    fun aThrowHasSaidItsRow_soTheRowsItCrossesSayNothing_andItLandsThere() {
        val r = Rig()
        val end = r.player.endRow
        r.player.beginDrag(0.0)
        r.player.letGo(0, 0.5)
        val said = r.touches.size
        for (row in end downTo 0) r.player.dragTo(r.player.centres[row])
        assertEquals(said, r.touches.size)
        assertEquals(0, r.player.currentRow(0.6), "a step counts from where it is going")
        assertTrue(!r.player.atRestOnFinish(0.6))
        r.player.landed(0.7)
        assertEquals(Player.Motion.Still, r.player.motion)
        assertEquals(r.player.centres[0], r.player.y)
        assertEquals(said, r.touches.size)
    }

    @Test
    fun aThrowCaughtInFlightGoesOnFromWhereItIs() {
        val r = Rig()
        r.player.beginDrag(0.0)
        r.player.letGo(0, 0.5)
        val here = r.player.centres.last() - 60.0
        r.player.dragTo(here)
        r.player.beginDrag(0.6)
        assertEquals(here, r.player.y)
        assertEquals(Player.Motion.Dragging, r.player.motion)
        r.player.landed(0.7)
        assertEquals(r.player.centres[rowNearest(r.player.centres, here)], r.player.y)
    }

    @Test
    fun aDragDuringPlay_releasesPaused() {
        val r = Rig()
        r.handle.play()
        r.player.beginDrag(12.0)
        r.player.dragTo(r.player.y + 200.0)
        r.player.letGo(rowNearest(r.player.centres, r.player.y), 12.5)
        val release = r.touches.last()
        assertTrue(release is Touch.Release)
        assertEquals(Touch.Release(r.handle.row, PlayState.PAUSED), release)
        assertEquals(r.touches.size - 1, r.touches.count { it is Touch.Scrub })
    }

    @Test
    fun aTapOnARowAndUpOrDownAndAMomentInTheListAreBrowses() {
        val r = Rig()
        val moment = r.stops[1]
        r.player.browse(moment, 0.0, travel = true)
        assertEquals(listOf<Touch>(Touch.Browse(moment)), r.touches)
        r.player.settle(1.0)
        r.player.browse(moment + 1, 1.0, travel = false)
        assertEquals(Touch.Browse(moment + 1), r.touches[1])
        assertEquals(2, r.touches.size)
        r.player.browse(r.player.rows.size, 1.0, travel = false)
        assertEquals(2, r.touches.size, "no row, no touch")
    }

    @Test
    fun aBrowseDuringPlayStopsIt_asATapOnARowDoes() {
        val r = Rig()
        r.handle.play()
        r.player.browse(r.stops[2], 3.0, travel = false)
        assertEquals(PlayState.PAUSED, r.handle.state)
        assertEquals(listOf<Touch>(Touch.Browse(r.stops[2])), r.touches)
    }

    @Test
    fun openingAWordPeeks_pausingPlayWithNoPress_andClosingItResumes() {
        val r = Rig()
        r.handle.play()
        r.now = 9.37
        r.player.openPeek(r.now)
        assertEquals(listOf<Touch>(Touch.PeekOpen), r.touches)
        assertFalse(r.player.isPlaying, "a word open pauses play")
        r.player.openPeek(r.now)
        assertEquals(1, r.touches.size, "a word already open: another word is the same peek")
        r.now = 11.0
        r.player.settle(r.now)
        r.player.closePeek(r.now)
        assertEquals(listOf(Touch.PeekOpen, Touch.PeekClose), r.touches)
        assertTrue(r.player.isPlaying, "closing the word plays on")
        r.player.closePeek(r.now)
        assertEquals(2, r.touches.size, "nothing open: no touch")
    }

    @Test
    fun aWordOpenedAtRestStaysAtRestWhenItCloses() {
        val r = Rig()
        r.player.openPeek(0.0)
        r.player.closePeek(1.0)
        assertFalse(r.player.isPlaying)
        assertEquals(listOf(Touch.PeekOpen, Touch.PeekClose), r.touches)
    }

    @Test
    fun speedAndAHeldBoardAreNoTouch() {
        val r = Rig()
        r.handle.play()
        r.player.choose(2.0, 1.0)
        r.player.boost(true, 2.0)
        r.player.boost(false, 3.0)
        assertTrue(r.touches.isEmpty())
    }

    @Test
    fun aPlayerBuiltAgainKeepsItsSubscribersAndAnOpenWord() {
        val r = Rig()
        r.handle.play()
        r.now = 9.37
        r.player.openPeek(r.now)
        val again = Player(pair.log, pair.rows).also { it.layout(pair.centres) }
        again.resume(r.player, r.now)
        again.closePeek(r.now + 1)
        assertEquals(listOf(Touch.PeekOpen, Touch.PeekClose), r.touches, "the subscriber hears the new player")
        assertTrue(again.isPlaying, "the word was opened during play")
    }
}
