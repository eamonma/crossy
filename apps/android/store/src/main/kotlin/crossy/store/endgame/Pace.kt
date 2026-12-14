// The log's geometry and the rules a play shares with a scrub (design/post-game/ENDGAME-SURFACE.md
// sections 2.3 and 2.4). Pure. The play's timing is the Metronome clock ([Timeline], section 7.1);
// this file is where a point on the log falls, what is lit for a row, which row is in full ink, and
// the steps' ring.
//
// Android used to play the web's first reference rule (section 2.3: dwells, lead-ins under a row
// resting on the line). The 2026-12-13 rulings (two captions at a time, the opening as one row) are
// rules of the Metronome clock, which iOS and the web's room play, and Android follows them there.

package crossy.store.endgame

import kotlin.math.abs
import kotlin.math.max

/** Where the line sits in the log, from the top. It never moves. */
const val LINE: Double = 0.6

/** The run-up to the first row, in the log's units. Callers pass their own (dp times density). */
const val RUN_UP: Double = 44.0

/** A point this close to a row's centre is on it, so a log a hair past a centre it is coming to rest
 *  on never reads the next row's start for one frame. */
private const val ON_CENTRE = 1e-6

/** Where a point on the log falls: the row it is on the way to, and how far along. At 1 the row's
 *  centre is on the line. */
data class Located(val row: Int, val f: Double)

fun locate(centres: DoubleArray, y: Double, runUp: Double = RUN_UP): Located {
    var lo = 0
    var hi = max(0, centres.size - 1)
    while (lo < hi) {
        val mid = (lo + hi) ushr 1
        if (centres[mid] < y - ON_CENTRE) lo = mid + 1 else hi = mid
    }
    val centre = centres.getOrElse(lo) { 0.0 }
    val from = if (lo == 0) centre - runUp else centres[lo - 1]
    val f = if (centre > from) ((y - from) / (centre - from)).coerceIn(0.0, 1.0) else 1.0
    return Located(lo, f)
}

/**
 * The squares lit for a row: a pick lights its squares, a word row lights its words, and the end row
 * and a log in motion light nothing (pass null). At rest it is the row on the line; during play, the
 * rows of the captions being read (two at most).
 */
fun litCells(row: LogRow?): List<Int> = when (row) {
    null, is LogRow.End -> emptyList()
    is LogRow.Pick -> row.pick.pick.cells
    is LogRow.Word -> row.words.flatMap { it.cells }
}

/** The row nearest a point on the log: the row in full ink at rest or under a finger. */
fun rowNearest(centres: DoubleArray, y: Double): Int {
    var best = 0
    for (i in 1 until centres.size) if (abs(centres[i] - y) < abs(centres[best] - y)) best = i
    return best
}

/** The last row whose centre the line has reached, or -1: the row in full ink during play, so a row
 *  turns to full ink on the frame its last letter lands. */
fun rowCrossed(centres: DoubleArray, y: Double): Int {
    var best = -1
    var i = 0
    while (i < centres.size && centres[i] <= y + 1e-6) {
        best = i
        i += 1
    }
    return best
}

/**
 * The row a step lands on. The steps are the pick rows and the end row, and they form a ring: from
 * the end row, forward is the first pick and back is the last; past the last pick is the end row.
 */
fun stepRow(rows: List<LogRow>, from: Int, direction: Int): Int {
    val stops = rows.indices.filter { rows[it] !is LogRow.Word }
    if (stops.isEmpty()) return max(0, rows.size - 1)
    return if (direction > 0) stops.firstOrNull { it > from } ?: stops.first()
    else stops.lastOrNull { it < from } ?: stops.last()
}
