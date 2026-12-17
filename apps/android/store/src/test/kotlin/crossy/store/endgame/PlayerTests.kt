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
