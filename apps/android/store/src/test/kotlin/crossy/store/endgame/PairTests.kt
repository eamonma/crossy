// Two captions at a time (ENDGAME-SURFACE.md section 7.1, owner ruling 2026-12-13: "b and a is
// good"). A caption due while one other is read appears beside it, on time: both rows lit, the board
// keeping pace. The caption room is two fixed halves and each caption keeps its half for its whole
// life. A third waits for the older of the two: the keystrokes between slow first, none past
// OPEN_STEP, the board holds at most HOLD_CAP, and the older read is cut by the rest. Twin of apps/ios
// Tests/CrossyUITests/EndgamePairTests.swift. Synthetic rooms and the endgame fixtures only.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.close
import crossy.store.endgame.ClockRooms.collision
import crossy.store.endgame.ClockRooms.rises
import crossy.store.endgame.ClockRooms.runs
import crossy.store.endgame.ClockRooms.stride
import crossy.store.endgame.ClockRooms.synthetic
import crossy.store.endgame.ClockRooms.timeline
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PairTests {
    private val n = ClockRooms.n

    /** Two runs four keystrokes apart, a read of about four seconds each: a collision mid-play. */
    private val pair = synthetic(372, 3.0, picksAt = listOf(150, 154))

    /** Three runs two keystrokes apart: more than two at a time. */
    private val three = synthetic(372, 3.0, picksAt = listOf(150, 152, 154))

    /** A run two keystrokes before the last: the finish arrives while it is read. */
    private val busyFinish = synthetic(372, 3.0, picksAt = listOf(369))

    @Test
    fun holdCapIsHalfASecond() {
        assertEquals(0.5, n.holdCap)
    }

    // ---- Two at a time -------------------------------------------------------------------------

    @Test
    fun aSecondCaptionAppearsBesideTheFirst_onTime_bothLit_theBoardKeepsPace() {
        val tl = timeline(pair)
        val runs = runs(pair, tl)
        close(tl.uFirst(runs[1].pos), runs[1].at)
        assertTrue(runs[1].at < runs[0].at + runs[0].light, "due while the first is read")
        for (rise in rises(tl, 156).subList(150, 154)) close(tl.step, rise)
        assertTrue(tl.holds.isEmpty())
        val u = runs[1].at + 0.5
        assertEquals(runs[1].row, tl.caption(u)?.row)
        assertEquals(runs[0].row, tl.partner(u)?.row)
        assertEquals(true, tl.partner(u)?.reading)
        assertEquals(setOf(runs[0].row, runs[1].row), tl.litRows(u).toSet())
        val c = collision(tl, runs[1].row)!!
        assertTrue(c.paired)
        assertEquals(0.0, c.held + c.slowed + c.cut)
        close(runs[0].at + runs[0].light - runs[1].at, c.wanted)
    }

    @Test
    fun thePartnerFadesAtTheEndOfItsOwnRead() {
        val tl = timeline(pair)
        val runs = runs(pair, tl)
        val end = runs[0].at + runs[0].light
        assertEquals(true, tl.partner(end - 0.01)?.reading)
        val fading = tl.partner(end + n.fade / 2)
        assertEquals(false, fading?.reading)
        close(0.5, fading?.opacity ?: 0.0, 1e-6)
        assertNull(tl.partner(end + n.fade + 0.01))
        assertEquals(listOf(runs[1].row), tl.litRows(end + 0.01))
        assertEquals(runs[1].row, tl.lit(end + 0.01))
    }

    @Test
    fun aThirdWaitsForTheOlder_slowingFirst_holdingAtMostTheCap_neverThreeUp() {
        val tl = timeline(three)
        val runs = runs(three, tl)
        assertEquals(3, runs.size)
        close(tl.uFirst(runs[1].pos), runs[1].at, message = "the second pairs")
        assertEquals(true, collision(tl, runs[1].row)?.paired)
        val c = collision(tl, runs[2].row)!!
        assertFalse(c.paired)
        assertTrue(c.slowed > 0)
        assertTrue(c.held <= n.holdCap + 1e-9)
        close(c.wanted, c.slowed + c.held + c.cut)
        close(runs[0].at + runs[0].light - c.cut, runs[2].at)
        for (rise in rises(tl, 156)) assertTrue(rise <= n.openStep + 1e-9)
        for (hold in tl.holds) assertTrue(hold.u1 - hold.u0 <= n.holdCap + 1e-9)
        for (u in stride(runs[0].at, runs[2].at + runs[2].light, 0.02)) assertTrue(tl.litRows(u).size <= 2, "at $u")
        val after = runs[2].at + 0.01
        assertEquals(runs[2].row, tl.caption(after)?.row)
        assertEquals(runs[1].row, tl.partner(after)?.row)
        assertFalse(runs[0].row in tl.litRows(after))
    }

    @Test
    fun aThirdTheKeystrokesCanCover_neverStops() {
        val b = synthetic(372, 3.0, picksAt = listOf(150, 152, 162), text = "Ana placed twelve squares.")
        val tl = timeline(b)
        val runs = runs(b, tl)
        val c = collision(tl, runs[2].row)!!
        assertFalse(c.paired)
        close(0.0, c.held)
        close(0.0, c.cut)
        close(c.wanted, c.slowed)
        assertTrue(tl.holds.isEmpty())
        close(runs[0].at + runs[0].light, runs[2].at)
    }

    @Test
    fun theCapIsWallSeconds() {
        for (s in listOf(0.5, 1.0, 2.0, 4.0)) {
            val tl = timeline(three, s)
            assertFalse(tl.holds.isEmpty(), "at ${s}x")
            for (hold in tl.holds) assertTrue(tl.wall(hold.u1 - hold.u0) <= n.holdCap + 1e-9, "at ${s}x")
        }
    }

    @Test
    fun threeOnOneKeystroke_theThirdHoldsJustAfterIt() {
        val b = synthetic(372, 3.0, picksAt = listOf(150, 150, 150))
        val tl = timeline(b)
        val runs = runs(b, tl)
        close(runs[0].at, runs[1].at)
        assertEquals(1, tl.holds.size)
        close(151.0, tl.pos(tl.holds[0].u0))
        close(151.0, tl.pos(tl.holds[0].u1))
        close(n.holdCap, tl.holds[0].u1 - tl.holds[0].u0)
        val c = collision(tl, runs[2].row)!!
        close(runs[0].at + runs[0].light - c.cut, runs[2].at)
    }

    // ---- The finish arriving mid-read ----------------------------------------------------------

    @Test
    fun aFinishArrivingMidReadPairs_andTheEndHoldsUntilBothHaveBeenRead() {
        val tl = timeline(busyFinish)
        val run = runs(busyFinish, tl)[0]
        val finish = tl.captions.last()
        close(tl.landed, finish.at, message = "the finish lands with the last letter")
        assertTrue(finish.at < run.at + run.light, "due while the run is read")
        assertEquals(true, collision(tl, finish.row)?.paired)
        assertTrue(tl.holds.isEmpty())
        val u = finish.at + 0.1
        assertEquals(finish.row, tl.caption(u)?.row)
        assertEquals(run.row, tl.partner(u)?.row)
        assertEquals(setOf(run.row, finish.row), tl.litRows(u).toSet())
        assertTrue(run.at + run.light > finish.at + finish.light, "the run reads longer")
        val end = maxOf(finish.at + finish.light, run.at + run.light + n.fade * tl.speed, tl.landed + n.endMin * tl.speed)
        close(end, tl.total)
        assertTrue((tl.partner(tl.total)?.opacity ?: 0.0) < 1e-6, "the older has gone")
        assertEquals(finish.row, tl.caption(tl.total)?.row)
        for (v in stride(tl.landed, tl.total, 0.05)) close(372.0, tl.pos(v))
    }

    // ---- Two fixed halves ----------------------------------------------------------------------

    @Test
    fun theCaptionRoomIsTwoFixedHalves() {
        assertEquals(10.0, CaptionRoom.SLOT_GAP)
        val half = 60 - CaptionRoom.SLOT_GAP / 2
        assertEquals(CaptionRoom.Slot(0.0, half), CaptionRoom.slot(0, 120.0))
        assertEquals(CaptionRoom.Slot(60 + CaptionRoom.SLOT_GAP / 2, half), CaptionRoom.slot(1, 120.0))
    }

    /** A caption is set at the largest step whose height fits its half, chosen before it is drawn,
     *  so it never shows clipped for a frame and then shrinks. Past the smallest it stays there. */
    @Test
    fun aCaptionTakesTheLargestStepThatFitsItsHalf() {
        assertEquals(0, CaptionRoom.fit(listOf(46.0, 42.0, 38.0), 50.0))
        assertEquals(1, CaptionRoom.fit(listOf(69.0, 63.0, 57.0), 64.0))
        assertEquals(2, CaptionRoom.fit(listOf(69.0, 63.0, 57.0), 60.0))
        assertEquals(2, CaptionRoom.fit(listOf(92.0, 84.0, 76.0), 60.0), "the smallest when none fits")
        assertEquals(0, CaptionRoom.fit(listOf(50.0, 42.0), 50.0), "exactly the half fits")
    }

    @Test
    fun aCaptionKeepsItsHalf_takingTheOneItsPartnerLeft() {
        val tl = timeline(three)
        assertEquals(tl.captions.size, tl.slots.size)
        for (i in tl.captions.indices) {
            val before = tl.captions.getOrNull(i - 1)
            val up = before?.let { tl.captions[i].at < it.at + it.light + n.fade * tl.speed - 1e-9 } ?: false
            assertEquals(if (up) 1 - tl.slots[i - 1] else 0, tl.slots[i], "caption $i")
        }
        val r = runs(three, tl).map { run -> tl.captions.indexOfFirst { it.row == run.row } }
        assertNotEquals(tl.slots[r[0]], tl.slots[r[1]], "a pair never shares a half")
        assertNotEquals(tl.slots[r[1]], tl.slots[r[2]], "a pair never shares a half")
        for (u in stride(0.0, tl.total, 0.05)) {
            val c = tl.caption(u) ?: continue
            val p = tl.partner(u) ?: continue
            assertNotEquals(c.slot, p.slot, "at $u")
            assertEquals(tl.slots[c.index], c.slot, "at $u")
            assertEquals(tl.slots[p.index], p.slot, "at $u")
        }
    }

    // ---- A play built again mid-pair -----------------------------------------------------------

    @Test
    fun resumedMidPair_bothAgesAndBothHalvesAreKept() {
        val one = timeline(pair)
        val runs = runs(pair, one)
        val u = runs[1].at + 0.7
        val state = one.state(u)
        val up = one.caption(u)!!
        val beside = one.partner(u)!!
        assertEquals(beside.index, state.partner?.index)
        close(beside.age, state.partner?.age ?: 0.0)
        for (s in listOf(0.5, 2.0, 4.0)) {
            val next = Timeline(pair.rows, pair.log, n, s, state)
            val v = next.resumedAt
            assertEquals(up.row, next.caption(v)?.row, "at ${s}x")
            close(up.age, next.caption(v)?.age ?: 0.0)
            assertEquals(up.slot, next.caption(v)?.slot, "at ${s}x")
            assertEquals(beside.row, next.partner(v)?.row, "at ${s}x")
            close(beside.age, next.partner(v)?.age ?: 0.0)
            assertEquals(beside.slot, next.partner(v)?.slot, "at ${s}x")
            val left = runs[0].read - beside.age
            assertEquals(true, next.partner(v + (left - 0.01) * s)?.reading, "at ${s}x")
            assertEquals(false, next.partner(v + (left + 0.01) * s)?.reading, "at ${s}x")
        }
    }

    @Test
    fun aPartnerThatHasGoneStaysGone() {
        val tl = timeline(pair)
        val runs = runs(pair, tl)
        val u = runs[0].at + runs[0].light + n.fade + 0.1
        assertTrue(u < runs[1].at + runs[1].light, "the newer still reads")
        val state = tl.state(u)
        assertEquals(true, state.partner?.gone)
        val next = Timeline(pair.rows, pair.log, n.copy(readRate = n.readRate / 4), 1.0, state)
        assertNull(next.partner(next.resumedAt))
        assertEquals(runs[1].row, next.caption(next.resumedAt)?.row)
    }

    @Test
    fun resumedMidHold_theBoardHoldsOnlyWhatIsLeftOfTheCap() {
        val tl = timeline(three)
        val hold = tl.holds.first()
        val u = (hold.u0 + hold.u1) / 2
        for (s in listOf(1.0, 2.0)) {
            val next = Timeline(three.rows, three.log, n, s, tl.state(u))
            val left = next.holds.filter { it.u1 > next.resumedAt + 1e-9 }.sumOf { next.wall(it.u1 - maxOf(it.u0, next.resumedAt)) }
            close(tl.wall(hold.u1 - u), left, message = "at ${s}x")
            if (s == 1.0) close(tl.total - u, next.total - next.resumedAt, 1e-6)
        }
    }

    // ---- The fixtures show it ------------------------------------------------------------------

    /** The lab plays the fixture rooms: between them, at the held board's 2x, a collision met as a
     *  pair, so a review sees two captions up at once. */
    @Test
    fun theFixturesShowAPair_atTwiceTheSpeed() {
        val paired = EndgameRooms.keys.filter { key ->
            timeline(ClockRooms.room(key), 2.0).collisions.any { it.paired }
        }
        assertTrue(paired.isNotEmpty(), "no fixture pairs two captions")
    }
}
