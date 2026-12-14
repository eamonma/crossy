// The play's one position as a controller, on the Metronome clock ([Player]): a frame carries both
// captions of a pair and lights both rows, a busy finish rests in the half it was read in, a play
// built again keeps its captions, and the transport's rules (play from the top on the finished board,
// a pause that glides forward and never back, the held board's 2x). Twin of the player tests in
// apps/ios Tests/CrossyUITests/EndgamePairTests.swift. Synthetic rooms only.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.close
import crossy.store.endgame.ClockRooms.runs
import crossy.store.endgame.ClockRooms.synthetic
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlayerTests {
    private val pair = synthetic(372, 3.0, picksAt = listOf(150, 154))
    private val busyFinish = synthetic(372, 3.0, picksAt = listOf(369))

    private fun player(b: ClockRooms.Built) = Player(b.log, b.rows).also { it.layout(b.centres) }

    @Test
    fun aPairsFrameCarriesBothCaptions_andLightsBothRows_andAChangeOfSpeedKeepsThem() {
        val p = player(pair)
        val runs = runs(pair, p.timeline)
        p.play(0.0)
        val t = runs[1].at + 0.5
        val f = p.frame(t)
        assertEquals(runs[1].row, f.caption?.row)
        assertEquals(runs[0].row, f.partner?.row)
        assertEquals(runs[0].row, f.litAlso)
        assertEquals(runs[1].row, f.lit)
        p.choose(2.0, t)
        val g = p.frame(t)
        assertEquals(runs[0].row, g.partner?.row)
        close(f.partner!!.age, g.partner!!.age)
        assertEquals(f.partner?.slot, g.partner?.slot)
        assertEquals(f.caption?.slot, g.caption?.slot)
        val h = p.frame(t + (runs[0].read - f.partner!!.age) + 0.05)
        assertEquals(-1, h.litAlso, "past the partner's read its squares go out")
    }

    @Test
    fun aloneAFrameHasNoPartner_andTheCaptionTakesTheTopHalf() {
        val b = synthetic(372, 3.0, picksAt = listOf(150))
        val p = player(b)
        val run = runs(b, p.timeline)[0]
        p.play(0.0)
        val f = p.frame(run.at + 0.5)
        assertEquals(run.row, f.caption?.row)
        assertNull(f.partner)
        assertEquals(-1, f.litAlso)
        assertEquals(0, f.caption?.slot)
    }

    @Test
    fun aBusyFinishRestsInItsOwnHalf() {
        val p = player(busyFinish)
        val finish = p.timeline.captions.last()
        val slot = p.timeline.slots.last()
        assertEquals(1, slot, "beside the run, the other half")
        p.play(0.0)
        val end = p.timeline.total
        p.settle(end + 0.01)
        val rest = p.frame(end + 1)
        assertEquals(finish.row, rest.caption?.row)
        assertEquals(slot, rest.caption?.slot)
        assertNull(rest.partner)
        assertFalse(rest.playing)
        assertTrue(p.atRestOnFinish(end + 1))
    }

    @Test
    fun aHeldBoardPlaysAtTwiceTheChosenSpeed_neverPastFour() {
        val p = player(pair)
        p.play(0.0)
        p.boost(true, 1.0)
        close(2.0, p.rate)
        p.boost(false, 2.0)
        close(1.0, p.rate)
        p.choose(3.0, 2.0)
        p.boost(true, 2.0)
        close(4.0, p.rate)
    }

    @Test
    fun aPlayBuiltAgainMidPair_keepsBothCaptionsAgesAndHalves() {
        val p = player(pair)
        val runs = runs(pair, p.timeline)
        p.play(0.0)
        val t = runs[1].at + 0.7
        val before = p.frame(t)
        val again = player(pair)
        again.resume(p, t)
        val f = again.frame(t)
        assertTrue(f.playing)
        close(before.pos, f.pos)
        assertEquals(before.caption?.row, f.caption?.row)
        close(before.caption!!.age, f.caption!!.age)
        assertEquals(before.caption?.slot, f.caption?.slot)
        assertEquals(before.partner?.row, f.partner?.row)
        close(before.partner!!.age, f.partner!!.age)
        assertEquals(before.partner?.slot, f.partner?.slot)
        val later = t + 1.3
        assertEquals(p.frame(later).litAlso, again.frame(later).litAlso)
        assertEquals(p.frame(later).lit, again.frame(later).lit)
    }

    @Test
    fun playFromTheFinishedBoardStartsAtTheTop() {
        val p = player(pair)
        assertTrue(p.atRestOnFinish(0.0), "a finished room opens at rest on the finished board")
        p.play(0.0)
        close(0.0, p.frame(0.0).playSecond)
        close(0.0, p.frame(0.0).pos)
    }

    @Test
    fun aPauseGlidesTheLogForwardOntoTheRowInFlight_neverBack() {
        val p = player(pair)
        p.play(0.0)
        val t = 9.37
        val f = p.frame(t)
        p.pause(t)
        assertFalse(p.isPlaying)
        var last = f.pos
        var at = t
        while (at < t + 1) {
            val g = p.frame(at)
            assertTrue(g.pos >= last - 1e-9, "the board never goes back at $at")
            assertTrue(g.y >= f.y - 1e-9, "the log never goes back at $at")
            last = g.pos
            at += 0.01
        }
        p.settle(t + 1)
        val rest = p.frame(t + 1)
        val row = rowNearest(pair.centres, rest.y)
        close(pair.centres[row], rest.y)
        close(p.positions[row], rest.pos)
    }

    @Test
    fun underAFingerTheBoardIsTheScrub_andTakingHoldMovesNothing() {
        val p = player(pair)
        p.play(0.0)
        val t = 12.0
        val f = p.frame(t)
        p.beginDrag(t)
        val g = p.frame(t)
        close(f.pos, g.pos, 1e-6)
        assertTrue(g.instant)
        p.drag(-30.0)
        assertTrue(p.frame(t).pos > g.pos)
    }
}
