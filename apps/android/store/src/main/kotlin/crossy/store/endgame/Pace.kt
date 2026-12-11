// Pacing by content (design/post-game/ENDGAME-SURFACE.md sections 2.2, 2.3 and 7). Pure: rows and a
// play log in, a schedule out. No Android, no clock. Android's rule is the web's reference rule
// (apps/web src/endgame/pace.ts) with Android's own numbers ([PlayNumbers.ANDROID]).
//
// Play has its own clock, in play seconds, and its length falls out of what is in the log:
//
//   a word row    passes in the dwell, its letters landing in typing order;
//   a pick        has a lead-in, the stretch of real time from where the server says it starts
//                 (`playFromSeconds`) to the pick itself. Inside it the board plays at the speed
//                 it happened, dead air run through, the whole capped at leadCap;
//   a pick row    arrives under the line, plays the last of its lead-in while it sits there, and
//                 stays until its sentence can be read;
//   a silence     is run through in quietRun, never waited out.
//
// The device decides no moment here. Where a lead-in starts is content and is sent; how long
// anything takes to show is this file.
//
// **The board and the log are one position.** The board is never read off the play clock. It is
// read off where the log is drawn ([boardAt]), by the same function a scrub uses, so however the
// log's path is smoothed the two move as one, and a word's last letter lands on the frame its row's
// centre reaches the line. The one stretch the log cannot show is a lead-in played under a row at
// rest: the row stays on the line and the board plays up to it.
//
// **What is lit belongs to the row under the line** (owner ruling, 2026-12-11). The lit set is
// [litCells] of the row at rest, in play as under a finger; the schedule holds no lighting.

package crossy.store.endgame

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** The play's numbers (ENDGAME-SURFACE.md section 7). Provisional, tuned in device review. Play
 *  seconds unless noted. */
data class PlayNumbers(
    /** The most a word row's approach takes. */
    val wordDwell: Double,
    /** Play seconds shared by all word rows. */
    val routineBudget: Double,
    /** The least a word row's approach takes. */
    val dwellMin: Double,
    /** Words a second a sentence is read at. */
    val readRate: Double,
    /** The shortest hold. */
    val minHold: Double,
    /** A hold lasts at least this long after its lead-in has played. */
    val tail: Double,
    /** The most live play one lead-in takes before it speeds up. */
    val leadCap: Double,
    /** A gap inside a lead-in longer than this (solve-clock seconds) is run through. */
    val deadAir: Double,
    /** The play time a silence or dead air takes. */
    val quietRun: Double,
    /** A gap outside a lead-in that counts as a silence, in solve-clock seconds. */
    val quiet: Double,
    /** The centred window a change of speed is averaged over. */
    val smooth: Double,
) {
    companion object {
        /** The web's reference values (ENDGAME-SURFACE.md section 7). */
        val WEB = PlayNumbers(
            wordDwell = 0.4, routineBudget = 30.0, dwellMin = 0.2, readRate = 3.0, minHold = 1.8,
            tail = 0.5, leadCap = 4.0, deadAir = 3.0, quietRun = 1.0, quiet = 120.0, smooth = 0.24,
        )

        /**
         * Android's. Two departures from the web, both for the phone:
         * - smooth 0.30: the log eases into and out of rest over the app's own chrome response
         *   (Motion.Springs.chromeResponseMs, 300 ms), so it settles like every other surface here.
         * - readRate 2.8: a caption at the phone's 17 sp in a 360 dp bay wraps to three lines where
         *   the desktop rail sets two, and each line return costs the eye a beat.
         */
        val ANDROID = WEB.copy(smooth = 0.30, readRate = 2.8)
    }
}

/** Where the line sits in the log, from the top. It never moves. */
const val LINE: Double = 0.6

/** The run-up to the first row, in the log's units. Callers pass their own (dp times density). */
const val RUN_UP: Double = 44.0

/** One stretch of play. [Kind.ORDER] lands keystrokes evenly from position a to b; [Kind.REAL] plays
 *  solve-clock seconds a to b; [Kind.HOLD] stays at position a. */
data class Phase(val u0: Double, val u1: Double, val kind: Kind, val a: Double, val b: Double) {
    enum class Kind { ORDER, REAL, HOLD }
}

data class Leg(
    /** Play second the log leaves the previous row. */
    val start: Double,
    /** Play second this row reaches the line. */
    val arrive: Double,
    /** Play second the log leaves this row. */
    val depart: Double,
    val phases: List<Phase>,
)

class Schedule(
    val legs: List<Leg>,
    /** Play seconds, start to finished board. */
    val total: Double,
    /** The position once each row's moment has passed. */
    val at: DoubleArray,
)

fun buildSchedule(rows: List<LogRow>, log: PlayLog, numbers: PlayNumbers = PlayNumbers.ANDROID): Schedule {
    val n = rows.size
    // Routine rows share a budget: one dwell for the whole play, the budget over the count of word
    // rows, held between the minimum and the flat dwell.
    val wordRows = rows.count { it is LogRow.Word }
    val dwell = max(
        min(numbers.dwellMin, numbers.wordDwell),
        min(numbers.wordDwell, numbers.routineBudget / max(1, wordRows)),
    )

    // The solve-clock time the board has reached once each row's leg is over. A pick reaches its
    // moment, `atSeconds`, wherever its row sits in the log: nothing below assumes the two are
    // equal. A running maximum, because a row can sit before a time the board has already reached.
    val reached = DoubleArray(n)
    rows.forEachIndexed { i, row ->
        val own = if (row is LogRow.Pick) max(row.t, row.pick.pick.atSeconds) else row.t
        reached[i] = max(own, if (i == 0) 0.0 else reached[i - 1])
    }

    // Each pick's lead-in: [leadFrom[i], reached[i]]. The start is the server's. The clamp only keeps
    // the schedule well formed should lead-ins ever arrive overlapping; the server already clamps.
    val leadFrom = DoubleArray(n) { Double.POSITIVE_INFINITY }
    var lastMoment = 0.0
    rows.forEachIndexed { i, row ->
        if (row !is LogRow.Pick) return@forEachIndexed
        val moment = reached[i]
        leadFrom[i] = min(moment, max(max(lastMoment, row.pick.pick.playFromSeconds), 0.0))
        lastMoment = moment
    }
    /** The next pick at or after each row. */
    val nextPick = IntArray(n)
    run {
        var seen = -1
        for (i in n - 1 downTo 0) {
            if (rows[i] is LogRow.Pick) seen = i
            nextPick[i] = seen
        }
    }

    // The real stretches each row plays inside a lead-in, cut at keystrokes so dead air is known.
    class Piece(val r0: Double, val r1: Double, var plays: Double, val live: Boolean)
    val pieces = List(n) { mutableListOf<Piece>() }
    val leadLive = HashMap<Int, Double>()
    for (i in 0 until n) {
        val prev = if (i == 0) 0.0 else reached[i - 1]
        val to = reached[i]
        val lead = nextPick[i]
        if (lead < 0) continue
        val from = max(prev, leadFrom[lead])
        if (from >= to) continue
        val marks = ArrayList<Double>()
        marks += from
        // Keystroke times strictly inside (from, to), found by search over the sorted log.
        var k = log.landedBefore(from)
        while (k < log.count && log.timeOf(k) < to) {
            if (log.timeOf(k) > from) marks += log.timeOf(k)
            k += 1
        }
        marks += to
        for (m in 1 until marks.size) {
            val r0 = marks[m - 1]
            val r1 = marks[m]
            val live = r1 - r0 <= numbers.deadAir
            pieces[i] += Piece(r0, r1, if (live) r1 - r0 else min(numbers.quietRun, r1 - r0), live)
            if (live) leadLive[lead] = (leadLive[lead] ?: 0.0) + (r1 - r0)
        }
    }
    // At the speed it happened up to the cap; past it a lead-in's live stretches speed up evenly.
    for (i in 0 until n) {
        val live = leadLive[nextPick[i]] ?: 0.0
        val squeeze = if (live > numbers.leadCap) numbers.leadCap / live else 1.0
        for (p in pieces[i]) if (p.live) p.plays *= squeeze
    }

    val legs = ArrayList<Leg>(n)
    val at = DoubleArray(n)
    var u = 0.0
    var pos = 0.0
    rows.forEachIndexed { i, row ->
        val prevT = if (i == 0) 0.0 else reached[i - 1]
        val moment = reached[i]
        // A row's place in the log: where its moment falls, between keystrokes if need be (a vote
        // closes at no keystroke). Every keystroke at or before the moment has landed by it.
        val end = max(max(pos, log.toPosition(moment)), log.landedBy(moment).toDouble())
        val lead = pieces[i]
        val leadStart = lead.firstOrNull()?.r0 ?: moment
        val isPick = row is LogRow.Pick
        val phases = ArrayList<Phase>()
        val start = u

        // The approach: keystrokes land in order, evenly. For a pick with no lead-in of its own to
        // play, whatever lands at its very moment waits for the row to arrive, so it is seen landing
        // under the sentence. Only keystrokes at that instant wait.
        val approachTo = when {
            lead.isNotEmpty() -> max(pos, log.toPosition(leadStart))
            isPick -> max(pos, min(end, log.landedBefore(moment).toDouble()))
            else -> end
        }
        // Is there a silence among the approach's marks: the previous row's time, each keystroke
        // still to land before the lead-in, and the row's own time when it has no lead-in part?
        var quiet = false
        var previous = prevT
        val first = kotlin.math.ceil(pos - 1e-12).toInt().coerceAtLeast(0)
        val upTo = log.landedBy(leadStart)
        for (k in first until upTo) {
            val t = log.timeOf(k)
            if (t - previous >= numbers.quiet) quiet = true
            previous = t
        }
        if (lead.isEmpty() && moment - previous >= numbers.quiet) quiet = true
        val moved = approachTo > pos + 1e-9 || leadStart > prevT + 1e-9
        val approach = when {
            quiet -> max(dwell, numbers.quietRun)
            moved || lead.isEmpty() -> dwell * (if (moved) 1.0 else 0.6)
            // A pick row its lead-in will play under still has to travel to the line.
            isPick -> dwell * 0.6
            else -> 0.0
        }
        if (approach > 0) phases += Phase(u, u + approach, Phase.Kind.ORDER, pos, approachTo)
        u += approach
        pos = approachTo

        fun playLead() {
            for (p in lead) {
                phases += Phase(u, u + p.plays, Phase.Kind.REAL, p.r0, p.r1)
                u += p.plays
            }
        }
        // A row on the way to a pick travels through the lead-in. The pick row itself arrives first
        // and plays its last stretch while it sits under the line.
        if (!isPick) playLead()
        val arrive = u
        if (row is LogRow.Pick) {
            if (lead.isNotEmpty()) {
                // The row sits for half the smoothing window first, so the log is at rest when the
                // stretch starts.
                val settle = numbers.smooth / 2
                phases += Phase(u, u + settle, Phase.Kind.HOLD, pos, pos)
                u += settle
                playLead()
            }
            val stay = max(max(u - arrive + numbers.tail, numbers.minHold), wordsIn(row.pick.text) / numbers.readRate)
            phases += Phase(u, arrive + stay, Phase.Kind.HOLD, end, end)
            u = arrive + stay
        }
        pos = end
        at[i] = end
        legs += Leg(start, arrive, u, phases)
    }
    return Schedule(legs, u, at)
}

/** The position a leg has reached by play second `u`; `after` once it is over. */
private fun posOn(leg: Leg, after: Double, log: PlayLog, u: Double): Double {
    for (p in leg.phases) {
        if (u >= p.u1) continue
        val f = if (p.u1 > p.u0) max(0.0, (u - p.u0) / (p.u1 - p.u0)) else 1.0
        return when (p.kind) {
            Phase.Kind.ORDER -> p.a + (p.b - p.a) * f
            Phase.Kind.REAL -> log.toPosition(p.a + (p.b - p.a) * f)
            Phase.Kind.HOLD -> p.a
        }
    }
    return after
}

/** The index of the leg in play at second `u`. */
fun legAt(s: Schedule, u: Double): Int {
    var lo = 0
    var hi = s.legs.size - 1
    while (lo < hi) {
        val mid = (lo + hi) ushr 1
        if (s.legs[mid].depart <= u) lo = mid + 1 else hi = mid
    }
    return lo
}

data class Sample(
    /** The row the log is travelling to, or sitting on. */
    val row: Int,
    /** The position on the schedule's own clock. Play never paints the board from this: the board
     *  is read off the drawn log ([drawnAt]). */
    val pos: Double,
)

fun sampleSchedule(s: Schedule, log: PlayLog, u: Double): Sample {
    val row = legAt(s, u)
    val leg = s.legs.getOrNull(row)
    return Sample(row, if (leg != null) posOn(leg, s.at[row], log, u) else 0.0)
}

/** A point this close to a row's centre is on it. The log's path is an average of sums, so it can
 *  arrive a hair past a centre it is coming to rest on; without this the board would read the next
 *  row's start for one frame and skip a lead-in about to play. */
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
 * The position for a point on the log: the one answer play and a scrub share. Keystrokes land as a
 * row approaches, in the order and at the pace its leg plays them, and a word's last letter lands as
 * its centre reaches the line. With `snap`, a log within that distance of a row's centre is at rest
 * on it and shows the row's moment whole.
 */
fun boardAt(s: Schedule, log: PlayLog, centres: DoubleArray, y: Double, snap: Double = 0.0, runUp: Double = RUN_UP): Double {
    val (row, f) = locate(centres, y, runUp)
    val leg = s.legs.getOrNull(row) ?: return 0.0
    if (snap > 0) {
        if (abs(centres[row] - y) <= snap) return s.at[row]
        if (row > 0 && abs(centres[row - 1] - y) <= snap) return s.at[row - 1]
    }
    return posOn(leg, s.at[row], log, leg.start + f * (leg.arrive - leg.start))
}

/** The play second the log sits at, for play to start from: a row at rest starts from its arrival, a
 *  log between rows from that far along the next row's travel. */
fun playSecondAt(s: Schedule, centres: DoubleArray, y: Double, snap: Double = 1.5, runUp: Double = RUN_UP): Double {
    var i = centres.indexOfFirst { it >= y - snap }
    if (i < 0) i = centres.size - 1
    val leg = s.legs.getOrNull(i) ?: return 0.0
    val centre = centres[i]
    if (abs(centre - y) <= snap) return leg.arrive
    val from = if (i == 0) centre - runUp else centres[i - 1]
    val f = ((y - from) / (centre - from)).coerceIn(0.0, 1.0)
    return leg.start + f * (leg.arrive - leg.start)
}

/** The log's path through a play. */
interface Track {
    /** Where the line sits on the log at play second `u`. */
    fun y(u: Double): Double

    /** The row the log is at rest on at `u`, or -1 while it moves. */
    fun rest(u: Double): Int
}

/**
 * The log's path through a play. The schedule's own path is straight lines with corners: a row's
 * travel, then a stop. This is that path averaged over `window` seconds centred on the moment, so
 * every change of speed is a glide and the log is never behind: at a steady speed it is exactly where
 * the schedule puts it, and it eases into a stop half the window either side of the schedule's own.
 */
fun buildTrack(s: Schedule, centres: DoubleArray, window: Double, runUp: Double = RUN_UP): Track {
    val us = ArrayList<Double>()
    val ys = ArrayList<Double>()
    us += 0.0
    ys += (centres.getOrElse(0) { runUp }) - runUp
    s.legs.forEachIndexed { i, leg ->
        val c = centres.getOrElse(i) { ys.last() }
        us += leg.arrive
        us += leg.depart
        ys += c
        ys += c
    }
    val last = us.size - 1
    val area = DoubleArray(us.size)
    for (k in 1 until us.size) area[k] = area[k - 1] + (us[k] - us[k - 1]) * (ys[k] + ys[k - 1]) / 2
    /** The path's integral from 0 to `u`; the path holds its ends beyond them. */
    fun integral(u: Double): Double {
        if (u <= 0) return ys[0] * u
        if (u >= us[last]) return area[last] + ys[last] * (u - us[last])
        var lo = 0
        var hi = last
        while (lo < hi) {
            val mid = (lo + hi) ushr 1
            if (us[mid] <= u) lo = mid + 1 else hi = mid
        }
        val k = lo - 1
        val du = u - us[k]
        val span = us[k + 1] - us[k]
        val slope = if (span > 0) (ys[k + 1] - ys[k]) / span else 0.0
        return area[k] + ys[k] * du + slope * du * du / 2
    }
    val h = max(1e-4, window / 2)
    return object : Track {
        override fun y(u: Double): Double = (integral(u + h) - integral(u - h)) / (2 * h)

        override fun rest(u: Double): Int {
            val i = legAt(s, u)
            val leg = s.legs.getOrNull(i) ?: return -1
            return if (u >= leg.arrive + h && u <= leg.depart - h) i else -1
        }
    }
}

data class Drawn(
    /** Where the line sits on the log. */
    val y: Double,
    /** The position the board shows. */
    val pos: Double,
    /** The row the log is at rest on, or -1. */
    val rest: Int,
)

/**
 * The board for a play second, read off a place on the log. `y` is where the log is drawn; `rest`
 * is the row at rest there, or -1; `corrected` says the log is not yet on its path (it sat elsewhere
 * when play began). At rest the row's own leg says what the board shows: its moment, or the lead-in
 * still playing up to it. In motion it is [boardAt], the scrub's own answer.
 */
fun boardDrawn(
    s: Schedule,
    log: PlayLog,
    centres: DoubleArray,
    u: Double,
    y: Double,
    rest: Int,
    corrected: Boolean = false,
    runUp: Double = RUN_UP,
): Double {
    if (rest >= 0) s.legs.getOrNull(rest)?.let { return posOn(it, s.at[rest], log, u) }
    val pos = boardAt(s, log, centres, y, 0.0, runUp)
    if (corrected) return pos
    // A row that plays its lead-in while it rests has two boards at its centre: the one it arrived
    // with and the one it leaves with. The place alone cannot tell them apart in the instant the log
    // starts to leave, so the play second does: past the middle of its stay, the board is never
    // behind the row's moment.
    val k = legAt(s, u)
    val current = s.legs.getOrNull(k)
    return if (current != null && u >= (current.arrive + current.depart) / 2) max(pos, s.at[k]) else pos
}

/**
 * One position for a play second: where the log is drawn, and the board for exactly that place.
 * `offset` is a correction to the log (it sat somewhere else when play began); the board follows the
 * log as drawn, correction and all.
 */
fun drawnAt(
    s: Schedule,
    log: PlayLog,
    track: Track,
    centres: DoubleArray,
    u: Double,
    runUp: Double = RUN_UP,
    offset: Double = 0.0,
): Drawn {
    val y = track.y(u) + offset
    val rest = if (offset == 0.0) track.rest(u) else -1
    return Drawn(y, boardDrawn(s, log, centres, u, y, rest, offset != 0.0, runUp), rest)
}

/**
 * The squares lit on the board: a pure function of the row at rest under the line. A pick lights its
 * squares, a word row lights its words, and the end row and a log in motion light nothing (pass null
 * while no row is at rest). Play and a scrub both ask this, so a pick's squares are lit exactly while
 * its sentence sits on the line, its lead-in included, and never while another row is there.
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
 * A tap on the board during play moves on (ENDGAME-SURFACE.md section 2.4): it ends the hold under
 * the line, or between holds jumps to the next pick's arrival. With no pick ahead it goes to the end.
 * Returns the play second to continue from.
 */
fun skipAhead(s: Schedule, rows: List<LogRow>, u: Double): Double {
    val i = legAt(s, u)
    val leg = s.legs.getOrNull(i) ?: return s.total
    if (rows.getOrNull(i) is LogRow.Pick && u >= leg.arrive) return leg.depart
    for (k in i until rows.size) if (rows[k] is LogRow.Pick && s.legs[k].arrive > u) return s.legs[k].arrive
    return s.total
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
