// A moment told while it happens ("Called live", design/post-game/ENDGAME-SURFACE.md section 2.8;
// twin of iOS EndgameLive): where its stretch opens and closes on the board, and the squares it has
// reached. Pure: a pick, the play log and a position in. It reads only what the wire already carries
// (the pick's kind, time, lead-in and squares, and the keystrokes) and chooses no moment.
//
//   run            opens as its first square lands, closes on its last; the outline grows square
//                  by square.
//   written-over   opens on the first write-over, closes when every square is right again; the
//                  outline follows the wipe, then traces each square back in as it is put right.
//   silence        opens as the board goes quiet, closes on the letter that breaks the quiet.
//   no-placement   opens on the last placement before the drought, closes on the next.
//   any other      an instant at its own position: no stretch.

package crossy.store.endgame

import crossy.protocol.WirePick

object Live {
    /** A moment's stretch on the board, in positions: from the keystroke it opens on to the one it
     *  closes on. Keystroke `i` lands at position `i + 1`. */
    data class Span(val open: Double, val close: Double)

    /** The moment's own position: the keystrokes landed once its `atSeconds` has passed. */
    fun moment(pick: WirePick, log: PlayLog): Int = log.events.count { it.atSeconds <= pick.atSeconds + 1e-9 }

    /** The first keystroke the lead-in reaches. */
    private fun leadIndex(pick: WirePick, log: PlayLog): Int = log.events.count { it.atSeconds < pick.playFromSeconds - 1e-9 }

    /** The stretch a moment is told over, or null for a moment at an instant. */
    fun span(pick: WirePick, log: PlayLog): Span? {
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
}
