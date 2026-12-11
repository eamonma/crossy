// The log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1): one word row for each entry of
// the keystrokes route's `rows`, one pick row for each pick this build can say, one end row at the
// solve length. Pure: two payloads and the grid's words in, rows out.
//
// Which keystroke finished a word and which moments have a sentence are the server's to say. This
// only sorts what it was sent and reads each word's letters off the log. Twin of apps/web
// src/endgame/logRows.ts.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.FinishedRow
import crossy.protocol.WirePick

/** A word of the grid, as the game view holds it. */
data class GridWord(val clue: ClueRef, val cells: List<Int>, val text: String = "")

fun wordKey(clue: ClueRef): String = "${clue.number}-${if (clue.direction == Direction.ACROSS) "a" else "d"}"

/** The grid's words by [wordKey], for the lookups a row and a sentence need. */
fun indexWords(across: List<GridWord>, down: List<GridWord>): Map<String, GridWord> =
    (across + down).associateBy { wordKey(it.clue) }

/** One square of a finished word: the letter that stood when the word was finished, and the person
 *  who placed the square. A word row names nobody; the owner is only a tint. */
data class Chip(val letter: String, val owner: String?)

data class RowWord(val clue: ClueRef, val cells: List<Int>, val chips: List<Chip>)

sealed interface LogRow {
    /** Where the row sits on the solve clock. */
    val t: Double

    data class Word(override val t: Double, val event: Int, val words: List<RowWord>) : LogRow

    /** A pick's row sits at `t` ([pickRowSeconds]). Its moment is the pick's own `atSeconds`, which
     *  pacing reads from the pick and never assumes equal to this. */
    data class Pick(override val t: Double, val pick: RenderedPick) : LogRow

    data class End(override val t: Double) : LogRow
}

/**
 * Where a pick's row sits on the solve clock: the one place that decides how a pick sorts into the
 * log. Today it sits at its moment (ENDGAME-SURFACE.md section 2.1).
 *
 * A rule under trial (2026-12-11, not adopted) would sit it where its lead-in starts,
 * `pick.playFromSeconds`. That switch is this function's body and nothing else: [logRows] sorts by
 * it, and pacing takes a pick's moment from the pick, so the schedule plays the whole lead-in under
 * the resting row either way (PaceTests holds both).
 */
fun pickRowSeconds(pick: WirePick): Double = pick.atSeconds

/**
 * The rows in time order. At one instant a word row comes before a pick row, and pick rows keep the
 * order of `picks`. The end row is last, at the solve length. `rowSeconds` places each pick's row; it
 * is [pickRowSeconds] everywhere but in the tests that hold the other placement sound.
 */
fun logRows(
    log: PlayLog,
    finished: List<FinishedRow>,
    picks: List<RenderedPick>,
    words: Map<String, GridWord>,
    rowSeconds: (WirePick) -> Double = ::pickRowSeconds,
): List<LogRow> {
    val wordRows = finished.map { row ->
        LogRow.Word(
            t = log.events.getOrNull(row.event)?.atSeconds ?: 0.0,
            event = row.event,
            words = row.clues.map { clue ->
                val cells = words[wordKey(clue)]?.cells ?: emptyList()
                RowWord(
                    clue = clue,
                    cells = cells,
                    // As the word stood when it was finished: after the finishing keystroke landed.
                    chips = cells.map { cell -> Chip(log.standing(cell, row.event + 1)?.value ?: "", log.ownerOf(cell)) },
                )
            },
        )
    }
    val pickRows = picks.map { LogRow.Pick(rowSeconds(it.pick), it) }
    // A stable sort: equal times keep word rows in keystroke order and picks in the order sent.
    val rows = (wordRows + pickRows).sortedWith(
        compareBy<LogRow> { it.t }.thenBy { if (it is LogRow.Word) 0 else 1 },
    )
    return rows + LogRow.End(log.durationSeconds)
}

/** Every word a row can open, in the order the log meets them. */
fun wordsInOrder(rows: List<LogRow>): List<RowWord> {
    val seen = HashSet<String>()
    val out = mutableListOf<RowWord>()
    for (row in rows) {
        if (row !is LogRow.Word) continue
        for (word in row.words) {
            if (word.cells.isEmpty() || !seen.add(wordKey(word.clue))) continue
            out += word
        }
    }
    return out
}

/**
 * The picks that belong to a word (ENDGAME-SURFACE.md section 5): a pick with this word among its
 * sentences' clue values, or a pick of one or two squares whose first square is in it. This reads
 * values and squares, never a pick's kind.
 */
fun picksOfWord(picks: List<RenderedPick>, word: GridWord): List<RenderedPick> {
    val key = wordKey(word.clue)
    return picks.filter { p ->
        if (p.clues.any { wordKey(it) == key }) return@filter true
        val first = p.pick.cells.firstOrNull()
        first != null && p.pick.cells.size <= 2 && first in word.cells
    }
}
