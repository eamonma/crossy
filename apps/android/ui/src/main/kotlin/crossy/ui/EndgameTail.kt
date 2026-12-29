// The timeline past its last row (design/post-game/ENDGAME.md section 5.10). Under Finished board come what
// everyone was like and the next puzzle, on the same page and under the same finger (EndgamePage), so the page
// can be drawn further up than the log goes. The log's own place, and the board read off it, stop at the last
// row: past it the board is finished.
//
// At rest the page is drawn up until Finished board stands one row down from the top, the row before it in
// sight and fading above it, which is how the page says that it goes up. Pure: the page's measures in, places
// out, in pixels past the log's last row.

package crossy.ui

import crossy.store.endgame.rowNearest
import kotlin.math.abs
import kotlin.math.sign

/** How far the page is drawn up at rest ([home]), and at its end ([most]). */
internal data class EndgameTail(val home: Float, val most: Float) {
    /** Where a page standing at `past` stands once its measures change from `was`. */
    fun keeps(past: Float, was: EndgameTail): Float = if (past <= was.home + 0.5f) home else past.coerceIn(home, most)

    companion object {
        /** Nothing under Finished board: it stands on the line, as every other row does. */
        val NONE = EndgameTail(0f, 0f)

        /** How much of the page the row before keeps, however short the page. */
        private const val PEEK = 0.15f

        /** [view] is the page's height and [line] where a row at rest is read; [row] the height of the row before
         *  Finished board, [end] Finished board's own, and [tail] of what follows it. The start of what follows
         *  has [least] in sight, for which a tall row before gives way, and its end stands [air] over the page's
         *  foot. */
        fun of(view: Float, line: Float, row: Float, end: Float, tail: Float, least: Float, air: Float): EndgameTail {
            if (tail <= 0f) return NONE
            val peek = minOf(row, maxOf(view - end - least, view * PEEK))
            val home = maxOf(0f, line - end / 2 - peek)
            return EndgameTail(home, maxOf(home, line + end / 2 + tail - (view - air)))
        }
    }
}

/** The page as one length, from the log's first row to the end of what follows its last. */
internal class EndgamePageTrack(private val centres: DoubleArray, val tail: EndgameTail) {
    private val first: Double get() = centres.firstOrNull() ?: 0.0
    private val end: Double get() = centres.lastOrNull() ?: 0.0

    /** How far down the page its last row is. */
    val last: Float get() = (end - first).toFloat()

    /** How far the page scrolls. */
    val length: Float get() = last + tail.most

    /** How far down the page is with the log at [y] and the page drawn up by [past]. */
    fun offset(y: Double, past: Float): Float = (y - first).toFloat() + past

    /** A place on the log, which stops at the last row, and how far past that row the page is drawn up: null while
     *  the log is short of it. */
    data class Place(val y: Double, val past: Float?)

    fun place(offset: Float): Place = if (offset < last) Place(first + offset, null) else Place(end, offset - last)

    data class Rest(val offset: Float, val row: Int)

    /** Where a page on its way to [offset] comes to rest: on the nearest row, at home on the last one, and after
     *  that wherever it was going. */
    fun rest(offset: Float): Rest {
        val finish = maxOf(0, centres.size - 1)
        val row = if (offset >= last) finish else rowNearest(centres, first + offset)
        if (row != finish) return Rest((centres[row] - first).toFloat(), row)
        return Rest(offset.coerceIn(last + tail.home, length), finish)
    }

    /** How far a page thrown from [at], which by itself would go [decay] further, is left to its own speed. In
     *  the log that is until it is [snap] short of the row it rests on. Among what follows it is all the way, and
     *  so it is for a throw past an end, which has to run into it. */
    fun approach(at: Float, decay: Float, snap: Float): Float {
        val aim = at + decay
        val rest = rest(aim).offset
        if (aim < 0f || aim > length || rest == aim) return decay
        val left = rest - at
        if (left * decay <= 0f) return 0f
        return sign(left) * maxOf(0f, abs(left) - snap).coerceAtMost(abs(decay))
    }
}

/** Where something after the last row stands, from the top of what follows. */
internal data class TailEdges(val head: Float, val foot: Float)

internal object TailHold {
    /** How much further up the page goes as a pressed thing opens and another closes over it. What was pressed
     *  keeps its place, and the page goes up with what opens for as much of it as is out of sight ([under] the
     *  page's foot), with its head still on the page ([room] over it). */
    fun shift(was: TailEdges, now: TailEdges, under: Float, room: Float): Float {
        val grew = (now.foot - now.head) - (was.foot - was.head)
        return now.head - was.head + maxOf(0f, minOf(under, room, grew))
    }
}
