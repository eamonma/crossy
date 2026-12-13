// The play's clock, Metronome (ENDGAME-SURFACE.md section 7.1): one keystroke rate a play held
// between a floor and a ceiling, a long gap as one stamped beat, captions read in wall seconds, a
// third caption's wait as the one automatic stop, rows that arrive in a glide, and a change of speed
// that goes on from the same position without cutting a read short. Twin of apps/ios
// Tests/CrossyUITests/EndgameClockTests.swift. Synthetic rooms and the endgame fixtures only.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.close
import crossy.store.endgame.ClockRooms.lands
import crossy.store.endgame.ClockRooms.room
import crossy.store.endgame.ClockRooms.runs
import crossy.store.endgame.ClockRooms.slot
import crossy.store.endgame.ClockRooms.stride
import crossy.store.endgame.ClockRooms.synthetic
import crossy.store.endgame.ClockRooms.timeline
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.pow

class ClockTests {
    private val n = ClockRooms.n
    private val rooms = EndgameRooms.keys

    // ---- The numbers ---------------------------------------------------------------------------

    @Test
    fun theNumbersAreTheSpecsSectionSevenOne() {
        assertEquals(8.0, n.keyRate)
        assertEquals(12.0, n.floor)
        assertEquals(75.0, n.ceil)
        assertEquals(0.3, n.start)
        assertEquals(45.0, n.gap)
        assertEquals(0.4, n.beat)
        assertEquals(0.1, n.beatShare)
        assertEquals(0.18, n.rowGlide)
        assertEquals(2.8, n.readRate)
        assertEquals(2.0, n.lightMin)
        assertEquals(0.22, n.arrive)
        assertEquals(0.3, n.fade)
        assertEquals(1.2, n.stamp)
        assertEquals(0.12, n.press)
        assertEquals(0.75, n.openStep)
        assertEquals(6, n.ritKeys)
        assertEquals(0.5, n.ritStep)
        assertEquals(1.0, n.endMin)
        assertEquals(0.5, n.holdCap)
    }

    // ---- The opening (owner ruling 2026-12-13: one row, the first keystroke) -------------------

    @Test
    fun theOpeningIsOneCaption_landingWithTheFirstKeystroke() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val first = tl.captions[0]
            assertEquals("opening", slot(b, first.row), key)
            assertEquals(1.0, first.pos, "$key: the opening lands with the first keystroke")
            close(n.start, first.at, message = key)
            assertEquals(1, tl.captions.count { slot(b, it.row) == "opening" }, key)
        }
    }

    @Test
    fun theOpeningReadsUnderAMovingBoard_aCaptionDueDuringItsReadPairsWithIt() {
        val b = synthetic(372, 3.0, picksAt = listOf(3), text = "Ana and Bo placed twelve squares in a run of a minute and then stopped.")
        val tl = timeline(b)
        val first = tl.captions[0]
        val run = runs(b, tl)[0]
        assertEquals(4.0, run.pos)
        close(tl.uFirst(4.0), run.at)
        assertTrue(run.at < first.at + first.light)
        assertTrue(tl.holds.isEmpty())
        val l = lands(tl, 5)
        for (k in 1 until 5) close(tl.step, l[k] - l[k - 1])
    }

    // ---- The end (device review 2026-12-13: "the ending was extremely abrupt") ----------------

    @Test
    fun theEndIsARitardando_theLastKeystrokesSlowToRitStep() {
        val tl = timeline(synthetic(372, 3.0))
        val l = lands(tl, 372)
        val rises = (1 until l.size).map { l[it] - l[it - 1] }
        val k = n.ritKeys
        for (rise in rises.dropLast(k)) close(tl.step, rise)
        val tail = rises.takeLast(k)
        for (i in 1 until k) assertTrue(tail[i] > tail[i - 1], "ritardando keystroke $i")
        assertTrue(tail[0] > tl.step)
        close(n.ritStep, tail[k - 1])
        val long = timeline(synthetic(1871, 5.0))
        val ll = lands(long, 1871)
        close(n.ritStep, ll[1870] - ll[1869])
        close(long.step, ll[1863] - ll[1862])
    }

    @Test
    fun theFinishedBoardHolds_litUnderTheFinish_untilTheCaptionsUpHaveBeenRead() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val finish = tl.captions.last()
            val landed = tl.uFirst(b.log.count.toDouble())
            close(landed, tl.landed, message = key)
            close(landed, finish.at, message = "$key: the finish lands with the last letter")
            val beside = tl.captions.dropLast(1).lastOrNull()?.let { it.at + it.light + n.fade } ?: 0.0
            close(maxOf(landed + maxOf(finish.read, n.endMin), beside), tl.total, message = key)
            for (u in stride(landed, tl.total, 0.05)) {
                close(b.log.count.toDouble(), tl.pos(u), message = key)
                assertEquals(finish.row, tl.lit(u), "$key at $u")
            }
            assertEquals(finish.row, tl.caption(tl.total)?.row, key)
        }
    }

    @Test
    fun withNothingBeingRead_theFinishedBoardStillHoldsEndMin() {
        val b = synthetic(372, 3.0)
        val rows = b.rows.filter { (it as? LogRow.Pick)?.pick?.pick?.slot != "finish" }
        val tl = Timeline(rows, b.log, n, 1.0)
        close(tl.landed + n.endMin, tl.total)
        val fast = Timeline(rows, b.log, n, 2.0)
        close(n.endMin, fast.wall(fast.total - fast.landed), message = "in wall seconds")
    }

    @Test
    fun playEndsOnceTheFinishHasBeenRead_withTheFinishUp() {
        val b = synthetic(372, 3.0)
        val tl = timeline(b)
        val finish = tl.captions.last()
        close(tl.uFirst(372.0), tl.landed)
        close(tl.landed + finish.read, tl.total)
        close(372.0, tl.pos(tl.total))
        assertEquals("finish", slot(b, tl.caption(tl.total)!!.row))
        val k = n.ritKeys.toDouble()
        val slowing = (1..n.ritKeys).sumOf { j -> (n.ritStep - 1.0 / 8) * (j / k).pow(2) }
        close(0.3 + 371.0 / 8 + slowing, tl.landed)
    }

    // ---- One rate ------------------------------------------------------------------------------

    @Test
    fun everyKeystrokeTakesTheSameStep_atTheTargetRate_theFirstAfterStart() {
        val tl = timeline(synthetic(372, 3.0))
        val l = lands(tl, 372)
        close(n.start, l[0])
        close(372.0 / 8, tl.keyPlay)
        close(1.0 / 8, tl.step)
        assertTrue(tl.beats.isEmpty())
        assertTrue(tl.holds.isEmpty())
        for (k in 1 until l.size - n.ritKeys) close(1.0 / 8, l[k] - l[k - 1], message = "keystroke ${k + 1}")
    }

    @Test
    fun aShortSolveIsHeldToTheFloor_aLongOneToTheCeiling() {
        val short = timeline(synthetic(41, 1.0))
        close(12.0, short.keyPlay)
        close(12.0 / 41, short.step)
        val s = lands(short, 41)
        close(12.0 / 41, s[1] - s[0])
        val long = timeline(synthetic(1871, 5.0))
        close(75.0, long.keyPlay)
        val l = lands(long, 1871)
        close(75.0 / 1871, l[100] - l[99])
        close(1.0 / 8, timeline(synthetic(96, 1.0)).step)
        close(1.0 / 8, timeline(synthetic(600, 1.0)).step)
    }

    // ---- Beats and stamps ----------------------------------------------------------------------

    @Test
    fun aGapOfGapOrMoreIsOneBeat_stampedWithItsLength() {
        val tl = timeline(synthetic(372, 3.0, gapEvery = 100, gapSeconds = 50.0))
        assertEquals(3, tl.beats.size)
        val l = lands(tl, 372)
        for (beat in tl.beats) {
            val k = beat.pos.toInt()
            close(n.beat, l[k - 1] - l[k - 2])
            close(53.0, beat.seconds)
            close(l[k - 2], beat.u0)
            close(l[k - 1], beat.u1)
            close(53.0, tl.stamp(beat.u0 + 0.01)?.seconds ?: 0.0)
            close(0.5, tl.stamp(beat.u0 + 0.5)?.age ?: 0.0)
            assertNotNull(tl.stamp(beat.u0 + n.stamp - 0.01))
            assertNull(tl.stamp(beat.u0 + n.stamp + 0.01))
        }
        assertNull(tl.stamp(1.0))
    }

    @Test
    fun aGapJustUnderTheThresholdIsAnOrdinaryStep() {
        assertTrue(timeline(synthetic(372, 3.0, gapEvery = 100, gapSeconds = 41.9)).beats.isEmpty())
        assertEquals(3, timeline(synthetic(372, 3.0, gapEvery = 100, gapSeconds = 42.0)).beats.size)
    }

    @Test
    fun beatsTogetherKeepToTheirShare_everyOneShrinkingByTheSameFactor() {
        val tl = timeline(synthetic(1871, 5.0, gapEvery = 30, gapSeconds = 400.0))
        assertEquals(62, tl.beats.size)
        val each = n.beatShare * tl.keyPlay / 62
        for (beat in tl.beats) close(maxOf(tl.step, each), beat.u1 - beat.u0)
        val extra = tl.beats.sumOf { it.u1 - it.u0 }
        assertTrue(extra <= n.beatShare * tl.keyPlay + 1e-9)
        val few = timeline(synthetic(1871, 5.0, gapEvery = 600, gapSeconds = 400.0))
        assertEquals(3, few.beats.size)
        for (beat in few.beats) close(n.beat, beat.u1 - beat.u0)
    }

    // ---- Captions ------------------------------------------------------------------------------

    @Test
    fun captionsAppearOnTheFrameTheirPositionIsReached_andLightTheirSquaresForTheirReadTime() {
        val b = synthetic(372, 3.0, picksAt = listOf(150))
        val tl = timeline(b)
        val run = runs(b, tl)[0]
        assertEquals(151.0, run.pos)
        close(tl.uFirst(151.0), run.at)
        assertNull(tl.caption(run.at - 0.01), "the opening has faded by then")
        assertEquals(run.row, tl.caption(run.at)?.row)
        close(0.0, tl.caption(run.at)!!.age)
        val words = wordsIn((b.rows[run.row] as LogRow.Pick).pick.text).toDouble()
        close(maxOf(2.0, words / 2.8), run.read)
        assertEquals(run.row, tl.lit(run.at + 0.01))
        assertEquals(run.row, tl.lit(run.at + run.read - 0.01))
        assertEquals(-1, tl.lit(run.at + run.read + 0.01))
        assertTrue(tl.pos(run.at + 1) > tl.pos(run.at) + 5, "the board keeps moving under it")
    }

    @Test
    fun theReadTimeIsTheLongerOfTwoSecondsAndItsWordsOverTheRate() {
        close(2.0, Clock.readTime("Ana put it in.", n))
        close(12 / 2.8, Clock.readTime("one two three four five six seven eight nine ten eleven twelve", n))
        close(8 / 2.8, Clock.readTime("  one\ttwo  three four five six seven \n eight   ", n))
        close(2.0, Clock.readTime("one two three four five", n))
    }

    @Test
    fun captionsFadeAfterReading_overFade_andTheRoomStaysEmptyUntilTheNext() {
        val b = synthetic(372, 3.0, picksAt = listOf(150))
        val tl = timeline(b)
        val run = runs(b, tl)[0]
        close(1.0, tl.caption(run.at + run.read - 0.01)?.opacity ?: 0.0)
        assertEquals(-1, tl.lit(run.at + run.read + 0.01), "the outline goes as it fades")
        val half = tl.caption(run.at + run.read + n.fade / 2)
        assertEquals(run.row, half?.row)
        close(0.5, half?.opacity ?: 0.0, 1e-6)
        assertNull(tl.caption(run.at + run.read + n.fade + 0.01))
        assertNull(tl.caption(run.at + run.read + 5))
    }

    @Test
    fun theLastCaptionNeverFades_andIsUpOnTheFramePlayEnds() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val last = tl.captions.last()
            assertEquals("finish", slot(b, last.row), key)
            assertEquals(b.rows.indexOfLast { it is LogRow.Pick }, last.row, key)
            assertEquals(last.row, tl.caption(tl.total)?.row, key)
            close(1.0, tl.caption(last.at + last.read + 60)?.opacity ?: 0.0, message = key)
        }
    }

    /** Up alone or beside another, a caption is up for its read time and the fade and no longer. It
     *  is up for less only when a third takes its place (A's rule, the read cut short). */
    @Test
    fun noCaptionIsUpLongerThanItsReadTimeAndTheFade_inAnyRoom() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val up = HashMap<Int, Double>()
            val step = 1.0 / 240
            var u = 0.0
            while (u <= tl.total) {
                for (c in listOfNotNull(tl.caption(u), tl.partner(u))) up[c.row] = (up[c.row] ?: 0.0) + step
                u += step
            }
            tl.captions.dropLast(1).forEachIndexed { i, c ->
                assertTrue((up[c.row] ?: 0.0) <= c.read + n.fade + 2 * step, "$key row ${c.row}")
                val third = if (i + 2 < tl.captions.size) tl.captions[i + 2].at - c.at else Double.POSITIVE_INFINITY
                assertTrue((up[c.row] ?: 0.0) >= minOf(c.read, third) - 2 * step, "$key row ${c.row}")
            }
        }
    }

    // ---- Collision: a third caption, the one automatic stop ------------------------------------

    @Test
    fun aThirdHoldsPlayOnTheKeystrokeBefore_thenItsOwnLandsWithIt() {
        val b = synthetic(372, 3.0, picksAt = listOf(150, 152, 154))
        val tl = timeline(b)
        val runs = runs(b, tl)
        assertEquals(3, runs.size)
        assertEquals(1, tl.holds.size)
        val hold = tl.holds[0]
        assertEquals(runs[2].row, hold.row)
        close(154.0, tl.pos(hold.u0))
        close(154.0, tl.pos(hold.u1))
        close(154.0, tl.pos((hold.u0 + hold.u1) / 2))
        close(runs[2].at, tl.uFirst(155.0))
        assertEquals(runs[1].row, tl.lit(runs[2].at - 0.01))
        assertEquals(runs[2].row, tl.lit(runs[2].at + 0.01))
    }

    @Test
    fun aCollisionIsTheOnlyStillStretch_inEveryRoom() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val step = 1.0 / 240
            val most = maxOf(tl.step, n.beat, n.start, n.openStep, n.ritStep) + 3 * step
            var start = 0.0
            var index = b.log.indexAt(tl.pos(0.0))
            var u = step
            var collisions = 0.0
            while (u <= tl.landed + step) {
                val now = b.log.indexAt(tl.pos(u))
                if (now != index || u > tl.landed) {
                    val held = tl.holds.sumOf { maxOf(0.0, minOf(u, it.u1) - maxOf(start, it.u0)) }
                    collisions += held
                    assertTrue(u - start - held <= most, "$key: still from $start to $u")
                    start = u
                    index = now
                }
                u += step
            }
            close(tl.holds.sumOf { it.u1 - it.u0 }, collisions, 1e-6, key)
        }
    }

    // ---- Positions and the row glide -----------------------------------------------------------

    @Test
    fun eachRowSitsWhereItsMomentFalls_inOrder() {
        for (key in rooms) {
            val b = room(key)
            val at = Clock.positions(b.rows, b.log)
            assertEquals(b.rows.size, at.size)
            assertEquals(b.log.count.toDouble(), at.last(), key)
            for (i in 1 until at.size) assertTrue(at[i] >= at[i - 1], key)
            b.rows.forEachIndexed { i, row ->
                val before = b.log.indexAt(at[maxOf(0, i - 1)])
                when (row) {
                    is LogRow.Word -> assertEquals(
                        maxOf(b.log.landedBy(b.log.events[row.event].atSeconds), before), b.log.indexAt(at[i]), "$key row $i",
                    )
                    is LogRow.Pick -> assertEquals(
                        maxOf(b.log.landedBy(row.pick.pick.atSeconds), before), b.log.indexAt(at[i]), "$key row $i",
                    )
                    is LogRow.End -> Unit
                }
            }
        }
    }

    @Test
    fun rowsArriveInOneGlideOfRowGlide_endingOnTheFrameTheBoardReachesThem() {
        for (key in rooms) {
            val b = room(key)
            val tl = timeline(b)
            val feed = Feed(tl, b.centres, n.rowGlide)
            var c = 0
            tl.arrivals.forEachIndexed { i, a ->
                assertTrue(tl.pos(a) >= tl.positions[i] - 1e-9, "$key row $i")
                if (b.rows[i] is LogRow.Pick) {
                    close(tl.captions[c].at, a, message = "$key row $i")
                    c += 1
                }
                if (i + 1 < tl.arrivals.size && tl.arrivals[i + 1] - a >= n.rowGlide) {
                    close(b.centres[i], feed.y(a), 1e-6, "$key row $i")
                }
            }
            var u = 0.0
            while (u < tl.total) {
                val moving = tl.arrivals.any { u + 0.004 > it - n.rowGlide - 1e-9 && u < it + 1e-9 }
                if (!moving) close(feed.y(u), feed.y(u + 0.004), message = "$key at $u")
                u += 0.05
            }
            for (i in 1 until tl.arrivals.size) assertTrue(tl.arrivals[i - 1] <= tl.arrivals[i], "$key row $i")
        }
    }

    @Test
    fun theRowGlideIsEaseOut() {
        val glide = Feed.Glide(2.0, 2.18, 100.0, 144.0)
        for (k in 0..10) {
            val x = k / 10.0
            close(Clock.easeOut(x), (Feed.eval(glide, 2 + 0.18 * x) - 100) / 44)
        }
    }

    // ---- Speed ---------------------------------------------------------------------------------

    @Test
    fun speedScalesKeystrokesBeatsAndGlides_notTheReadTime() {
        val b = synthetic(372, 3.0, gapEvery = 100, gapSeconds = 50.0, picksAt = listOf(150))
        val one = timeline(b)
        for (s in listOf(0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0)) {
            val tl = timeline(b, s)
            val span = one.uFirst(100.0) - one.uFirst(50.0)
            close(span, tl.uFirst(100.0) - tl.uFirst(50.0))
            close(span / s, tl.wall(tl.uFirst(100.0) - tl.uFirst(50.0)))
            close(one.beats[0].u1 - one.beats[0].u0, tl.beats[0].u1 - tl.beats[0].u0)
            val run = runs(b, tl)[0]
            close(runs(b, one)[0].read, run.read)
            var up = 0.0
            var u = run.at
            while (tl.caption(u)?.row == run.row) {
                up += 1.0 / 480
                u += 1.0 / 480
            }
            close(run.read + n.fade, tl.wall(up), 0.01, "at ${s}x")
            close(0.5, tl.caption(run.at + 0.5 * s)?.age ?: 0.0)
            val beat = tl.beats[0]
            assertNotNull(tl.stamp(beat.u0 + (n.stamp - 0.01) * s))
            assertNull(tl.stamp(beat.u0 + (n.stamp + 0.01) * s))
        }
    }

    @Test
    fun moreSpeedMovesCollisions_sinceReadingDoesNotSpeedUp() {
        val b = synthetic(372, 3.0, picksAt = listOf(150, 174), text = "Ana placed it.")
        assertEquals(0, timeline(b).collisions.size)
        assertEquals(listOf(true), timeline(b, 2.0).collisions.map { it.paired })
        assertEquals(0, timeline(b, 0.5).collisions.size)
        val c = synthetic(372, 3.0, picksAt = listOf(150, 174, 180), text = "Ana placed it.")
        assertTrue(timeline(c).collisions.all { it.paired })
        assertTrue(timeline(c, 2.0).collisions.any { !it.paired })
    }

    // ---- Resume: the same position on a new clock ----------------------------------------------

    @Test
    fun resumedAtTheSameSpeed_thePlayGoesOnExactlyAsItWould() {
        for (key in rooms + listOf("collide", "three", "busy")) {
            val b = when (key) {
                "collide" -> synthetic(372, 3.0, gapEvery = 100, gapSeconds = 50.0, picksAt = listOf(150, 154, 154))
                "three" -> synthetic(372, 3.0, picksAt = listOf(150, 152, 154))
                "busy" -> synthetic(372, 3.0, picksAt = listOf(369))
                else -> room(key)
            }
            val tl = timeline(b)
            var u = 0.137
            while (u < tl.total) {
                val next = Timeline(b.rows, b.log, n, 1.0, tl.state(u))
                close(tl.pos(u), next.pos(next.resumedAt), message = "$key at $u")
                close(tl.total - u, next.total - next.resumedAt, 1e-6, "$key at $u")
                for (d in listOf(0.0, 0.05, 0.4, 1.3, 2.9, 6.1)) {
                    if (u + d > tl.total) continue
                    val v = next.resumedAt + d
                    val at = "$key at $u + $d"
                    close(tl.pos(u + d), next.pos(v), 1e-6, at)
                    assertEquals(tl.caption(u + d)?.row, next.caption(v)?.row, at)
                    close(tl.caption(u + d)?.age ?: -1.0, next.caption(v)?.age ?: -1.0, 1e-6, at)
                    assertEquals(tl.lit(u + d), next.lit(v), at)
                    assertEquals(tl.caption(u + d)?.slot, next.caption(v)?.slot, at)
                    assertEquals(tl.partner(u + d)?.row, next.partner(v)?.row, at)
                    close(tl.partner(u + d)?.age ?: -1.0, next.partner(v)?.age ?: -1.0, 1e-6, at)
                    assertEquals(tl.partner(u + d)?.slot, next.partner(v)?.slot, at)
                    assertEquals(tl.litRows(u + d), next.litRows(v), at)
                    assertEquals(tl.stamp(u + d)?.seconds, next.stamp(v)?.seconds, at)
                }
                u += if (key == "big") 4.1 else 0.9
            }
        }
    }

    @Test
    fun aChangeOfSpeedKeepsTheCaptionsReadClockInWallSeconds() {
        val b = synthetic(372, 3.0, picksAt = listOf(150))
        val one = timeline(b)
        val run = runs(b, one)[0]
        val state = one.state(run.at + 1)
        close(1.0, state.caption?.age ?: 0.0)
        val two = Timeline(b.rows, b.log, n, 2.0, state)
        close(one.pos(run.at + 1), two.pos(two.resumedAt))
        close(1.0, two.caption(two.resumedAt)?.age ?: 0.0)
        val left = run.read - 1
        assertEquals(run.row, two.lit(two.resumedAt + (left - 0.01) * 2))
        assertEquals(-1, two.lit(two.resumedAt + (left + 0.01) * 2))
        val fast = timeline(b, 2.0)
        val at2 = runs(b, fast)[0].at
        val held = fast.state(at2 + 1.5 * 2)
        close(1.5, held.caption?.age ?: 0.0)
        val back = Timeline(b.rows, b.log, n, 1.0, held)
        close(1.5, back.caption(back.resumedAt)?.age ?: 0.0)
        close(1.0, back.caption(back.resumedAt)?.opacity ?: 0.0)
        assertEquals(run.row, back.lit(back.resumedAt + run.read - 1.5 - 0.01))
    }

    @Test
    fun resumedMidCollision_theBoardHoldsNoLongerThanWhatIsLeftOfTheCap() {
        val b = synthetic(372, 3.0, picksAt = listOf(150, 152, 154))
        val one = timeline(b)
        val hold = one.holds[0]
        val mid = (hold.u0 + hold.u1) / 2
        val state = one.state(mid)
        close(one.wall(mid - hold.u0), state.held)
        for (s in listOf(0.5, 1.0, 2.0, 4.0)) {
            val next = Timeline(b.rows, b.log, n, s, state)
            close(154.0, next.pos(next.resumedAt))
            val third = runs(b, next)[2]
            val held = next.holds.filter { it.u1 > next.resumedAt + 1e-9 }
            assertEquals(1, held.size, "at ${s}x")
            close(154.0, next.pos(held[0].u1), 1e-6)
            assertTrue(next.wall(held[0].u1 - held[0].u0) + state.held <= n.holdCap + 1e-9, "at ${s}x")
            close(155.0, next.pos(third.at), 1e-6)
            close(third.at, next.uFirst(155.0))
        }
    }

    @Test
    fun aCaptionThatHasGoneStaysGone_whateverItsNewReadTime() {
        val b = synthetic(372, 3.0, picksAt = listOf(150))
        val tl = timeline(b)
        val run = runs(b, tl)[0]
        val state = tl.state(run.at + run.read + n.fade + 0.5)
        assertEquals(true, state.caption?.gone)
        val next = Timeline(b.rows, b.log, n.copy(readRate = n.readRate / 4), 1.0, state)
        assertNull(next.caption(next.resumedAt))
        assertEquals(-1, next.lit(next.resumedAt))
        assertTrue(next.pos(next.resumedAt + 1) > next.pos(next.resumedAt) + 5, "nothing holds")
        assertEquals(false, tl.state(run.at + 1).caption?.gone)
    }
}
