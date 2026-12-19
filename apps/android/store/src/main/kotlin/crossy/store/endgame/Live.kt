// A moment told while it happens ("Called live", design/post-game/ENDGAME-SURFACE.md section 2.8;
// twin of iOS EndgameLive): where its stretch opens and closes on the board, and the squares it has
// reached. Pure: a pick, the play log and a position in. It reads only what the wire already carries
// (the pick's kind, time, lead-in and squares, and the keystrokes) and chooses no moment.
//
//   run            opens as its first square lands, closes on its last; the outline grows square
//                  by square.
//   written-over   opens on the first write-over, closes when every square is right again; the
//                  outline follows the wipe, then traces each square back in as it is put right.
//   silence        opens as the board goes quiet, closes on the letter that breaks the quiet; the
//                  span lands in the first QUIET_COUNT of the rest, easing out, then stands still
//                  until the letter lands.
//   no-placement   opens on the last placement before the drought, closes on the next; the span
//                  and the letters typed tick.
//   any other      an instant at its own position: no stretch.
//
// A count or a span it states ticks up as it is told (`told`), never past what the server sent. A
// beat is told at its own moment, whatever its kind: no stretch.

package crossy.store.endgame

import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import kotlin.math.floor

object Live {
    /** A moment's stretch on the board, in positions: from the keystroke it opens on to the one it
     *  closes on. Keystroke `i` lands at position `i + 1`. */
    data class Span(val open: Double, val close: Double)

    /** QUIET_COUNT: the share of a silence's rest in which its span counts up and lands. For what is
     *  left of the rest the figure stands still, so it can be read while the board is quiet. */
    const val QUIET_COUNT = 0.6

    /** How much of a silence has been counted `f` of the way through its rest: ease-out, whole from
     *  QUIET_COUNT on. The line's span and the room's clock both read it. */
    fun quietShare(f: Double): Double = Clock.easeOut(minOf(1.0, maxOf(0.0, f) / QUIET_COUNT))

    /** The moment's own position: the keystrokes landed once its `atSeconds` has passed. */
    fun moment(pick: WirePick, log: PlayLog): Int = log.events.count { it.atSeconds <= pick.atSeconds + 1e-9 }

    /** The first keystroke the lead-in reaches. */
    private fun leadIndex(pick: WirePick, log: PlayLog): Int = log.events.count { it.atSeconds < pick.playFromSeconds - 1e-9 }

    /** The stretch a moment is told over, or null for a moment at an instant. */
    fun span(pick: WirePick, log: PlayLog): Span? {
        // A beat is told at its own moment, whatever its kind (ENDGAME.md section 5.8).
        if (pick.isBeat) return null
        val p = moment(pick, log)
        if (p < 1 || p > log.count) return null
        val at = p - 1
        val cells = pick.cells.toSet()
        val events = log.events
        var open: Int? = null
        var close = p
        when (pick.kind) {
            "silence" -> if (at >= 1) open = at
            "no-placement" -> (0 until at).lastOrNull { events[it].first }?.let { open = it + 1 }
            "run" -> (minOf(leadIndex(pick, log), at)..at).firstOrNull { events[it].cell in cells && events[it].first }?.let { open = it + 1 }
            "written-over" -> {
                (minOf(leadIndex(pick, log), at)..at).firstOrNull { events[it].cell in cells && !events[it].correct }?.let { open = it + 1 }
                restored(cells, p, log)?.let { close = it }
            }
        }
        val o = open ?: return null
        if (o >= close) return null
        return Span(o.toDouble(), close.toDouble())
    }

    /** The position once every square stands right again, at or after position [from]. */
    private fun restored(cells: Set<Int>, from: Int, log: PlayLog): Int? {
        if (from > log.count) return null
        for (landed in from..log.count) {
            if (cells.all { log.standing(it, landed)?.correct == true }) return landed
        }
        return null
    }

    /** The squares a moment's outline holds with the board at [pos]: all of them, but for a stretch
     *  under way, a run's placed so far and a repair's written over and then put right. */
    fun cells(pick: WirePick, log: PlayLog, pos: Double): List<Int> {
        val s = span(pick, log) ?: return pick.cells
        if (pos >= s.close - 1e-9) return pick.cells
        val landed = log.indexAt(pos)
        val open = s.open.toInt() - 1
        return when (pick.kind) {
            "run" -> pick.cells.filter { cell -> log.keystrokesIn(cell).any { it < landed && log.events[it].first } }
            "written-over" -> if (landed < moment(pick, log)) {
                pick.cells.filter { cell -> log.keystrokesIn(cell).any { it in open until landed && !log.events[it].correct } }
            } else {
                pick.cells.filter { log.standing(it, landed)?.correct == true }
            }
            else -> pick.cells
        }
    }

    /** Whether the square's placing keystroke has landed once `landed` have. */
    private fun placed(cell: Int, landed: Int, log: PlayLog): Boolean =
        log.keystrokesIn(cell).any { it < landed && log.events[it].first }

    /** Whether the square was written over, from keystroke `from`, once `landed` have. */
    private fun wiped(cell: Int, from: Int, landed: Int, log: PlayLog): Boolean =
        log.keystrokesIn(cell).any { it in from until landed && !log.events[it].correct }

    /**
     * The pick as told with the board at [pos] (section 2.8, rule 11): a stretch under way carries the
     * count and the span it has reached in its first sentence, never more than it was sent. Otherwise
     * the pick as sent.
     */
    fun told(pick: WirePick, log: PlayLog, pos: Double): WirePick {
        val s = span(pick, log) ?: return pick
        if (pos >= s.close - 1e-9) return pick
        val first = pick.sentences.firstOrNull() ?: return pick
        val here = maxOf(pos, s.open)
        val landed = log.indexAt(here)
        val open = s.open.toInt() - 1
        var count: Int? = null
        var spanSeconds: Double? = maxOf(0.0, log.toSeconds(here) - log.toSeconds(s.open))
        when (pick.kind) {
            "silence" -> {
                // The quiet is counted ahead of the rest, so its figure lands and stands still.
                val whole = maxOf(0.0, log.toSeconds(s.close) - log.toSeconds(s.open))
                spanSeconds = whole * quietShare((here - s.open) / maxOf(1e-9, s.close - s.open))
            }
            "run" -> count = pick.cells.count { placed(it, landed, log) }
            "written-over" -> {
                count = if (landed < moment(pick, log)) pick.cells.count { wiped(it, open, landed, log) } else null
                spanSeconds = null
            }
            "no-placement" -> count = (open + 1 until maxOf(open + 1, landed)).count { log.events[it].value != null }
        }
        val args = first.args.toMutableMap()
        val sentCount = args["count"] as? WireValue.Count
        if (count != null && sentCount != null) args["count"] = WireValue.Count(minOf(sentCount.value, maxOf(1, count)))
        val sentSpan = args["span"] as? WireValue.Duration
        if (spanSeconds != null && sentSpan != null) args["span"] = WireValue.Duration(minOf(sentSpan.seconds, floor(spanSeconds)))
        return pick.copy(sentences = listOf(WireSentence(first.key, args)) + pick.sentences.drop(1))
    }
}
