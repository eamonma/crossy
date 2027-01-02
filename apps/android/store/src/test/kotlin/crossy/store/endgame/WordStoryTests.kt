// Story, the word view (design/post-game/ENDGAME-SURFACE.md section 5), ported from iOS
// EndgameWordStoryTests and EndgameStoryRowTapTests: a word's keystrokes cut into goes, one person's
// back-to-back goes merged into a row, the Steady replay clock, a tapped row's go, the tape as that
// clock's time axis, and the ring of words.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.store.endgame.WordStory.Mark
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WordStoryTests {
    private fun k(cell: Int, user: String, value: String?, at: Double, correct: Boolean = false) =
        EndgameKeystroke(cell, user, value, at, correct, first = correct)

    private val clue = ClueRef(7, Direction.ACROSS)
    private val cells = listOf(10, 11, 12)

    private fun story(events: List<EndgameKeystroke>, finishedAt: Double? = null): WordStory {
        val log = PlayLog(KeystrokesResponse(999.0, events, emptyList()))
        return WordStory(clue, cells, wordKeystrokes(log, cells), finishedAt)
    }

    // Squares 10, 11, 12 are the word; 40 is elsewhere.
    private val mixed = story(
        listOf(
            k(10, "a", "A", 1.0, correct = true),
            k(11, "a", "B", 1.3),
            k(40, "a", "Q", 1.4),
            k(12, "b", "X", 1.5),
            k(11, "a", null, 30.0),
            k(11, "a", "C", 30.4, correct = true),
            k(12, "b", "D", 100.0, correct = true),
        ),
        finishedAt = 100.0,
    )

    @Test
    fun theWordNumbers_areTheSpecs() {
        assertEquals(20.0, StoryNumbers.GO_GAP)
        assertEquals(0.25, StoryNumbers.WORD_STEP)
        assertEquals(0.25, StoryNumbers.GO_BEAT)
        assertEquals(12.0, StoryNumbers.WORD_CAP)
        assertEquals(0.08, StoryNumbers.WORD_FLOOR)
        assertEquals(2.0, StoryNumbers.ROW_CAP)
    }

    // ---- Goes

    @Test
    fun aGoIsOnePersonsRun_inKeystrokeOrder_andCoversEveryKeystroke() {
        assertEquals(listOf("a", "b", "a", "b"), mixed.goes.map { it.userId })
        assertEquals(listOf(0..1, 2..2, 3..4, 5..5), mixed.goes.map { it.range })
        assertEquals(listOf(1.0, 1.5, 30.0, 100.0), mixed.goes.map { it.at })
        assertEquals((0 until mixed.keys.size).toList(), mixed.goes.flatMap { it.range.toList() })
    }

    @Test
    fun aGoEndsAfter20SecondsOfQuiet_evenForTheSamePerson() {
        val s = story(
            listOf(
                k(10, "a", "A", 1.0, true), k(11, "a", "C", 2.0, true),
                k(12, "a", "D", 21.9, true), k(10, "a", "A", 42.0, true),
            ),
        )
        assertEquals(listOf(0..2, 3..3), s.goes.map { it.range })
        assertEquals(s.goes.map { it.range.first }, SteadyClock.goStarts(s.keys, 20.0))
    }

    @Test
    fun theWordAfterEachGo() {
        assertEquals(listOf(Mark.Typed("A", true), Mark.Typed("B", false), Mark.Empty), mixed.after[0])
        assertEquals(listOf(Mark.Stands("A", true, "a"), Mark.Stands("B", false, "a"), Mark.Typed("X", false)), mixed.after[1])
        assertEquals(listOf(Mark.Stands("A", true, "a"), Mark.Typed("C", true), Mark.Stands("X", false, "b")), mixed.after[2])
        assertEquals(Mark.Typed("D", true), mixed.after[3][2])
    }

    @Test
    fun anErasureLeftStandingShowsTheLetterThatWent() {
        val s = story(listOf(k(10, "a", "Z", 1.0), k(10, "b", null, 5.0)))
        assertEquals(Mark.Erased("Z"), s.after[1][0])
    }

    @Test
    fun aStepKnowsItsGo() {
        assertNull(mixed.goAtStep(0))
        assertEquals(listOf(0, 0, 1, 2, 2, 3), (1..6).map { mixed.goAtStep(it) })
    }

    // ---- Merging one person's back-to-back goes

    private val mergeStory = story(
        listOf(
            k(10, "a", "A", 1.0, true),
            k(11, "a", "C", 40.0, true),
            k(12, "b", "X", 50.0),
            k(12, "b", "D", 100.0, true),
            k(10, "b", "A", 130.0, true),
            k(11, "b", "C", 160.0, true),
        ),
        finishedAt = 100.0,
    )

    @Test
    fun backToBackGoesByOnePersonMerge_whenNoWrongLetterAppearedOrWasFixed() {
        assertEquals(6, mergeStory.goes.size)
        val rows = StoryRows(mergeStory).rows
        assertEquals(listOf(0..1, 2..2, 3..3, 4..5), rows.map { it.goes })
        assertEquals(listOf("a", "b", "b", "b"), rows.map { it.userId })
        assertEquals(0..1, rows[0].range)
        assertEquals(1.0, rows[0].at)
        assertEquals(40.0, rows[0].last)
        assertEquals(130.0, rows[3].at)
        assertEquals(160.0, rows[3].last)
        assertTrue(rows[3].merged)
        assertFalse(rows[1].merged)
    }

    @Test
    fun aRowRemainsWhereAWrongLetterAppeared_andWhereOneWasFixed() {
        val rows = StoryRows(mergeStory).rows
        assertEquals(Mark.Typed("X", false), rows[1].marks[2])
        assertEquals(Mark.Typed("D", true), rows[2].marks[2])
    }

    @Test
    fun aRowRemainsWhereTheWordChangedHands() {
        val s = story(listOf(k(10, "a", "A", 1.0, true), k(11, "b", "C", 2.0, true), k(12, "a", "D", 3.0, true)))
        assertEquals(listOf(0..0, 1..1, 2..2), StoryRows(s).rows.map { it.goes })
    }

    @Test
    fun aMergedRowIsTheWordAsItsLastGoLeftIt_withEveryLetterTheRowTyped() {
        val rows = StoryRows(mergeStory).rows
        assertEquals(listOf(Mark.Typed("A", true), Mark.Typed("C", true), Mark.Empty), rows[0].marks)
        assertEquals(listOf(Mark.Typed("A", true), Mark.Typed("C", true), Mark.Stands("D", true, "b")), rows[3].marks)
    }

    @Test
    fun aStepKnowsItsRow() {
        val rows = StoryRows(mergeStory)
        assertNull(rows.rowAtStep(0, mergeStory))
        assertEquals(listOf(0, 0, 1, 2, 3, 3), (1..6).map { rows.rowAtStep(it, mergeStory) })
    }

    @Test
    fun aSpanBreaksOntoTwoLines() {
        assertEquals(listOf("15:14"), StoryRows.linesOfTime("15:14"))
        assertEquals(listOf("29:23 to", "33:30"), StoryRows.linesOfTime("29:23 to 33:30"))
    }

    // ---- The Steady replay

    private fun near(a: List<Double>, b: List<Double>) {
        assertEquals(b.size, a.size)
        a.zip(b).forEach { (x, y) -> assertEquals(y, x, 1e-9) }
    }

    @Test
    fun steady_everyKeystrokeTakesOneStep_aChangeOfGoOneBeat_andNothingElsePauses() {
        val clock = SteadyClock.of(mixed.keys)
        assertEquals(0.25, clock.step)
        assertEquals(0.25, clock.beat)
        near(clock.lands(0), listOf(0.25, 0.5, 1.0, 1.5, 1.75, 2.25))
        assertEquals(2.5, clock.duration(0), 1e-9)
    }

    @Test
    fun steady_aReplayPastTheCapTakesAShorterStepForAllOfIt_downToTheFloor() {
        fun clock(n: Int) = SteadyClock.of(story((0 until n).map { k(10 + it % 3, "a", "A", it.toDouble()) }).keys)
        val hundred = clock(100)
        assertEquals(0.12, hundred.step, 1e-9)
        val lands = hundred.lands(0)
        assertTrue(lands.last() <= 12 + 1e-9)
        for (i in 1 until lands.size) assertEquals(0.12, lands[i] - lands[i - 1], 1e-9)
        assertEquals(0.08, clock(400).step, 1e-9)
        assertEquals(0.25, clock(40).step, 1e-9)
    }

    @Test
    fun steady_theCapCountsTheBeats() {
        val keys = story((0 until 40).map { k(10 + it % 3, if (it / 2 % 2 == 0) "a" else "b", "A", it.toDouble()) }).keys
        val clock = SteadyClock.of(keys)
        assertEquals((12 - 19 * 0.25) / 40, clock.step, 1e-9)
        assertEquals(12.0, clock.lands(0).last(), 1e-9)
    }

    @Test
    fun steady_aReplayResumedPartWayKeepsTheSameRate() {
        val clock = SteadyClock.of(mixed.keys, step = 0.3, beat = 0.2, cap = 1.5)
        val whole = clock.lands(0)
        val tail = clock.lands(3)
        assertEquals(3, tail.size)
        assertEquals(clock.step + clock.beat, tail[0], 1e-9)
        for (i in 1 until tail.size) assertEquals(whole[3 + i] - whole[3 + i - 1], tail[i] - tail[i - 1], 1e-9)
        assertEquals(4, clock.step(tail[0], 3))
        assertEquals(3, clock.step(0.0, 3))
        assertEquals(6, clock.step(99.0, 3))
    }

    @Test
    fun steady_thePlayheadTravelsBetweenLandings() {
        val clock = SteadyClock.of(mixed.keys)
        assertEquals(0.0, clock.position(0.0, 0), 1e-9)
        assertEquals(0.5, clock.position(0.125, 0), 1e-9)
        assertEquals(1.0, clock.position(0.25, 0), 1e-9)
        assertEquals(2.5, clock.position(0.75, 0), 1e-9)
        assertEquals(6.0, clock.position(clock.lands(0).last(), 0), 1e-9)
        assertEquals(7.0, clock.position(99.0, 0), 1e-9)
    }

    // ---- The view's replay

    @Test
    fun opening_runsTheReplayFromTheTop() {
        val clock = SteadyClock.of(mixed.keys)
        val d = StoryState.opening(100.0)
        assertTrue(d.running)
        assertEquals(0, d.step(100.0, clock, 6))
        assertEquals(1, d.step(100.25, clock, 6))
        assertFalse(d.done(102.4, clock))
        assertTrue(d.done(102.5, clock))
    }

    @Test
    fun play_runsFromTheHeldStep_orFromTheTopWhenTheWordStandsWhole() {
        val clock = SteadyClock.of(mixed.keys)
        var d = StoryState.opening(0.0).hold(4)
        assertFalse(d.running)
        assertEquals(4, d.step(50.0, clock, 6))
        d = d.play(6, 50.0)
        assertEquals(4, d.step(50.0, clock, 6))
        assertEquals(5, d.step(50.25, clock, 6))
        d = d.rest()
        assertEquals(6, d.step(60.0, clock, 6))
        d = d.play(6, 60.0)
        assertEquals(0, d.step(60.0, clock, 6), "whole: from the top")
    }

    @Test
    fun aChangeOfRate_keepsThePlayheadWhereItStands() {
        val clock = SteadyClock.of(mixed.keys)
        var d = StoryState.opening(0.0)
        val before = d.position(0.6, clock, 6)
        d = d.retime(2.0, 0.6)
        assertEquals(before, d.position(0.6, clock, 6), 1e-9)
        val plain = StoryState.opening(0.0).retime(1.0, 0.6)
        assertEquals(plain.position(0.6 + 0.25, clock, 6), d.position(0.6 + 0.125, clock, 6), 1e-9)
    }

    // ---- A row's go (the owner's pick, 2026-12-12): a tap plays it, and Play goes on from its end

    private val rowStory = story(
        listOf(
            k(10, "a", "A", 1.0, true), k(11, "a", "B", 1.3), k(12, "b", "X", 1.5),
            k(11, "a", null, 30.0), k(11, "a", "C", 30.4, true), k(12, "b", "D", 100.0, true),
        ),
    )
    private val rowRows = StoryRows(rowStory)
    private val rowClock = SteadyClock.of(rowStory.keys)
    private fun plan(row: Int) = RowReplay.of(rowRows.rows[row], rowClock)
    private fun atRest() = StoryState.opening(0.0).rest()

    @Test
    fun aRowsReplay_runsFromItsGosStart_toItsGosEnd_atStorysStep() {
        assertEquals(listOf(0..1, 2..2, 3..4, 5..5), rowRows.rows.map { it.range })
        val p = plan(2)
        assertEquals(2, p.row)
        assertEquals(3, p.from)
        assertEquals(5, p.to)
        assertEquals(0.25 + 2 * 0.25 + 0.25, p.duration, 1e-9)
        assertEquals(3 * 0.25, plan(0).duration, 1e-9)
    }

    @Test
    fun aLongMergedRowsReplay_compressesToFitTheCap_keepingItsShape() {
        val events = listOf(k(10, "b", "Q", 0.0, true)) +
            (0 until 20).map { k(10 + it % 3, "a", "A", 1 + (it / 7) * 40.0 + (it % 7), true) }
        val long = story(events)
        val rows = StoryRows(long)
        assertEquals(2, rows.rows.size)
        assertEquals(3, rows.rows[1].goes.count())
        val p = RowReplay.of(rows.rows[1], SteadyClock.of(long.keys))
        assertEquals(1, p.from)
        assertEquals(21, p.to)
        assertEquals(StoryNumbers.ROW_CAP, p.duration, 1e-9)
        assertEquals(1.0, p.clock.beat / p.clock.step, 1e-9)
    }

    @Test
    fun aTapAtRest_jumpsToTheGosStart_andPlaysIt() {
        val (d, tap) = atRest().tap(plan(2), instant = false, t = 10.0)
        assertEquals(RowTap.PLAY, tap)
        assertEquals(2, d.replaying)
        assertEquals(3, d.step(10.0, rowClock, 6))
        assertEquals(4, d.step(10.5, rowClock, 6))
        assertEquals(5, d.step(10.75, rowClock, 6))
        assertEquals(5, d.step(15.0, rowClock, 6), "nothing past the go")
    }

    @Test
    fun theSameRowTappedWhileItsGoPlays_skipsToTheGosEnd() {
        val (playing, _) = atRest().tap(plan(2), false, 10.0)
        val (d, tap) = playing.tap(plan(2), false, 10.3)
        assertEquals(RowTap.SKIP, tap)
        assertFalse(d.running)
        assertTrue(d.parked)
        assertEquals(5, d.step(11.0, rowClock, 6))
        assertEquals(5, d.closesAt)
    }

    @Test
    fun underReduceMotionOrAScreenReader_aTapLandsOnTheGosEnd() {
        val (d, tap) = atRest().tap(plan(2), instant = true, t = 10.0)
        assertEquals(RowTap.LAND, tap)
        assertFalse(d.running)
        assertEquals(5, d.step(10.0, rowClock, 6))
    }

    @Test
    fun playAfterTheGosPause_continuesFromThePlayheadToTheWordsEnd() {
        var d = atRest().tap(plan(1), false, 10.0).first.settle()
        d = d.play(6, 20.0)
        assertTrue(d.running)
        assertNull(d.replaying)
        assertEquals(3, d.step(20.0, rowClock, 6))
        assertEquals(3, d.leavesFrom)
        assertTrue(d.done(20 + rowClock.duration(3), rowClock))
        assertTrue(d.settle().atRest(99.0, rowClock, 6))
    }

    @Test
    fun playAfterTheLastRowsPause_playsTheWordFromTheTop() {
        var d = atRest().tap(plan(3), false, 10.0).first.settle()
        assertTrue(d.atRest(20.0, rowClock, 6))
        d = d.play(6, 20.0)
        assertEquals(0, d.step(20.0, rowClock, 6))
        assertNull(d.leavesFrom)
    }

    @Test
    fun whileARowsGoPlays_theMarkedRowIsTheTappedRow() {
        val (d, _) = atRest().tap(plan(2), false, 10.0)
        assertEquals(2, rowRows.marked(d.step(10.0, rowClock, 6), d.replaying, atRest = false, story = rowStory))
        assertNull(rowRows.marked(6, null, atRest = true, story = rowStory))
    }

    // ---- The tape

    @Test
    fun aTickLightsWhenThePlayheadReachesItsLeadingEdge() {
        val clock = SteadyClock.of(mixed.keys)
        val layout = TapeLayout(mixed, 200f, clock.beatRatio)
        layout.ticks.forEachIndexed { i, tick ->
            assertTrue(tick.width > 2f)
            assertTrue(layout.played(i, tick.x))
            assertFalse(layout.played(i, tick.x - 0.01f))
            assertEquals(i + 1, layout.stepAt(tick.x))
            assertEquals(i, layout.stepAt(tick.x - 0.01f))
        }
    }

    @Test
    fun theTapeIsTheReplaysTimeAxis_soThePlayheadKeepsOneSpeed() {
        val clock = SteadyClock.of(mixed.keys)
        val layout = TapeLayout(mixed, 200f, clock.beatRatio)
        val lands = clock.lands(0)
        val speed = (layout.ticks[1].x - layout.ticks[0].x) / (lands[1] - lands[0])
        for (i in 1 until lands.size) {
            assertEquals(speed, (layout.ticks[i].x - layout.ticks[i - 1].x) / (lands[i] - lands[i - 1]), 1e-4)
        }
        for (tenth in 0..(mixed.keys.size * 100)) {
            val position = tenth / 100.0
            assertEquals(minOf(mixed.keys.size, position.toInt()), layout.stepAt(layout.x(position)), "at $position")
        }
    }

    @Test
    fun theReplaysEnd_leavesThePlayheadAtTheEndOfTheLastBar() {
        val clock = SteadyClock.of(mixed.keys)
        val layout = TapeLayout(mixed, 200f, clock.beatRatio)
        val lastEnd = layout.ticks.last().let { it.x + it.width }
        assertEquals(lastEnd, layout.width, 1e-4f)
        assertEquals(lastEnd, layout.x(clock.position(clock.duration(0), 0)), 1e-4f)
        assertEquals(lastEnd, layout.head(mixed.keys.size.toDouble(), null, atRest = true), 1e-4f)
        assertEquals(lastEnd, layout.head(0.0, 400f, atRest = true), 1e-4f)
        assertEquals(20f, layout.head(0.0, 20f, atRest = false))
    }

    // ---- Previous and next word

    @Test
    fun previousAndNextWalkTheLogsOrder_asARing() {
        val order = listOf(3, 1, 9).map { ClueRef(it, Direction.DOWN) }
        val mid = WordRing.of(order, order[1])
        assertEquals(order[0], mid?.previous)
        assertEquals(order[2], mid?.next)
        assertEquals(order[2], WordRing.of(order, order[0])?.previous)
        assertEquals(order[0], WordRing.of(order, order[2])?.next)
        assertNull(WordRing.of(order, ClueRef(4, Direction.ACROSS)))
    }
}
