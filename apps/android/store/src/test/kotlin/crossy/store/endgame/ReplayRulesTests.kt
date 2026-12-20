// The replay's honest rules on Android (ENDGAME-SURFACE.md section 2.8; twin of iOS
// EndgameReplayRulesTests): a moment plays only when play crosses its start going forward; the last
// stretch belongs to the finish, which holds END_HOLD and waits for nothing; a moment stands its
// line's reading time, one at a time, each read whole; and the board never slows for a moment.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.close
import crossy.store.endgame.ClockRooms.stride
import crossy.store.endgame.ClockRooms.synthetic
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ReplayRulesTests {
    private val n = ClockNumbers.ANDROID

    private fun built(picksAt: List<Int>, text: String = "Ana and Bo placed twelve squares.") =
        synthetic(372, 3.0, picksAt = picksAt, text = text)

    private fun row(b: ClockRooms.Built, at: Int, slot: String = "run"): Int = b.rows.indexOfFirst {
        it is LogRow.Pick && it.pick.pick.slot == slot && it.pick.pick.atSeconds == b.log.events[at].atSeconds
    }

    // ---- Rewind -----------------------------------------------------------------------------------

    @Test
    fun playFromAfterAMomentsStartShowsNothingForIt() {
        val b = built(listOf(150))
        val run = row(b, 150)
        val tl = Timeline(b.rows, b.log, n, from = 152.0)
        assertFalse(tl.captions.any { it.row == run })
        for (u in stride(tl.uFirst(152.0), tl.total, 0.05)) {
            assertNotEquals(run, tl.caption(u)?.row, "at $u")
            assertNotEquals(run, tl.lit(u), "at $u")
        }
    }

    @Test
    fun playFromExactlyAMomentsStartShowsNothingForIt() {
        val b = built(listOf(150))
        assertFalse(Timeline(b.rows, b.log, n, from = 151.0).captions.any { it.row == row(b, 150) })
    }

    @Test
    fun playFromBeforeAMomentCrossesIt_soItPlays() {
        val b = built(listOf(150))
        val tl = Timeline(b.rows, b.log, n, from = 140.0)
        val run = tl.captions.first { it.row == row(b, 150) }
        close(tl.uFirst(151.0), run.at)
        assertFalse(tl.captions.any { (b.rows[it.row] as LogRow.Pick).pick.pick.slot == "opening" }, "the opening has long passed")
    }

    @Test
    fun aPlayBuiltAgainKeepsItsStart_andNeverBringsAPassedMomentBack() {
        val b = built(listOf(150, 250))
        val tl = Timeline(b.rows, b.log, n, from = 152.0)
        val next = Timeline(b.rows, b.log, n, speed = 2.0, resume = tl.state(tl.uFirst(200.0)))
        assertFalse(next.captions.any { it.row == row(b, 150) })
        assertTrue(next.captions.any { it.row == row(b, 250) })
    }

    @Test
    fun aPlayBuiltAgainMidMoment_keepsItUp_withItsAge() {
        val b = built(listOf(150))
        val tl = Timeline(b.rows, b.log, n)
        val run = tl.captions.first { it.row == row(b, 150) }
        val next = Timeline(b.rows, b.log, n, speed = 2.0, resume = tl.state(run.at + 1))
        val up = next.caption(next.resumedAt)
        assertEquals(run.row, up?.row)
        close(1.0, up!!.age, 1e-6, "in wall seconds")
        close(run.read, next.captions.first { it.row == run.row }.read)
    }

    @Test
    fun playAtRestAfterAMoment_neverShowsIt() {
        val b = built(listOf(150))
        val p = Player(b.log, b.rows).also { it.layout(b.centres) }
        val run = row(b, 150)
        val after = b.rows.indexOfFirst { it is LogRow.Word && it.t > b.log.events[150].atSeconds }
        p.land(after)
        p.pressToggle(10.0)
        for (t in stride(10.0, 70.0, 1.0 / 30)) {
            val f = p.frame(t)
            if (f.finished) break
            assertNotEquals(run, f.caption?.row, "at $t")
            assertNotEquals(run, f.lit, "at $t")
        }
    }

    @Test
    fun playAtRestOnAMomentsRowReplaysItFromItsLeadIn() {
        val b = built(listOf(150))
        val p = Player(b.log, b.rows).also { it.layout(b.centres) }
        val run = row(b, 150)
        p.land(run)
        p.pressToggle(10.0)
        val lead = b.log.toPosition((b.rows[run] as LogRow.Pick).pick.pick.playFromSeconds)
        close(lead, p.frame(10.0).pos, 1e-6, "from just before its start")
        assertTrue(lead < 151)
        var t = 10.0
        while (t < 40 && p.frame(t).caption?.row != run) t += 1.0 / 60
        assertEquals(run, p.frame(t).caption?.row, "it plays as play crosses it")
    }

    // ---- The end belongs to the finish ------------------------------------------------------------

    @Test
    fun noMomentButTheFinishStandsInTheLast12KeystrokesOrTheLast4Seconds() {
        val b = built(listOf(200, 300, 330, 365))
        for (speed in listOf(0.5, 1.0, 2.0)) {
            val tl = Timeline(b.rows, b.log, n, speed)
            val zone = minOf(tl.uFirst((b.log.count - 12).toDouble()), tl.landed - n.zone * speed)
            close(zone, tl.endZone, message = "speed $speed")
            for (c in tl.captions) {
                if ((b.rows[c.row] as LogRow.Pick).pick.pick.slot == "finish") continue
                assertTrue(c.at + c.light <= zone + 1e-9, "speed $speed row ${c.row}")
            }
        }
        val shown = Timeline(b.rows, b.log, n).captions.map { it.row }.toSet()
        assertTrue(row(b, 200) in shown)
        assertTrue(row(b, 300) in shown)
        assertFalse(row(b, 330) in shown, "opens before the zone but cannot finish before it")
        assertFalse(row(b, 365) in shown, "opens in it")
        assertTrue(row(b, 371, "finish") in shown)
        assertEquals(6, b.rows.count { it is LogRow.Pick }, "a moment kept out of the play keeps its row")
    }

    @Test
    fun theFinishedBoardHoldsEndHoldForTheFinishAlone() {
        val long = "Ana and Bo placed twelve squares in a run of a minute and then wrote it all over again."
        val b = built(listOf(360, 368), long)
        for (speed in listOf(0.5, 1.0, 2.0)) {
            val tl = Timeline(b.rows, b.log, n, speed)
            close(n.endHold, tl.wall(tl.total - tl.landed), message = "speed $speed")
            val finish = row(b, 371, "finish")
            for (u in stride(tl.landed, tl.total, 0.05)) assertEquals(finish, tl.caption(u)?.row, "at $u")
        }
        assertEquals(2.5, n.endHold)
    }

    @Test
    fun everyRoomsFinishedBoardHoldsEndHold_andNoOtherLineReachesTheEndZone() {
        for (key in EndgameRooms.keys) {
            val b = ClockRooms.room(key)
            val tl = Timeline(b.rows, b.log, n)
            close(n.endHold, tl.wall(tl.total - tl.landed), message = key)
            for (c in tl.captions) {
                val pick = (b.rows[c.row] as LogRow.Pick).pick
                if (pick.pick.slot == "finish" || Clock.isToGo(pick)) continue
                assertTrue(c.at + c.light <= tl.endZone + 1e-9, "$key row ${c.row}")
            }
        }
    }

    // ---- How long a moment stands -----------------------------------------------------------------

    @Test
    fun aMomentStandsItsLinesReadingTime_andAStretchToldLiveStandsThroughItAndResolve() {
        close(2.0, Clock.standTime(2.0, null, n).first)
        assertFalse(Clock.standTime(2.0, null, n).second)
        close(2.0, Clock.standTime(2.0, 0.1, n).first, message = "never under its reading time")
        assertTrue(Clock.standTime(2.0, 0.1, n).second)
        close(3.2, Clock.standTime(1.6, 2.0, n).first, message = "its play and RESOLVE")
        assertTrue(Clock.standTime(1.6, 2.0, n).second)
        close(1.6, Clock.standTime(1.6, 3.5, n).first, message = "too long to tell live: told at its end")
        assertFalse(Clock.standTime(1.6, 3.5, n).second)
        val short = built(listOf(150), "Two.")
        val long = built(listOf(150), "Ana and Bo placed twelve squares in a run of a minute and wrote it over twice.")
        close(1.6, Timeline(short.rows, short.log, n).captions.first { it.row == row(short, 150) }.read)
        close(4.5, Timeline(long.rows, long.log, n).captions.first { it.row == row(long, 150) }.read)
    }

    @Test
    fun inEveryRoom_aLineStandsBetweenStandMinAndStandMax_aToldSilenceThroughItsRestAndResolve() {
        assertEquals(1.6, n.standMin)
        assertEquals(4.5, n.standMax)
        val most = maxOf(n.standMax, n.quietBeat + n.resolve)
        for (key in EndgameRooms.keys) {
            val b = ClockRooms.room(key)
            val tl = Timeline(b.rows, b.log, n)
            for (c in tl.captions) {
                assertTrue(c.read >= n.standMin - 1e-9, "$key row ${c.row}")
                assertTrue(c.read <= most + 1e-9, "$key row ${c.row}")
            }
        }
    }

    @Test
    fun inEveryRoom_noMomentStopsOrSlowsTheBoard() {
        // Between two keystrokes landing there is at most a step, a beat, a told silence's rest,
        // START or the ritardando's RIT_STEP.
        for (key in EndgameRooms.keys) {
            val b = ClockRooms.room(key)
            val tl = Timeline(b.rows, b.log, n)
            val most = maxOf(tl.step, n.beat, n.quietBeat, n.start, n.ritStep) + 1e-9
            val lands = ClockRooms.lands(tl, b.log.count)
            assertTrue(lands[0] <= most, key)
            for (k in 1 until lands.size) assertTrue(lands[k] - lands[k - 1] <= most, "$key keystroke ${k + 1}")
            assertTrue(tl.holds.isEmpty(), key)
        }
    }

    @Test
    fun oneAtATime_eachReadWhole_theNextPastWaitMostIsNotTold_andTheBoardNeverSlows() {
        val b = built(listOf(150, 151))
        val tl = Timeline(b.rows, b.log, n)
        val first = tl.captions.first { it.row == row(b, 150) }
        close(Clock.readTime("Ana and Bo placed twelve squares.", n), first.read, 1e-9, "read whole")
        assertTrue(tl.captions.none { it.row == row(b, 151) }, "it would wait past WAIT_MOST: not told")
        for (u in stride(0.0, tl.total, 0.05)) assertEquals(null, tl.partner(u), "never two at once")
        assertTrue(tl.holds.isEmpty(), "the board never holds")
        val plain = Timeline(built(emptyList()).rows, built(emptyList()).log, n)
        close(plain.landed, tl.landed, 1e-9, "the board keeps its pace")
    }
}
