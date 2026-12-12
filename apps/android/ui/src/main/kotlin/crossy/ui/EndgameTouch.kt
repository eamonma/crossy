// What a touch on the record means (design/post-game/ENDGAME-SURFACE.md section 2.4), and the record
// as a screen reader reaches it (section 3). Pure: numbers and drawn frames in, meanings out. The
// twin of the iOS EndgameTouch, in pixels.
//
// The log takes one gesture. A drag scrolls wherever it started, handed to the log past touch slop;
// one that lifts short and still is a tap, and where it landed is read from where the rows are drawn.
// No row carries a tap handler of its own, so no row decides what a touch on it means.

package crossy.ui

import crossy.store.endgame.LogRow
import crossy.store.endgame.clockDigits
import crossy.ui.copy.Copy

internal object EndgameTouch {
    /** A clear tap travels less than [slop] pixels ([PlayFeel.TAP_DP]) and lifts inside
     *  [PlayFeel.TAP_MS]: the board's own tap. A slow press that never moves is no tap. */
    fun isTap(travel: Float, durationMs: Long, slop: Float): Boolean = travel < slop && durationMs < PlayFeel.TAP_MS

    /** A point on the record, read in the log: `lineY` is where the line sits on the record and
     *  `logY` the place on the log drawn under it. */
    fun logY(y: Float, lineY: Float, logY: Double): Float = (y - lineY + logY).toFloat()

    /** A drawn frame in the log's own space. */
    data class Frame(val left: Float, val top: Float, val right: Float, val bottom: Float)

    /** A row as drawn, in the log's own space: its span down the log, and for a word row each word's
     *  frame (its tag and tiles). A sentence row and the end row have no words. */
    data class DrawnRow(val top: Float, val bottom: Float, val words: List<Frame>?)

    /** What a clear tap on the log lands on. */
    sealed interface Target {
        /** A word row: open the word at [word] in it. */
        data class Word(val row: Int, val word: Int) : Target

        /** A sentence row or the end row: go to that moment. */
        data class Moment(val row: Int) : Target
    }

    fun target(x: Float, y: Float, rows: List<DrawnRow>): Target? {
        val i = row(y, rows) ?: return null
        val words = rows[i].words ?: return Target.Moment(i)
        return Target.Word(i, word(x, y, words) ?: 0)
    }

    /** The row whose span holds `y`, or none past either end of the log. */
    fun row(y: Float, rows: List<DrawnRow>): Int? =
        rows.indexOfFirst { y >= it.top && y <= it.bottom }.takeIf { it >= 0 }

    /** The word a tap in a row means: the tapped line decides first, then the word on it nearest the
     *  tap. The row's time, its gaps and its trailing space all count, so a tap anywhere on a word
     *  row opens a word. */
    fun word(x: Float, y: Float, frames: List<Frame>): Int? {
        val nearest = frames.indices.minByOrNull { outside(y, frames[it].top, frames[it].bottom) } ?: return null
        val line = (frames[nearest].top + frames[nearest].bottom) / 2
        return frames.indices
            .filter { frames[it].top <= line && line <= frames[it].bottom }
            .minByOrNull { outside(x, frames[it].left, frames[it].right) }
    }

    /** How far `v` lies outside `lo..hi`, or 0 inside it. */
    private fun outside(v: Float, lo: Float, hi: Float): Float = if (v < lo) lo - v else if (v > hi) v - hi else 0f
}

/** One row of the record as a screen reader reaches it: every row one element, in the log's order.
 *  A word row is a button that names its words and opens the first; each further word is an action
 *  of its own. A sentence row and the end row read their time and sentence, and go there. */
internal data class EndgameSpokenRow(val row: Int, val kind: Kind, val label: String, val actions: List<Action>) {
    enum class Kind { WORD, MOMENT }

    /** A further word's action: its spoken name and the word's place in its row. */
    data class Action(val name: String, val word: Int)

    companion object {
        fun rows(rows: List<LogRow>): List<EndgameSpokenRow> = rows.mapIndexed { i, row ->
            when (row) {
                is LogRow.Word -> {
                    // A word names nobody: its clue's name and what pressing it does.
                    val names = row.words.map {
                        Copy.solve.clueName(number = it.clue.number, direction = directionWire(it.clue.direction))
                    }
                    EndgameSpokenRow(
                        row = i,
                        kind = Kind.WORD,
                        label = Copy.endgame.log.openWord(label = CopyLists.series(names)),
                        actions = names.indices.drop(1).map { Action(Copy.endgame.log.openNamed(label = names[it]), it) },
                    )
                }
                is LogRow.Pick, is LogRow.End -> EndgameSpokenRow(i, Kind.MOMENT, moment(row), emptyList())
            }
        }

        /** A moment as spoken: its time and its sentence, or the finished board. */
        fun moment(row: LogRow): String =
            "${clockDigits(row.t)}, ${if (row is LogRow.Pick) row.pick.text else Copy.endgame.log.finished}"
    }
}
