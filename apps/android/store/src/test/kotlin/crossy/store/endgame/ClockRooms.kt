// The rooms the clock's tests play: the synthetic fixtures (apps/android/fixtures/endgame) and solves
// made here, in the shapes the two routes send. Twin of the builders in apps/ios
// Tests/CrossyUITests/EndgameClockTests.swift.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FinishedRow
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePick
import org.junit.jupiter.api.Assertions.assertTrue
import kotlin.math.abs

internal object ClockRooms {
    val n = ClockNumbers.ANDROID

    class Built(val key: String, val log: PlayLog, val rows: List<LogRow>, val centres: DoubleArray)

    /** A fixture room as the surface builds it, its log laid out like the phone's: word rows 48
     *  tall, sentences 104. */
    fun room(key: String): Built {
        val room = EndgameRooms.room(key)
        val log = PlayLog(room.keystrokes)
        val picks = renderPicks(room.picks, room::nameOf, PlainCatalog)
        val rows = logRows(log, room.keystrokes.rows, picks, room.words)
        var top = 300.0
        val centres = DoubleArray(rows.size) { i ->
            val h = if (rows[i] is LogRow.Pick) 104.0 else 48.0
            val c = top + h / 2
            top += h
            c
        }
        return Built(key, log, rows, centres)
    }

    /**
     * A synthetic solve of `count` keystrokes, `spacing` solve seconds apart, with `gapSeconds` more
     * after every `gapEvery`th; a word row every five keystrokes, an opening at the first keystroke,
     * a finish at the last, and a pick at each of `picksAt` (a keystroke index).
     */
    fun synthetic(
        count: Int,
        spacing: Double,
        gapEvery: Int = 0,
        gapSeconds: Double = 0.0,
        picksAt: List<Int> = emptyList(),
        text: String = "Ana and Bo placed twelve squares in a run of a minute.",
    ): Built {
        val events = ArrayList<EndgameKeystroke>()
        var t = 2.0
        for (k in 0 until count) {
            if (k > 0) t += spacing
            if (gapEvery > 0 && k > 0 && k % gapEvery == 0) t += gapSeconds
            events += EndgameKeystroke(k, if (k % 3 == 0) "a" else "b", "A", t, correct = true, first = true)
        }
        val words = HashMap<String, GridWord>()
        val finished = ArrayList<FinishedRow>()
        for (w in 4 until count step 5) {
            val clue = ClueRef(w / 5 + 1, Direction.ACROSS)
            words[wordKey(clue)] = GridWord(clue, ((w - 4)..w).toList())
            finished += FinishedRow(w, listOf(clue))
        }
        val log = PlayLog(KeystrokesResponse(t, events, finished))
        fun pick(slot: String, k: Int, said: String): RenderedPick {
            val at = events[k].atSeconds
            return RenderedPick(WirePick(slot, slot, at, maxOf(0.0, at - 20), listOf(events[k].cell), emptyList()), emptyList(), said, emptyList())
        }
        val picks = buildList {
            add(pick("opening", 0, "Ana put the first letter in at the top left corner."))
            for (k in picksAt) add(pick("run", k, text))
            add(pick("finish", count - 1, "Bo finished it with the last square."))
        }
        val rows = logRows(log, finished, picks, words)
        return Built("synthetic $count", log, rows, DoubleArray(rows.size) { 22.0 + 44.0 * it })
    }

    fun timeline(b: Built, speed: Double = 1.0, numbers: ClockNumbers = n): Timeline =
        Timeline(b.rows, b.log, numbers, speed)

    /** The play second each keystroke lands: the first second its position is reached. */
    fun lands(tl: Timeline, count: Int): List<Double> = (1..count).map { tl.uFirst(it.toDouble()) }

    fun slot(b: Built, row: Int): String? = (b.rows[row] as? LogRow.Pick)?.pick?.pick?.slot

    fun runs(b: Built, tl: Timeline): List<Caption> = tl.captions.filter { slot(b, it.row) == "run" }

    fun collision(tl: Timeline, row: Int): Collision? = tl.collisions.firstOrNull { it.row == row }

    /** Each keystroke's play after the first, any hold inside it left out: how fast it moved. */
    fun rises(tl: Timeline, count: Int): List<Double> {
        val l = lands(tl, count)
        return (1 until l.size).map { i ->
            val a = l[i - 1]
            val b = l[i]
            val held = tl.holds.sumOf { maxOf(0.0, minOf(b, it.u1) - maxOf(a, it.u0)) }
            b - a - held
        }
    }

    fun close(expected: Double, actual: Double, tolerance: Double = 1e-9, message: String = "") =
        assertTrue(abs(expected - actual) <= tolerance, "$message expected $expected, was $actual")

    /** `from`, `from + by`, `from + 2 by`, ... below `to`, each a product and not a running sum. */
    fun stride(from: Double, to: Double, by: Double): Sequence<Double> =
        generateSequence(0) { it + 1 }.map { from + it * by }.takeWhile { it < to }
}
