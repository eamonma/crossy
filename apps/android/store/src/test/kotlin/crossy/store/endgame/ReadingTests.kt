// Reading a moment's line (ENDGAME-SURFACE.md section 2.8, "Reading a line"; twin of iOS
// EndgameReadingTests): a line stands the time its words take, whatever its tier; it is never cut short
// of that; a line due while another is read waits a little or is not told; a silence rests the board
// for as long as its line takes to read, and its span lands early; a counted moment ticks up as it is
// told (rule 11); and ten to go is told inside the end zone. Synthetic rooms only.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireTier
import crossy.protocol.WireValue
import crossy.store.endgame.ClockRooms.close
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ReadingTests {
    private val n = ClockNumbers.ANDROID

    /** A pick on a synthetic log: at keystroke `k`, its line `words` words long. */
    private data class Spec(
        val k: Int,
        val words: Int = 4,
        val beat: Boolean = false,
        val kind: String = "run",
        /** A run told live over the squares of keystrokes `k - run + 1` to `k`. */
        val run: Int = 0,
    )

    private fun line(words: Int) = List(words) { "word" }.joinToString(" ")

    /** 372 keystrokes three solve seconds apart (a step of 0.125 s at 1x), `gaps` longer, with an
     *  opening, a finish and the picks of `specs`. */
    private fun room(specs: List<Spec>, count: Int = 372, gaps: Map<Int, Double> = emptyMap()): ClockRooms.Built {
        val events = ArrayList<EndgameKeystroke>()
        var t = 2.0
        for (k in 0 until count) {
            if (k > 0) t += gaps[k] ?: 3.0
            events += EndgameKeystroke(k, "a", "A", t, correct = true, first = true)
        }
        val log = PlayLog(KeystrokesResponse(t, events, emptyList()))
        fun pick(slot: String, kind: String, s: Spec): RenderedPick {
            val at = events[s.k].atSeconds
            val from = if (s.run > 0) events[s.k - s.run + 1].atSeconds - 1 else at
            val cells = if (s.run > 0) ((s.k - s.run + 1)..s.k).toList() else listOf(s.k)
            val wire = WirePick(slot, kind, at, from, cells, emptyList(), if (s.beat) WireTier.BEAT else WireTier.FULL)
            return RenderedPick(wire, emptyList(), line(s.words), emptyList())
        }
        val picks = buildList {
            add(pick("opening", "first-letter", Spec(0, words = 3, beat = true)))
            for (s in specs) add(pick(if (s.kind == "ten-to-go") "togo" else if (s.kind == "silence") "stall" else "run", s.kind, s))
            add(pick("finish", "last-square", Spec(count - 1, words = 6)))
        }
        val rows = logRows(log, emptyList(), picks, emptyMap())
        return ClockRooms.Built("reading", log, rows, DoubleArray(rows.size) { 22.0 + 44.0 * it })
    }

    private fun row(b: ClockRooms.Built, k: Int): Int = b.rows.indexOfFirst {
        it is LogRow.Pick && it.pick.pick.slot != "opening" && it.pick.pick.slot != "finish" &&
            it.pick.pick.atSeconds == b.log.events[k].atSeconds
    }

    private fun caption(b: ClockRooms.Built, tl: Timeline, k: Int): Caption? {
        val r = row(b, k)
        return tl.captions.firstOrNull { it.row == r }
    }

    private fun timeline(b: ClockRooms.Built, speed: Double = 1.0) = Timeline(b.rows, b.log, n, speed)

    // ---- A line stands its reading time ------------------------------------------------------

    @Test
    fun aLineNeedsReadLeadAndItsWordsAtReadRate_betweenStandMinAndStandMax() {
        assertEquals(0.5, n.readLead)
        assertEquals(2.8, n.readRate)
        assertEquals(1.6, n.standMin)
        assertEquals(4.5, n.standMax)
        assertEquals(3, wordsIn("Quiet for 2:43."))
        assertEquals(8, wordsIn("  Jules placed  the first square in 5 Across. "))
        close(1.6, Clock.readTime(3, n), message = "the floor")
        close(0.5 + 4 / 2.8, Clock.readTime(4, n))
        close(0.5 + 8 / 2.8, Clock.readTime(8, n))
        close(4.5, Clock.readTime(13, n), message = "the cap")
    }

    @Test
    fun aBeatStandsItsWordsTime_likeAnyLine_neverAFixedGlance() {
        val b = room(listOf(Spec(100, words = 8, beat = true), Spec(200, words = 8)))
        val tl = timeline(b)
        val beat = caption(b, tl, 100)!!
        val full = caption(b, tl, 200)!!
        close(0.5 + 8 / 2.8, beat.read)
        close(beat.read, full.read)
        val short = room(listOf(Spec(100, words = 3, beat = true)))
        close(1.6, caption(short, timeline(short), 100)!!.read)
    }

    @Test
    fun theStripsLineIsThePicksFirstSentence_asRendered() {
        val pick = WirePick(
            "stall", "silence", 10.0, 8.0, listOf(1),
            listOf(
                WireSentence("quiet.gap", mapOf("span" to WireValue.Duration(163.0))),
                WireSentence("quiet.next", mapOf("user" to WireValue.User("a"), "clue" to WireValue.Clue(ClueRef(5, Direction.ACROSS)))),
            ),
        )
        val told = renderPick(pick, { "Ana Maria" }, PlainCatalog)!!
        assertEquals("quiet.gap(span=2:43).", told.lead)
        assertTrue(wordsIn(told.text) > wordsIn(told.lead))
    }

    // ---- Crowding: never cut short, a short wait, or not told ---------------------------------

    @Test
    fun noLineIsCutShortOfItsReadingTime_andNoTwoAreUpAtOnce_atAnySpeed() {
        val crowded = room(
            listOf(100, 108, 118, 124, 150, 152, 154, 200, 216, 232, 248).mapIndexed { i, k ->
                Spec(k, words = 3 + (i * 2) % 7, beat = i % 3 != 0)
            },
        )
        val rooms = listOf(crowded) + EndgameRooms.keys.map { ClockRooms.room(it) }
        for (b in rooms) {
            for (speed in listOf(0.5, 1.0, 1.5, 2.0, 4.0)) {
                val tl = timeline(b, speed)
                tl.captions.forEachIndexed { i, c ->
                    val pick = (b.rows[c.row] as LogRow.Pick).pick
                    if (pick.pick.slot == "finish") return@forEachIndexed
                    val need = Clock.readTime(wordsIn(pick.lead), n)
                    assertTrue(tl.wall(c.light) >= need - 1e-6, "${b.key} at ${speed}x row ${c.row}")
                    if (i + 1 < tl.captions.size) {
                        assertTrue(c.at + c.light <= tl.captions[i + 1].at + 1e-6, "${b.key} at ${speed}x row ${c.row}")
                    }
                }
            }
        }
    }

    @Test
    fun aLineDueWhileAnotherIsReadWaitsForIt_atMostWaitMost_andTheBoardKeepsPace() {
        assertEquals(1.0, n.waitMost)
        // 8 words stand 3.36 s. The next is due 2.75 s in: it waits 0.6 s.
        val b = room(listOf(Spec(150, words = 8), Spec(172, words = 4)))
        val tl = timeline(b)
        val first = caption(b, tl, 150)!!
        val second = caption(b, tl, 172)!!
        close(tl.uFirst(151.0), first.at)
        close(first.read, first.light, message = "read whole")
        close(first.at + first.read, second.at)
        close(0.5 + 4 / 2.8, second.read)
        val lands = ClockRooms.lands(tl, 300)
        for (k in 2 until 300) close(tl.step, lands[k] - lands[k - 1], message = "$k")
    }

    @Test
    fun pastWaitMost_theLaterOfTwoOfATierIsNotTold_andKeepsItsRow() {
        // Due 1.25 s in: it would wait 2.1 s.
        val b = room(listOf(Spec(150, words = 8), Spec(160, words = 4)))
        val tl = timeline(b)
        assertNotNull(caption(b, tl, 150))
        assertNull(caption(b, tl, 160))
        assertEquals(4, b.rows.count { it is LogRow.Pick })
        val beats = room(listOf(Spec(150, words = 8, beat = true), Spec(160, words = 4, beat = true)))
        val bt = timeline(beats)
        assertNotNull(caption(beats, bt, 150))
        assertNull(caption(beats, bt, 160))
    }

    @Test
    fun aBeatGivesWayToAFullMoment_wholly_neverFlashedAndCut() {
        // The beat needs 3.36 s and a full moment is due 1.25 s in.
        val b = room(listOf(Spec(150, words = 8, beat = true), Spec(160, words = 4)))
        val tl = timeline(b)
        assertNull(caption(b, tl, 150), "a beat never delays a full moment")
        close(tl.uFirst(161.0), caption(b, tl, 160)!!.at)
        // With room to be read first, both are told.
        val apart = room(listOf(Spec(150, words = 8, beat = true), Spec(180, words = 4)))
        val at = timeline(apart)
        assertNotNull(caption(apart, at, 150))
        close(at.uFirst(181.0), caption(apart, at, 180)!!.at)
    }

    @Test
    fun aMomentToldLiveOpensPartway_toLetTheLineBeforeItBeRead() {
        // A run over keystrokes 160 to 185, told live; a 3-word beat lands ten keystrokes before.
        val b = room(listOf(Spec(150, words = 3, beat = true), Spec(185, words = 6, run = 26)))
        val tl = timeline(b)
        val beat = caption(b, tl, 150)!!
        val run = caption(b, tl, 185)!!
        close(1.6, beat.light, message = "the beat is read whole")
        assertTrue(run.live)
        close(beat.at + beat.light, run.at, message = "the run opens as the beat goes")
        assertTrue(run.open > 161, "partway into its stretch")
        close(tl.uFirst(186.0) + n.resolve, run.at + run.light, message = "and still goes RESOLVE after its event")
    }

    @Test
    fun aMomentToldLiveBehindALongLine_opensUpToWaitMostAfterItsEvent() {
        // An 8-word line stands 3.36 s. A run over keystrokes 155 to 170 is told live: due 0.6 s in,
        // its last square lands 2.5 s in. It opens as the line goes, 0.86 s after its event.
        val b = room(listOf(Spec(150, words = 8), Spec(170, words = 6, run = 16)))
        val tl = timeline(b)
        val first = caption(b, tl, 150)!!
        val run = caption(b, tl, 170)!!
        close(first.at + first.read, run.at)
        close(0.5 + 6 / 2.8, run.light)
        // One whose event ends sooner would open more than WAIT_MOST after it: not told.
        val late = room(listOf(Spec(150, words = 8), Spec(166, words = 6, run = 12)))
        assertNull(caption(late, timeline(late), 166))
    }

    @Test
    fun readingDoesNotSpeedUp_soFasterPlayTellsFewerLines_eachWhole() {
        val b = room(listOf(Spec(100, words = 8, beat = true), Spec(130, words = 6, beat = true)))
        val slow = timeline(b, 1.0)
        assertNotNull(caption(b, slow, 100))
        assertNotNull(caption(b, slow, 130))
        // At 4x the second is due 0.94 s into a 3.36 s read: past WAIT_MOST, so it is not told.
        val fast = timeline(b, 4.0)
        close(0.5 + 8 / 2.8, fast.wall(caption(b, fast, 100)!!.light))
        assertNull(caption(b, fast, 130))
    }

    // ---- Quiet ---------------------------------------------------------------------------------

    private fun quiet(b: ClockRooms.Built): WirePick =
        b.rows.filterIsInstance<LogRow.Pick>().first { it.pick.pick.kind == "silence" }.pick.pick

    @Test
    fun theBoardRestsQuietBeat_andItsLineStandsThroughTheRestAndResolve() {
        assertEquals(1.8, n.quietBeat)
        val b = room(listOf(Spec(150, words = 3, kind = "silence")), gaps = mapOf(150 to 163.0))
        val tl = timeline(b)
        val c = caption(b, tl, 150)!!
        assertTrue(c.live)
        close(tl.uFirst(150.0), c.at, message = "as the board goes quiet")
        close(1.8, tl.uFirst(151.0) - tl.uFirst(150.0))
        close(1.8 + n.resolve, c.read)
        assertNull(tl.stamp(tl.uFirst(150.0) + 0.5), "its line says it, no stamp says it twice")
        for (speed in listOf(0.5, 2.0, 4.0)) {
            val q = caption(b, timeline(b, speed), 150)!!
            assertTrue(q.live, "$speed")
            close(maxOf(1.6, 1.8 / speed + n.resolve), q.read, message = "$speed")
        }
    }

    @Test
    fun aSilencesSpanLandsInTheFirstQuietCountOfTheRest_easingOut_thenStandsStill() {
        assertEquals(0.6, Live.QUIET_COUNT)
        val b = room(listOf(Spec(40, words = 3, kind = "silence")), gaps = mapOf(40 to 600.0))
        val pick = quiet(b).copy(sentences = listOf(WireSentence("quiet.gap", mapOf("span" to WireValue.Duration(600.0)))))
        fun span(pos: Double): Double =
            (Live.told(pick, b.log, pos).sentences[0].args["span"] as WireValue.Duration).seconds
        // Ease-out: well past half the span a quarter of the way through the count.
        assertTrue(span(40.15) > 300)
        assertTrue(span(40.15) < 600)
        assertTrue(span(40.3) > span(40.15))
        // Landed by QUIET_COUNT of the rest, and still for what is left of it.
        assertEquals(600.0, span(40.6))
        assertEquals(600.0, span(40.8))
        assertEquals(600.0, span(40.99))
        assertEquals(pick, Live.told(pick, b.log, 41.0))
    }

    @Test
    fun theClockTheRoomReadsRunsWithTheLine() {
        val b = room(listOf(Spec(150, words = 3, kind = "silence")), gaps = mapOf(150 to 163.0))
        val tl = timeline(b)
        val from = b.log.events[149].atSeconds
        close(from, tl.clock(b.log, 150.0))
        close(from + 163, tl.clock(b.log, 150.6), 1e-6, "landed with the line")
        close(from + 163, tl.clock(b.log, 150.9), 1e-6)
        assertTrue(tl.clock(b.log, 150.15) > from + 163 * 0.5)
        close(b.log.toSeconds(100.5), tl.clock(b.log, 100.5), message = "anywhere else the solve clock")
    }

    @Test
    fun aSilenceThatIsNotToldTakesThePlainBeatAndItsStamp() {
        // A 13-word line opens just before the quiet: the silence cannot be told behind it.
        val b = room(listOf(Spec(146, words = 13), Spec(150, words = 3, kind = "silence")), gaps = mapOf(150 to 163.0))
        val tl = timeline(b)
        assertNull(caption(b, tl, 150))
        close(n.beat, tl.uFirst(151.0) - tl.uFirst(150.0))
        assertEquals(163.0, tl.stamp(tl.uFirst(150.0) + 0.1)?.seconds)
    }

    @Test
    fun aSilenceToldAsABeat_opensAsTheQuietBegins_onThePlainBeat_withNoStamp() {
        val b = room(listOf(Spec(150, words = 3, beat = true, kind = "silence")), gaps = mapOf(150 to 163.0))
        val tl = timeline(b)
        val c = caption(b, tl, 150)!!
        assertFalse(c.live)
        close(tl.uFirst(150.0), c.at, message = "as the board goes quiet")
        close(n.beat, tl.uFirst(151.0) - tl.uFirst(150.0), message = "a beat slows nothing")
        close(1.6, c.read)
        assertNull(tl.stamp(tl.uFirst(150.0) + 0.1), "its line says it")
        assertEquals(quiet(b), Live.told(quiet(b), b.log, 150.5), "as sent")
    }

    // ---- A counted moment ticks up as it is told (rule 11) ------------------------------------

    @Test
    fun aRunsCountAndSpanTickUpAsItsSquaresLand_neverPastWhatWasSent() {
        val b = room(listOf(Spec(185, words = 6, run = 26)))
        val sent = WireSentence("run.placed", mapOf("user" to WireValue.User("a"), "count" to WireValue.Count(26), "span" to WireValue.Duration(78.0)))
        val pick = (b.rows[row(b, 185)] as LogRow.Pick).pick.pick.copy(sentences = listOf(sent))
        val s = Live.span(pick, b.log)!!
        close(161.0, s.open)
        fun told(pos: Double) = Live.told(pick, b.log, pos).sentences[0].args
        assertEquals(WireValue.Count(1), told(161.0)["count"], "its first square")
        assertEquals(WireValue.Count(10), told(170.0)["count"])
        assertEquals(WireValue.Duration(27.0), told(170.0)["span"], "nine gaps of three seconds")
        assertEquals(pick, Live.told(pick, b.log, 186.0), "over: what was sent")
        // A beat is never told live, so it never counts.
        val beat = pick.copy(tier = WireTier.BEAT)
        assertNull(Live.span(beat, b.log))
        assertEquals(beat, Live.told(beat, b.log, 170.0))
    }

    // ---- Ten to go -----------------------------------------------------------------------------

    @Test
    fun tenToGoIsToldInsideTheEndZone_whenItCanBeReadBeforeTheLastLetter() {
        val b = room(listOf(Spec(361, words = 3, beat = true, kind = "ten-to-go"), Spec(355, words = 3, beat = true)))
        val tl = timeline(b)
        val c = caption(b, tl, 361)!!
        assertTrue(c.at > tl.endZone, "inside the end zone")
        close(tl.uFirst(362.0), c.at)
        assertTrue(c.at + c.light <= tl.landed + 1e-9, "gone before the finish")
        close(1.6, c.read)
        assertNull(caption(b, tl, 355), "no other moment opens in the end zone")
        // At 2x the last ten play in 1.1 s: it cannot be read, so it is not told.
        assertNull(caption(b, timeline(b, 2.0), 361))
    }
}
