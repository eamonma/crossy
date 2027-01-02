// How the board stands while an ending is on it, by the ending's one clock: how solid it is, whether it has stepped back
// so that what passes its grid can be seen, and how it goes as the finish comes. Pure. Times are in seconds on the room's
// clock, and the twin of iOS EndingMotion.

package crossy.ui.ending

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.ui.geometry.Rect
import crossy.boards.lessMotion
import crossy.ui.GridCamera
import crossy.ui.ending.EndingPiece.Leaves
import crossy.ui.pictures.BoardReach

/** An ending on the board. [again] where somebody asked for it again, and [isStill] where its last moment is laid over
 *  the board and nothing moves. */
internal data class EndingPlay(val startedAt: Double, val again: Boolean, val isStill: Boolean)

/** [length] is the piece's, in ms. [left] is when it was over or skipped. */
internal data class EndingMotion(val play: EndingPlay, val length: Double, val reach: BoardReach, val leaves: Leaves, val left: Double? = null) {
    /** How far into the play it is, in ms. It stops where it was left. */
    fun ms(now: Double): Double = ((minOf(now, left ?: now) - play.startedAt) * 1000).coerceAtLeast(0.0)

    private val wavesOut: Boolean
        get() = !play.isStill && when (leaves) {
            Leaves.IN_A_WAVE -> true
            Leaves.IN_A_WAVE_IF_WHOLE -> !isSkipped
            Leaves.FADING -> false
        }
    private val isSkipped: Boolean get() = left != null && ms(left) < length - 1

    /** How long it takes to go. */
    val goes: Double
        get() = when {
            wavesOut -> WAVE_AFTER + WAVE
            play.isStill -> STILL_GOES
            leaves == Leaves.IN_A_WAVE_IF_WHOLE -> CUT
            else -> FADE
        }

    fun opacity(now: Double): Double {
        val since = now - play.startedAt
        val came = if (play.isStill) lessMotion(since * 1000) else InOut.at(since / FADE)
        if (left == null || wavesOut) return came
        return came * (1 - ((now - left) / goes).coerceIn(0.0, 1.0))
    }

    /** Along the board's diagonal, 0 at its first square's corner and 1 at its last's: clear up to the one and whole from
     *  the other on. Null while none of it has gone. */
    fun edge(now: Double): ClosedFloatingPointRange<Double>? {
        if (left == null || !wavesOut) return null
        val u = ((now - left - WAVE_AFTER) / WAVE).coerceIn(0.0, 1.0)
        return 2 * u - 0.485..2 * u - 0.086
    }

    /** How far the board has stepped back, 0 at its place. */
    fun stepped(now: Double): Double {
        if (!reach.passes) return 0.0
        if (play.isStill) return 1.0
        val ms = ms(now)
        val far = Away.at(ms / AWAY_MS) * (1 - Back.at((ms - length) / BACK_MS))
        // Skipped on the way, it goes home as the last board goes.
        return if (left == null) far else far * (1 - Back.at((now - left) / FADE))
    }

    companion object {
        /** One that passes the grid takes this long to come back to its place. */
        const val BACK_MS = 600.0
        private const val AWAY_MS = 1100.0
        private const val FADE = 0.32
        private const val STILL_GOES = 0.24
        private const val CUT = 0.16
        private const val WAVE_AFTER = 0.18
        private const val WAVE = 2.1

        private val InOut = CubicBezierEasing(0.42f, 0f, 0.58f, 1f)
        private val Away = CubicBezierEasing(0.5f, 0f, 0.16f, 1f)
        private val Back = CubicBezierEasing(0.5f, 0f, 0.2f, 1f)
        private fun Easing.at(t: Double): Double = transform(t.coerceIn(0.0, 1.0).toFloat()).toDouble()

        /** Air round a board that has stepped back, in dp. */
        private const val AIR = 10f

        /** The board with all that passes its grid in the [room] there is (dp), in the middle as far as that allows, and
         *  never larger than at its place. */
        fun steppedBack(home: GridCamera, rows: Int, cols: Int, reach: BoardReach, room: Rect): GridCamera {
            val inner = room.deflate(AIR)
            val (width, height) = GridCamera.boardWidth(cols) to GridCamera.boardHeight(rows)
            if (inner.width <= 0 || inner.height <= 0) return home
            val scale = minOf(home.scale, inner.width / (width + reach.left + reach.right), inner.height / (height + reach.top + reach.bottom))
            fun place(at: Float, grid: Float, before: Float, after: Float, from: Float, to: Float): Float {
                // About the middle it has at its place, and then as far from there as it has to be for both ends to be seen.
                val middle = at + grid * (home.scale - scale) / 2
                return maxOf(from + before * scale, minOf(to - (grid + after) * scale, middle))
            }
            return GridCamera(
                scale,
                place(home.offsetX, width, reach.left, reach.right, inner.left, inner.right),
                place(home.offsetY, height, reach.top, reach.bottom, inner.top, inner.bottom),
            )
        }
    }
}
