// The play is one position: the board is read off where the log is drawn, by the function a scrub
// uses, so no smoothing can move one against the other (design/post-game/ENDGAME-SURFACE.md section
// 2.3). These hold that headlessly over the synthetic rooms, sampled at 240 Hz over every frame of a
// whole play, and hold Android's rule to the seven requirements every platform's pacing must meet
// (section 2.2). Twin of apps/web src/endgame/pace.test.ts, against Android's own numbers.

package crossy.store.endgame

import crossy.protocol.WirePick
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

private const val STEP = 1.0 / 240
private val P = PlayNumbers.ANDROID
private val H = P.smooth / 2

/** A log laid out like the real one: word rows 48 px tall, sentences 96. */
internal class Stage(key: String, rowSeconds: (WirePick) -> Double = ::pickRowSeconds) {
    val room = EndgameRooms.room(key)
    val log = PlayLog(room.keystrokes)
    val picks = renderPicks(room.picks, room::nameOf, PlainCatalog)
    val rows = logRows(log, room.keystrokes.rows, picks, room.words, rowSeconds)
    val schedule = buildSchedule(rows, log, P)
    val centres: DoubleArray = run {
        var top = 300.0
        DoubleArray(rows.size) { i ->
            val h = if (rows[i] is LogRow.Pick) 96.0 else 48.0
            val c = top + h / 2
            top += h
            c
        }
    }
    val track = buildTrack(schedule, centres, P.smooth, RUN_UP)

    fun draw(u: Double): Drawn = drawnAt(schedule, log, track, centres, u, RUN_UP)

    data class Sample(val u: Double, val d: Drawn)

    val samples: List<Sample> = buildList {
        var u = -0.5
        while (u <= schedule.total + 0.5) {
            add(Sample(u, draw(u)))
            u += STEP
        }
    }

    fun boardAt(y: Double, snap: Double = 0.0) = boardAt(schedule, log, centres, y, snap, RUN_UP)

    /** Pick rows with part of their lead-in on their own leg. */
    fun ownLeadIns(): List<Int> = rows.indices.filter { i ->
        rows[i] is LogRow.Pick && schedule.legs[i].phases.any { it.kind == Phase.Kind.REAL }
    }
}

private val rooms = HashMap<String, Stage>()
private fun room(key: String): Stage = rooms.getOrPut(key) { Stage(key) }

private fun realPhases(leg: Leg) = leg.phases.filter { it.kind == Phase.Kind.REAL }

private fun close(expected: Double, actual: Double, tolerance: Double = 1e-6, message: String = "") =
    assertTrue(abs(expected - actual) <= tolerance, "$message expected $expected, was $actual")

/** In motion the board is what a scrub shows at that place. The one exception is the instant the log
 *  starts to leave a pick it rested on, still on its centre: there it is the pick's moment. */
private fun expectReadOffLog(st: Stage, d: Drawn) {
    if (d.pos == st.boardAt(d.y)) return
    val (row, f) = locate(st.centres, d.y, RUN_UP)
    assertEquals(1.0, f)
    assertTrue(abs(st.centres[row] - d.y) < 1e-6)
    assertTrue(st.rows[row] is LogRow.Pick)
    assertEquals(st.schedule.at[row], d.pos)
}

class PaceTests {
    @Test
    fun theFixturesAreTheRoomsTheBriefAsksFor() {
        val big = room("big")
        assertEquals(21, big.room.puzzle.cols)
        assertTrue(big.log.count in 1501..2399)
        assertEquals(1, room("solo").room.members.size)
        assertTrue(room("sittings").rows.any { it is LogRow.Pick && it.pick.pick.kind == "break" })
        val seven = room("seven").rows.filterIsInstance<LogRow.Pick>()
        assertEquals(7, seven.size)
        assertEquals(7, seven.map { it.pick.pick.kind }.toSet().size)
        // Every fixture pick is one this build can say.
        for (key in EndgameRooms.keys) {
            val st = room(key)
            assertEquals(st.room.picks.size, st.rows.count { it is LogRow.Pick }, key)
        }
    }

    // ---- The log's path ----------------------------------------------------------------------

    @Test
    fun everyRowTakesTimeToArrive() {
        for (key in EndgameRooms.keys) for (leg in room(key).schedule.legs) assertTrue(leg.arrive > leg.start)
    }

    @Test
    fun thePathNeverRunsBackwardsNeverStepsAndRestsExactlyOnAPick() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            val legs = st.schedule.legs
            val fastest = legs.indices.maxOf { i ->
                val from = if (i == 0) st.centres[0] - RUN_UP else st.centres[i - 1]
                (st.centres[i] - from) / (legs[i].arrive - legs[i].start)
            }
            var least = Double.MAX_VALUE
            var most = -Double.MAX_VALUE
            for (k in 1 until st.samples.size) {
                val dy = st.samples[k].d.y - st.samples[k - 1].d.y
                least = minOf(least, dy)
                most = maxOf(most, dy)
            }
            assertTrue(least >= -1e-6, "$key ran backwards by $least")
            assertTrue(most <= fastest * STEP + 1e-6, "$key stepped $most")
            legs.forEachIndexed { i, leg ->
                if (leg.depart - leg.arrive < P.smooth) return@forEachIndexed
                for (u in listOf(leg.arrive + H, (leg.arrive + leg.depart) / 2, leg.depart - H)) {
                    assertEquals(i, st.track.rest(u))
                    close(st.centres[i], st.track.y(u))
                }
            }
            close(st.centres.last(), st.track.y(st.schedule.total + H))
        }
    }

    @Test
    fun thePathHasNoLagAtASteadySpeed() {
        val st = room("big")
        val legs = st.schedule.legs
        var checked = 0
        for (i in 2 until legs.size - 1) {
            val gaps = listOf(i - 1, i, i + 1).map { k ->
                Triple(st.centres[k] - st.centres[k - 1], legs[k].arrive - legs[k].start, legs[k].depart - legs[k].arrive)
            }
            val speed = gaps[1].first / gaps[1].second
            if (gaps.any { it.third > 0 || abs(it.first / it.second - speed) > 1e-6 }) continue
            val u = (legs[i].start + legs[i].arrive) / 2
            close((st.centres[i - 1] + st.centres[i]) / 2, st.track.y(u))
            checked += 1
        }
        assertTrue(checked > 20, "checked $checked")
    }

    // ---- The board and the log are one position ---------------------------------------------

    @Test
    fun aWordsLastLetterLandsAsItsRowsCentreReachesTheLine() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            var checked = 0
            st.rows.forEachIndexed { i, row ->
                if (row !is LogRow.Word) return@forEachIndexed
                val need = st.log.indexAt(st.schedule.at[i])
                var lo = -1.0
                var hi = st.schedule.total + 1
                repeat(60) {
                    val mid = (lo + hi) / 2
                    if (st.track.y(mid) >= st.centres[i]) hi = mid else lo = mid
                }
                assertTrue(st.log.indexAt(st.draw(hi - 1e-4).pos) < need, "$key row $i landed early")
                assertTrue(st.log.indexAt(st.draw(hi + 1e-4).pos) >= need, "$key row $i landed late")
                checked += 1
            }
            assertTrue(checked > 5)
        }
    }

    @Test
    fun aRowIsInFullInkOnTheFrameItsLastLetterLandsNotBefore() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            for ((_, d) in st.samples) {
                val inked = rowCrossed(st.centres, d.y)
                if (inked >= 0 && st.rows[inked] is LogRow.Word) {
                    assertTrue(st.log.indexAt(d.pos) >= st.log.indexAt(st.schedule.at[inked]))
                }
                val next = inked + 1
                if (next < st.rows.size && st.rows[next] is LogRow.Word) {
                    assertTrue(st.log.indexAt(d.pos) < maxOf(1, st.log.indexAt(st.schedule.at[next])))
                }
            }
        }
    }

    @Test
    fun theFirstSquareIsOnTheBoardWhileItsSentenceRestsOnTheLine() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            assertTrue(st.rows[0] is LogRow.Pick)
            val leg = st.schedule.legs[0]
            val need = st.log.indexAt(st.schedule.at[0])
            assertTrue(st.log.indexAt(st.draw(leg.arrive).pos) < need)
            assertEquals(need, st.log.indexAt(st.draw(leg.depart - H).pos))
        }
    }

    @Test
    fun inMotionTheBoardIsAFunctionOfTheDrawnLogAloneAtRestOfTheRowsOwnLeg() {
        var leadIns = 0
        for (key in EndgameRooms.keys) {
            val st = room(key)
            val own = st.ownLeadIns().toSet()
            leadIns += own.size
            val first = HashMap<Int, Double>()
            val last = HashMap<Int, Double>()
            var parted = 0
            for ((u, d) in st.samples) {
                // The schedule's own clock would not do: it parts from the drawn log at every change
                // of speed, which is what this rule is here to prevent.
                val byClock = sampleSchedule(st.schedule, st.log, u).pos
                if (st.log.indexAt(byClock) != st.log.indexAt(d.pos)) parted += 1
                if (d.rest < 0) {
                    expectReadOffLog(st, d)
                    continue
                }
                val whole = st.schedule.at[d.rest]
                if (d.rest !in own) {
                    assertEquals(whole, d.pos)
                    assertEquals(whole, st.boardAt(d.y, 1.5))
                } else {
                    close(st.centres[d.rest], d.y)
                    assertTrue(d.pos <= whole)
                    assertTrue(d.pos >= (last[d.rest] ?: 0.0))
                    first.putIfAbsent(d.rest, d.pos)
                    last[d.rest] = d.pos
                }
            }
            assertTrue(parted > 0, "$key: the schedule's clock never parted from the log")
            for (i in own) {
                val leg = st.schedule.legs[i]
                val approach = st.draw(leg.arrive + H - 1e-6).pos
                close(approach, st.draw(leg.arrive + H).pos)
                assertTrue(first.getValue(i) - approach >= 0)
                assertTrue(first.getValue(i) - approach < 0.5)
                assertEquals(st.schedule.at[i], last[i])
            }
        }
        assertTrue(leadIns > 0)
    }

    @Test
    fun aLogAHairPastAPicksCentreIsStillOnIt() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            for (i in st.ownLeadIns()) {
                val c = st.centres[i]
                val on = st.boardAt(c)
                assertTrue(on < st.schedule.at[i])
                assertEquals(on, st.boardAt(c + 1e-9))
                assertTrue(st.boardAt(c + 0.01) >= st.schedule.at[i])
            }
        }
    }

    @Test
    fun leavingAPickTheBoardIsNeverBehindThePicksMoment() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            for (i in st.ownLeadIns()) {
                val leg = st.schedule.legs[i]
                val whole = st.schedule.at[i]
                for (du in listOf(-1e-6, 0.0, 1e-9, 1e-6, 1e-3, H / 2, H)) {
                    assertTrue(st.draw(leg.depart - H + du).pos >= whole)
                }
                assertTrue(st.draw(leg.arrive + H / 2).pos < whole)
            }
        }
    }

    @Test
    fun aPicksLeadInOnItsOwnLegStartsOnceTheRowIsAtRest() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            for (i in st.ownLeadIns()) {
                val leg = st.schedule.legs[i]
                for (p in realPhases(leg)) assertTrue(p.u0 >= leg.arrive + H - 1e-9)
            }
        }
    }

    @Test
    fun theBoardNeverRunsBackwardsThroughAPlayAndEndsFinished() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            var before = -1.0
            for ((_, d) in st.samples) {
                assertTrue(d.pos >= before - 1e-9)
                before = d.pos
            }
            assertEquals(st.log.count.toDouble(), before)
        }
    }

    @Test
    fun aScrubNeverRunsTheBoardBackwardsAndARowAtRestShowsItsMoment() {
        for (key in listOf("four", "seven")) {
            val st = room(key)
            var before = -1.0
            var y = st.centres[0] - RUN_UP
            while (y <= st.centres.last()) {
                val pos = st.boardAt(y, 1.5)
                assertTrue(pos >= before)
                before = pos
                y += 0.5
            }
            st.centres.forEachIndexed { i, c ->
                assertEquals(Located(i, 1.0), locate(st.centres, c, RUN_UP))
                assertEquals(st.schedule.at[i], st.boardAt(c + 0.4, 1.5))
            }
        }
    }

    @Test
    fun playStartsFromWhereTheLogSits() {
        val st = room("four")
        st.centres.forEachIndexed { i, c ->
            assertEquals(st.schedule.legs[i].arrive, playSecondAt(st.schedule, st.centres, c, 1.5, RUN_UP))
        }
        val leg = st.schedule.legs[3]
        val mid = (st.centres[2] + st.centres[3]) / 2
        close((leg.start + leg.arrive) / 2, playSecondAt(st.schedule, st.centres, mid, 1.5, RUN_UP), 1e-9)
    }

    // ---- What any platform's pacing must do (ENDGAME-SURFACE.md section 2.2) ----------------

    @Test
    fun one_aLeadInPlaysAtTheSpeedItHappenedUpToACapThenSpeedsUpEvenly() {
        var capped = 0
        var plain = 0
        for (key in EndgameRooms.keys) {
            val st = room(key)
            for (row in st.rows) {
                if (row !is LogRow.Pick) continue
                val from = row.pick.pick.playFromSeconds
                val live = st.schedule.legs.flatMap { realPhases(it) }.filter {
                    it.a >= from - 1e-9 && it.b <= row.pick.pick.atSeconds + 1e-9 && it.b - it.a <= P.deadAir
                }
                if (live.isEmpty()) continue
                val real = live.sumOf { it.b - it.a }
                val played = live.sumOf { it.u1 - it.u0 }
                if (real <= P.leadCap) {
                    for (p in live) close(p.b - p.a, p.u1 - p.u0, 1e-9)
                    plain += 1
                } else {
                    close(P.leadCap, played)
                    val rate = played / real
                    for (p in live) close(rate, (p.u1 - p.u0) / (p.b - p.a))
                    capped += 1
                }
            }
        }
        assertTrue(plain > 0)
        assertTrue(capped > 0)
    }

    @Test
    fun two_aPickHoldsLongEnoughToReadItsSentenceAndNeverLessThanTheFloor() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            st.rows.forEachIndexed { i, row ->
                if (row !is LogRow.Pick) return@forEachIndexed
                val leg = st.schedule.legs[i]
                val hold = leg.depart - leg.arrive
                assertTrue(hold >= P.minHold - 1e-9)
                assertTrue(hold >= wordsIn(row.pick.text) / P.readRate - 1e-9)
                val lead = realPhases(leg)
                val played = if (lead.isNotEmpty()) lead.last().u1 else leg.arrive
                assertTrue(leg.depart - played >= P.tail - 1e-9)
            }
        }
    }

    @Test
    fun three_routineWordsPassQuicklyAndTheirTotalIsBounded() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            val approaches = st.rows.indices.flatMap { i ->
                if (st.rows[i] !is LogRow.Word) emptyList()
                else st.schedule.legs[i].phases.filter { it.kind == Phase.Kind.ORDER }.map { it.u1 - it.u0 }
            }
            val routine = approaches.filter { it < P.quietRun - 1e-9 }
            for (s in routine) assertTrue(s <= P.wordDwell + 1e-9)
            val words = st.rows.count { it is LogRow.Word }
            assertTrue(routine.sum() <= maxOf(P.routineBudget, P.dwellMin * words) + 1e-6)
        }
        val big = room("big")
        assertTrue(big.rows.count { it is LogRow.Word } * P.wordDwell > P.routineBudget)
    }

    @Test
    fun three_lettersLandInTypingOrder() {
        val st = room("four")
        var before = 0
        for ((_, d) in st.samples) {
            val index = st.log.indexAt(d.pos)
            assertTrue(index >= before)
            before = index
        }
    }

    @Test
    fun four_silenceIsRunThroughNeverWaitedOut() {
        for (key in listOf("four", "sittings")) {
            val st = room(key)
            val longestHold = st.schedule.legs.maxOf { it.depart - it.arrive }
            for (leg in st.schedule.legs) for (p in leg.phases) {
                if (p.kind == Phase.Kind.HOLD) continue
                assertTrue(p.u1 - p.u0 <= maxOf(P.leadCap, longestHold) + 1e-9)
                if (p.kind == Phase.Kind.REAL && p.b - p.a > 60) assertTrue(p.u1 - p.u0 <= P.quietRun + 1e-9)
            }
        }
        val quiet = room("four")
        val gap = quiet.rows.indices.first { it > 0 && quiet.rows[it].t - quiet.rows[it - 1].t >= P.quiet }
        val leg = quiet.schedule.legs[gap]
        assertTrue(leg.arrive - leg.start <= P.quietRun + P.leadCap + 1e-9)
    }

    @Test
    fun five_whatIsLitBelongsToTheRowUnderTheLine() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            var litFrames = 0
            for ((_, d) in st.samples) {
                val lit = litCells(if (d.rest < 0) null else st.rows[d.rest])
                if (d.rest < 0) {
                    assertEquals(emptyList<Int>(), lit)
                } else {
                    val row = st.rows[d.rest]
                    assertTrue(row !is LogRow.Word, "a word row rested during play")
                    if (row is LogRow.Pick) {
                        assertEquals(row.pick.pick.cells, lit)
                        close(st.centres[d.rest], d.y)
                        litFrames += 1
                    } else {
                        assertEquals(emptyList<Int>(), lit)
                    }
                }
            }
            assertTrue(litFrames > 0)
            st.rows.forEachIndexed { i, row ->
                if (row !is LogRow.Pick) return@forEachIndexed
                val leg = st.schedule.legs[i]
                assertEquals(i, st.track.rest(leg.arrive + H))
                assertEquals(i, st.track.rest(leg.depart - H))
                assertEquals(-1, st.track.rest(leg.arrive + H - 1e-6))
                assertNotEquals(i, st.track.rest(leg.depart - H + 1e-6))
                for (p in realPhases(leg)) {
                    assertEquals(i, st.track.rest(p.u0))
                    assertEquals(i, st.track.rest((p.u0 + p.u1) / 2))
                    assertEquals(i, st.track.rest(p.u1))
                }
            }
        }
    }

    @Test
    fun five_underAFingerTheSameFunctionLightsTheRowAtRest() {
        val st = room("seven")
        val word = st.rows.first { it is LogRow.Word } as LogRow.Word
        assertEquals(word.words.flatMap { it.cells }, litCells(word))
        assertEquals(emptyList<Int>(), litCells(st.rows.last()))
        assertEquals(emptyList<Int>(), litCells(null))
        val pick = st.rows.first { it is LogRow.Pick } as LogRow.Pick
        val vote = pick.copy(pick = pick.pick.copy(pick = pick.pick.pick.copy(cells = emptyList())))
        assertEquals(emptyList<Int>(), litCells(vote))
    }

    @Test
    fun six_aWholePlayLandsAroundAMinute() {
        for (key in EndgameRooms.keys) assertTrue(room(key).schedule.total < 100, key)
        for (key in listOf("four", "seven", "sittings")) {
            val total = room(key).schedule.total
            assertTrue(total > 30 && total < 90, "$key plays in $total")
        }
    }

    @Test
    fun seven_playStopsAtRestOnTheFinishedBoard() {
        for (key in EndgameRooms.keys) {
            val st = room(key)
            val end = st.draw(st.schedule.total + H)
            assertEquals(st.log.count.toDouble(), end.pos)
            close(st.centres.last(), end.y)
            assertEquals(st.log.placedAt(st.log.count), st.room.playable, key)
        }
    }

    // ---- Where a pick's row sits is one function, and pacing does not depend on it ---------

    @Test
    fun todayAPicksRowSitsAtItsMoment() {
        for (key in EndgameRooms.keys) for (row in room(key).rows) {
            if (row is LogRow.Pick) assertEquals(row.pick.pick.atSeconds, row.t)
        }
    }

    @Test
    fun satAtItsLeadInsStartTheWholeLeadInPlaysUnderTheRestingSentence() {
        val atLeadIn = { pick: WirePick -> pick.playFromSeconds }
        var moved = 0
        var withLeadIn = 0
        for (key in EndgameRooms.keys) {
            val st = Stage(key, atLeadIn)
            val today = room(key)
            assertEquals(today.rows.size, st.rows.size)
            if (st.rows.indices.any { st.rows[it]::class != today.rows[it]::class || st.rows[it].t != today.rows[it].t }) moved += 1
            var lastMoment = 0.0
            st.rows.forEachIndexed { i, row ->
                if (row !is LogRow.Pick) return@forEachIndexed
                val leg = st.schedule.legs[i]
                val at = row.pick.pick.atSeconds
                val playFrom = row.pick.pick.playFromSeconds
                assertEquals(playFrom, row.t)
                val from = maxOf(lastMoment, playFrom)
                lastMoment = at
                assertTrue(st.log.indexAt(st.draw(leg.arrive + H - 1e-6).pos) <= st.log.landedBy(from))
                assertEquals(st.schedule.at[i], st.draw(leg.depart - H).pos)
                assertEquals(st.log.landedBy(at), st.log.indexAt(st.schedule.at[i]))
                val own = realPhases(leg)
                if (at > from) {
                    withLeadIn += 1
                    close(from, own.first().a, 1e-9)
                    close(at, own.last().b, 1e-9)
                    for (p in own) {
                        assertEquals(i, st.track.rest(p.u0))
                        assertEquals(i, st.track.rest(p.u1))
                    }
                }
                for (k in 0 until i) for (p in realPhases(st.schedule.legs[k])) assertTrue(p.b <= from + 1e-9)
            }
        }
        assertTrue(moved > 0)
        assertTrue(withLeadIn > 0)
    }

    @Test
    fun satThereThePlayIsStillOnePositionRunsForwardAndEndsFinished() {
        val atLeadIn = { pick: WirePick -> pick.playFromSeconds }
        for (key in EndgameRooms.keys) {
            val st = Stage(key, atLeadIn)
            for (leg in st.schedule.legs) assertTrue(leg.arrive > leg.start)
            var before = -1.0
            for ((_, d) in st.samples) {
                assertTrue(d.pos >= before - 1e-9)
                before = d.pos
                if (d.rest < 0) expectReadOffLog(st, d) else assertTrue(st.rows[d.rest] !is LogRow.Word)
            }
            assertEquals(st.log.count.toDouble(), before)
            st.rows.forEachIndexed { i, row ->
                if (row !is LogRow.Pick) return@forEachIndexed
                val leg = st.schedule.legs[i]
                assertTrue(leg.depart - leg.arrive >= P.minHold - 1e-9)
                assertEquals(row.pick.pick.cells, litCells(st.rows[st.track.rest(leg.arrive + H)]))
            }
        }
    }

    @Test
    fun onlyWhatLandsAtAPicksVeryMomentWaitsForItsArrival() {
        val st = room("seven")
        val opening = st.schedule.legs[0]
        assertEquals(0, realPhases(opening).size)
        assertTrue(st.log.indexAt(opening.phases[0].b) < st.log.indexAt(st.schedule.at[0]))
        val i = st.rows.indices.first { st.rows[it] is LogRow.Pick && st.rows[it].t > 0 }
        val row = st.rows[i] as LogRow.Pick
        val between = row.pick.pick.atSeconds - 1e-3
        val vote = row.copy(
            t = between,
            pick = row.pick.copy(pick = row.pick.pick.copy(atSeconds = between, playFromSeconds = between, cells = emptyList())),
        )
        val rows = st.rows.toMutableList().also { it[i] = vote }
        val schedule = buildSchedule(rows, st.log, P)
        val approach = schedule.legs[i].phases[0]
        assertEquals(Phase.Kind.ORDER, approach.kind)
        assertEquals(st.log.indexAt(schedule.at[i]), st.log.indexAt(approach.b))
    }

    // ---- Controls ------------------------------------------------------------------------------

    @Test
    fun aTapDuringPlayEndsTheHoldOrJumpsToTheNextPicksArrival() {
        val st = room("seven")
        val picks = st.rows.indices.filter { st.rows[it] is LogRow.Pick }
        val second = st.schedule.legs[picks[1]]
        assertEquals(second.depart, skipAhead(st.schedule, st.rows, (second.arrive + second.depart) / 2))
        val third = st.schedule.legs[picks[2]]
        assertEquals(third.arrive, skipAhead(st.schedule, st.rows, second.depart + 0.01))
        val lastPick = st.schedule.legs[picks.last()]
        assertEquals(st.schedule.total, skipAhead(st.schedule, st.rows, lastPick.depart + 1e-6))
        var u = 0.0
        while (u < st.schedule.total) {
            assertTrue(skipAhead(st.schedule, st.rows, u) > u)
            u += 0.37
        }
    }

    @Test
    fun stepsFormARingThroughThePicksAndTheEndRow() {
        val st = room("seven")
        val picks = st.rows.indices.filter { st.rows[it] is LogRow.Pick }
        val end = st.rows.size - 1
        assertEquals(picks.first(), stepRow(st.rows, end, 1))
        assertEquals(picks.last(), stepRow(st.rows, end, -1))
        var at = end
        val seen = mutableListOf<Int>()
        repeat(picks.size + 1) {
            at = stepRow(st.rows, at, 1)
            seen += at
        }
        assertEquals(picks + end, seen)
        val between = picks[1] + 1
        assertTrue(st.rows[between] is LogRow.Word)
        assertEquals(picks[2], stepRow(st.rows, between, 1))
        assertEquals(picks[1], stepRow(st.rows, between, -1))
        assertEquals(end, stepRow(st.rows, picks[0], -1))
    }

    @Test
    fun theRowInFullInkIsNearestAtRestAndLastCrossedInPlay() {
        val centres = doubleArrayOf(100.0, 144.0, 236.0)
        assertEquals(0, rowNearest(centres, 120.0))
        assertEquals(1, rowNearest(centres, 123.0))
        assertEquals(-1, rowCrossed(centres, 99.0))
        assertEquals(0, rowCrossed(centres, 143.9))
        assertEquals(1, rowCrossed(centres, 144.0))
    }
}
