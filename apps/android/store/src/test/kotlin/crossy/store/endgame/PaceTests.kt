// What any platform's pacing must do (design/post-game/ENDGAME-SURFACE.md section 2.2), held against
// Android's play on the Metronome clock over the synthetic rooms, and the log's shared rules: what is
// lit for a row, the row in full ink, and the steps' ring. The clock's own rules are ClockTests and
// PairTests; the controller's are PlayerTests.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.close
import crossy.store.endgame.ClockRooms.room
import crossy.store.endgame.ClockRooms.timeline
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PaceTests {
    @Test
    fun theFixturesAreTheRoomsTheBriefAsksFor() {
        val big = room("big")
        assertEquals(21, EndgameRooms.room("big").puzzle.cols)
        assertTrue(big.log.count in 1501..2399)
        assertEquals(1, EndgameRooms.room("solo").members.size)
        assertTrue(room("sittings").rows.any { it is LogRow.Pick && it.pick.pick.kind == "break" })
        val seven = room("seven").rows.filterIsInstance<LogRow.Pick>()
        assertEquals(7, seven.size)
        assertEquals(7, seven.map { it.pick.pick.kind }.toSet().size)
        // Every fixture pick is one this build can say.
        for (key in EndgameRooms.keys) {
            assertEquals(EndgameRooms.room(key).picks.size, room(key).rows.count { it is LogRow.Pick }, key)
        }
    }

    /** 2.2.2: a pick is read for at least its read time, LIGHT_MIN or more, unless a third caption
     *  cuts it (PairTests). */
    @Test
    fun two_everyCaptionIsReadForItsReadTime_andNeverLessThanTheFloor() {
        for (key in EndgameRooms.keys) {
            val tl = timeline(room(key))
            for (c in tl.captions) {
                assertTrue(c.read >= ClockRooms.n.standMin - 1e-9, key)
                assertEquals(c.row, tl.caption(c.at + c.light * 0.99)?.row, key)
            }
        }
    }

    /** 2.2.4: a silence is run through, never waited out: a gap of GAP or more is one beat. */
    @Test
    fun four_silenceIsRunThroughNeverWaitedOut() {
        val tl = timeline(room("four"))
        assertTrue(tl.beats.isNotEmpty())
        for (beat in tl.beats) assertTrue(beat.u1 - beat.u0 <= maxOf(ClockRooms.n.beat, ClockRooms.n.quietBeat) + 1e-9)
    }

    /** 2.2.6: a whole play of a typical game lands around a minute. */
    @Test
    fun six_aWholePlayLandsAroundAMinute() {
        for (key in EndgameRooms.keys) assertTrue(timeline(room(key)).total < 100, key)
        for (key in listOf("four", "seven", "sittings")) {
            val total = timeline(room(key)).total
            assertTrue(total > 30 && total < 90, "$key plays in $total")
        }
    }

    /** 2.2.7: play is on demand and stops at rest on the finished board. */
    @Test
    fun seven_playStopsAtRestOnTheFinishedBoard() {
        for (key in EndgameRooms.keys) {
            val b = room(key)
            val p = Player(b.log, b.rows).also { it.layout(b.centres) }
            p.play(0.0)
            val end = p.timeline.total + 0.01
            p.settle(end)
            val f = p.frame(end)
            assertEquals(b.log.count.toDouble(), f.pos, key)
            close(b.centres.last(), f.y, message = key)
            assertTrue(p.atRestOnFinish(end), key)
            assertEquals(b.log.placedAt(b.log.count), EndgameRooms.room(key).playable, key)
        }
    }

    @Test
    fun aRowLightsItsOwnSquares() {
        val b = room("seven")
        val word = b.rows.first { it is LogRow.Word } as LogRow.Word
        assertEquals(word.words.flatMap { it.cells }, litCells(word))
        assertEquals(emptyList<Int>(), litCells(b.rows.last()))
        assertEquals(emptyList<Int>(), litCells(null))
        val pick = b.rows.first { it is LogRow.Pick } as LogRow.Pick
        assertEquals(pick.pick.pick.cells, litCells(pick))
        val vote = pick.copy(pick = pick.pick.copy(pick = pick.pick.pick.copy(cells = emptyList())))
        assertEquals(emptyList<Int>(), litCells(vote))
    }

    @Test
    fun stepsFormARingThroughThePicksAndTheEndRow() {
        val rows = room("seven").rows
        val picks = rows.indices.filter { rows[it] is LogRow.Pick }
        val end = rows.size - 1
        assertEquals(picks.first(), stepRow(rows, end, 1))
        assertEquals(picks.last(), stepRow(rows, end, -1))
        var at = end
        val seen = mutableListOf<Int>()
        repeat(picks.size + 1) {
            at = stepRow(rows, at, 1)
            seen += at
        }
        assertEquals(picks + end, seen)
        val between = picks[1] + 1
        assertTrue(rows[between] is LogRow.Word)
        assertEquals(picks[2], stepRow(rows, between, 1))
        assertEquals(picks[1], stepRow(rows, between, -1))
        assertEquals(end, stepRow(rows, picks[0], -1))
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
