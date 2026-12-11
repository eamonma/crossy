// The keystrokes laid out for playback. A position in the log is a count of keystrokes landed,
// fractions included, so position 12.4 is "twelve have landed and the thirteenth is on its way". The
// board, the readout and every pacing function speak in positions; the solve clock (real active
// seconds, what sentences cite) maps to and from them here.
//
// Pure, and it derives nothing the server decides: `correct`, `first` and the word rows arrive on
// the wire (design/post-game/ENDGAME.md section 7.1). This only indexes them, so a scrub in either
// direction touches the squares that changed and nothing else. Twin of apps/web
// src/endgame/playLog.ts.

package crossy.store.endgame

import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse

class PlayLog(response: KeystrokesResponse) {
    val events: List<EndgameKeystroke> = response.events

    /** How many keystrokes there are: the largest position. */
    val count: Int = events.size

    /** The solve length, in seconds on the solve clock. */
    val durationSeconds: Double = maxOf(response.durationSeconds, events.lastOrNull()?.atSeconds ?: 0.0)

    private val byCell = HashMap<Int, IntArray>()
    private val owners = HashMap<Int, String>()

    /** Squares whose standing letter is correct once `index` keystrokes have landed. */
    private val placed = IntArray(count + 1)
    private val times = DoubleArray(count) { events[it].atSeconds }

    // The two clocks meet at the keystrokes: keystroke i lands at position i + 1.
    private val knotSeconds = DoubleArray(count + 2)
    private val knotPosition = DoubleArray(count + 2)

    init {
        val lists = HashMap<Int, MutableList<Int>>()
        val right = HashMap<Int, Boolean>()
        var n = 0
        events.forEachIndexed { i, e ->
            lists.getOrPut(e.cell) { mutableListOf() } += i
            if (e.first && e.cell !in owners) owners[e.cell] = e.userId
            val was = right[e.cell] == true
            if (was != e.correct) n += if (e.correct) 1 else -1
            right[e.cell] = e.correct
            placed[i + 1] = n
        }
        for ((cell, list) in lists) byCell[cell] = list.toIntArray()
        knotSeconds[0] = 0.0
        knotPosition[0] = 0.0
        for (i in 0 until count) {
            knotSeconds[i + 1] = times[i]
            knotPosition[i + 1] = (i + 1).toDouble()
        }
        knotSeconds[count + 1] = durationSeconds
        knotPosition[count + 1] = count.toDouble()
    }

    /** Squares in place once `index` keystrokes have landed. */
    fun placedAt(index: Int): Int = placed[index.coerceIn(0, count)]

    /** Whole keystrokes landed at position `pos`. */
    fun indexAt(pos: Double): Int = kotlin.math.floor(pos + 1e-9).toInt().coerceIn(0, count)

    /** The keystroke standing in `cell` once `index` have landed: its latest, unless that was an
     *  erasure. Null for an empty square. */
    fun standing(cell: Int, index: Int): EndgameKeystroke? {
        val list = byCell[cell] ?: return null
        var lo = 0
        var hi = list.size
        while (lo < hi) {
            val mid = (lo + hi) ushr 1
            if (list[mid] < index) lo = mid + 1 else hi = mid
        }
        val e = if (lo > 0) events[list[lo - 1]] else return null
        return if (e.value != null) e else null
    }

    /** Every keystroke in `cell`, in order: the word detail's replay. */
    fun keystrokesIn(cell: Int): IntArray = byCell[cell] ?: IntArray(0)

    /** Who placed the square: the author of its first correct entry. */
    fun ownerOf(cell: Int): String? = owners[cell]

    /** The squares touched by keystrokes in [from, to), in either direction. */
    fun touched(from: Int, to: Int): Set<Int> {
        val a = maxOf(0, minOf(from, to))
        val b = minOf(count, maxOf(from, to))
        val out = HashSet<Int>()
        for (i in a until b) out += events[i].cell
        return out
    }

    /** Solve-clock seconds to a position, interpolated between keystrokes. */
    fun toPosition(seconds: Double): Double = lerp(knotSeconds, knotPosition, seconds)

    /** A position to solve-clock seconds, interpolated between keystrokes. */
    fun toSeconds(pos: Double): Double = lerp(knotPosition, knotSeconds, pos)

    /** Keystrokes landed by solve-clock second `seconds`. */
    fun landedBy(seconds: Double): Int = countThrough(seconds + 1e-9)

    /** Keystrokes that landed strictly before solve-clock second `seconds`. */
    fun landedBefore(seconds: Double): Int = countThrough(seconds - 1e-9)

    /** The solve-clock times of the keystrokes, in order. */
    fun timeOf(index: Int): Double = times[index]

    /** How many keystroke times are at most `limit`. */
    private fun countThrough(limit: Double): Int {
        var lo = 0
        var hi = count
        while (lo < hi) {
            val mid = (lo + hi) ushr 1
            if (times[mid] <= limit) lo = mid + 1 else hi = mid
        }
        return lo
    }

    private companion object {
        /** Piecewise-linear lookup through ascending knots, held at both ends. */
        fun lerp(xs: DoubleArray, ys: DoubleArray, x: Double): Double {
            var lo = 0
            var hi = xs.size - 1
            if (x <= xs[0]) return ys[0]
            if (x >= xs[hi]) return ys[hi]
            while (hi - lo > 1) {
                val mid = (lo + hi) ushr 1
                if (xs[mid] <= x) lo = mid else hi = mid
            }
            val x0 = xs[lo]
            val x1 = xs[hi]
            val f = if (x1 > x0) (x - x0) / (x1 - x0) else 1.0
            return ys[lo] + (ys[hi] - ys[lo]) * f
        }
    }
}
