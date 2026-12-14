// What a clear tap on the log lands on (design/post-game/ENDGAME-SURFACE.md section 2.4). The log
// takes one gesture: a drag scrolls wherever it starts, and only a clear tap acts, read from where
// the rows are drawn, so no row carries a control of its own that could take the touch from the
// drag. Pure. Twin of apps/ios Sources/CrossyUI/EndgameTouch.swift's `target`.

package crossy.store.endgame

/** A rectangle in the log's own space. */
data class LogRect(val left: Double, val top: Double, val right: Double, val bottom: Double) {
    val midY: Double get() = (top + bottom) / 2
}

/** A row as drawn, in the log's own space: its span down the log, and for a word row each word's
 *  frame (its tag and chips). A sentence row and the end row have no words. */
data class DrawnRow(val top: Double, val bottom: Double, val words: List<LogRect>?)

sealed interface LogTarget {
    /** A word row: open the word at `word` in it. */
    data class Word(val row: Int, val word: Int) : LogTarget

    /** A sentence row or the end row: go to that moment. */
    data class Moment(val row: Int) : LogTarget
}

/** A clear tap: under [TAP_SLOP_DP] of travel and lifted before [TAP_MS], the board's own tap. A
 *  slow press that never moves does nothing. */
fun isLogTap(distanceDp: Double, durationMs: Long): Boolean = distanceDp < TAP_SLOP_DP && durationMs < TAP_MS

/** What a tap at (`x`, `y`) in the log's space lands on, or null past either end of the log. */
fun logTarget(x: Double, y: Double, rows: List<DrawnRow>): LogTarget? {
    val i = rows.indexOfFirst { y >= it.top && y <= it.bottom }
    if (i < 0) return null
    val words = rows[i].words ?: return LogTarget.Moment(i)
    return LogTarget.Word(i, wordAt(x, y, words) ?: 0)
}

/** The word a tap in a row means: the tapped line decides first, then the word on it nearest the
 *  tap. The row's time, its gaps and its trailing space all count. */
fun wordAt(x: Double, y: Double, frames: List<LogRect>): Int? {
    val nearest = frames.indices.minByOrNull { outside(y, frames[it].top, frames[it].bottom) } ?: return null
    val line = frames[nearest].midY
    return frames.indices
        .filter { frames[it].top <= line && line <= frames[it].bottom }
        .minByOrNull { outside(x, frames[it].left, frames[it].right) }
}

/** How far `v` lies outside `lo..hi`, or 0 inside it. */
private fun outside(v: Double, lo: Double, hi: Double): Double = if (v < lo) lo - v else if (v > hi) v - hi else 0.0
