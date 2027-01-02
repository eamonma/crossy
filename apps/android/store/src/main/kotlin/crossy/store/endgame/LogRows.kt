// The log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1, pinned by
// vectors/endgame/log-rows.json): one word row for each entry of the keystrokes route's `rows`, one
// pick row for each pick the server sent, said or not, one end row at the solve length. Pure: two
// payloads and the grid's words in, rows out.
//
// Which keystroke finished a word and which moments have a sentence are the server's to say. This
// only sorts what it was sent and reads each word's letters off the log. Twin of apps/web
// src/endgame/logRows.ts.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.ClueRun
import crossy.protocol.Direction
import crossy.protocol.FinishedRow
import crossy.protocol.WirePick

/** A word of the grid, as the game view holds it, with its clue and the runs the clue is styled in. */
data class GridWord(val clue: ClueRef, val cells: List<Int>, val text: String = "", val runs: List<ClueRun>? = null)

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
 * it, and the clock takes a pick's moment from the pick ([Clock.positions]), so its caption appears
 * at its moment either way.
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
 * values and squares, never a pick's kind. A pick this build cannot say has nothing to tell a word's
 * story, so it belongs to none.
 */
fun picksOfWord(picks: List<RenderedPick>, word: GridWord): List<RenderedPick> {
    val key = wordKey(word.clue)
    return picks.filter { p ->
        if (!p.said) return@filter false
        if (p.clues.any { wordKey(it) == key }) return@filter true
        val first = p.pick.cells.firstOrNull()
        first != null && p.pick.cells.size <= 2 && first in word.cells
    }
}

/**
 * The log's rows as every device builds them (vectors/endgame/log-rows.json): each row's key, built
 * only from what the server sent, and their fingerprint. A position in a finished room is an index
 * into [keys], and two devices compare [fingerprint]s to know they built the same rows.
 *
 * Android does not fold the finish over the word rows it reports (ENDGAME-SURFACE.md section 2.1),
 * so the rows it displays are the shared rows and the mapping both ways is the identity. It is here
 * so all three platforms expose the same shape; a fold would change [shared] and [displayed] and
 * nothing that calls them.
 */
class SharedRows(rows: List<LogRow>) {
    val keys: List<String> = rows.map(::rowKey)

    /** `<n>-<hash>`: the row count, the end row included, and FNV-1a 32-bit over the UTF-8 bytes of
     *  the keys joined by `|`, as 8 lowercase hex digits. */
    val fingerprint: String = "${keys.size}-${fnv1a(keys.joinToString("|"))}"

    /** The shared index a displayed row stands for, or null for no row. */
    fun shared(displayed: Int): Int? = displayed.takeIf { it in keys.indices }

    /** The displayed row that shows a shared index, or null for no row. */
    fun displayed(shared: Int): Int? = shared.takeIf { it in keys.indices }
}

fun sharedRows(rows: List<LogRow>): SharedRows = SharedRows(rows)

/** A row's key: `w:<event>`, `p:<slot>:<ms>` at the pick's own `atSeconds` (not where its row
 *  sorts), or `e:<ms>` at the solve length. */
fun rowKey(row: LogRow): String = when (row) {
    is LogRow.Word -> "w:${row.event}"
    is LogRow.Pick -> "p:${row.pick.pick.slot}:${wholeMs(row.pick.pick.atSeconds)}"
    is LogRow.End -> "e:${wholeMs(row.t)}"
}

/** Seconds as sent to whole milliseconds, rounded to nearest on the 64-bit double: `1.005 * 1000` is
 *  `1004.9999999999999`, which truncation would make 1004. */
fun wholeMs(seconds: Double): Long = Math.round(seconds * 1000.0)

/** FNV-1a 32-bit over a string's UTF-8 bytes, unsigned, as 8 lowercase hex digits. */
fun fnv1a(text: String): String {
    var hash = 0x811c9dc5L
    for (byte in text.encodeToByteArray()) {
        hash = hash xor (byte.toLong() and 0xff)
        hash = (hash * 0x01000193L) and 0xffffffffL
    }
    return hash.toString(16).padStart(8, '0')
}
