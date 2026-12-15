// The finish wake's decision and its beats: once per game, on a finish seen live, the black square
// beside the last square filled opens its eyes, looks at it, holds, and closes; then the board is the
// board again. The Kotlin twin of apps/web/src/crosstopher/wakeChooser.ts and the iOS
// CrosstopherWake.swift, held to vectors/crosstopher/finish-wake.json. He never reacts to letters,
// checks or reveals: the only inputs are the live completion edge (the celebration gate's one firing,
// INV-3), the finishing square (GameStore's finalCell) and the board's blocks. Pure.

package crossy.design.crosstopher

import kotlin.math.abs
import kotlin.math.sqrt

data class FinishWake(
    val block: Int,
    val cell: Int,
    /** Where he looks: the finishing square, as a gaze vector. */
    val gaze: Vec2,
)

object FinishWakeChooser {
    /** In cells: a square next door draws a clear sideways look, a diagonal one the full stop. */
    const val REACH_CELLS = 1.2

    /** The block beside `cell`: the nearest black square by distance between centres. Ties go to the
     *  block in the cell's own row, then to the one on its left (so he looks across at the square, the
     *  way the icon looks at the gold), then to the lower index. Null with no block. */
    fun block(cols: Int, blocks: Set<Int>, beside: Int): Int? {
        val r0 = beside / cols
        val c0 = beside % cols
        fun key(b: Int): DoubleArray {
            val r = b / cols
            val c = b % cols
            val d = sqrt(((r - r0) * (r - r0) + (c - c0) * (c - c0)).toDouble())
            return doubleArrayOf(d, if (r == r0) 0.0 else 1.0, if (c < c0) 0.0 else 1.0, b.toDouble())
        }
        fun less(a: DoubleArray, b: DoubleArray): Boolean {
            for (i in a.indices) if (abs(a[i] - b[i]) > 1e-9) return a[i] < b[i]
            return false
        }
        var best: Int? = null
        var bestKey: DoubleArray? = null
        for (b in blocks) {
            val k = key(b)
            if (bestKey == null || less(k, bestKey)) {
                best = b
                bestKey = k
            }
        }
        return best
    }

    /** Whether he wakes, and where. `bloom` is the live completion edge (false for a room opened
     *  finished); `finalCell` is null when the finish came by snapshot. */
    fun wake(bloom: Boolean, finalCell: Int?, reduce: Boolean, cols: Int, blocks: Set<Int>): FinishWake? {
        if (!bloom || reduce || finalCell == null) return null
        val block = block(cols, blocks, finalCell) ?: return null
        val dx = finalCell % cols - block % cols
        val dy = finalCell / cols - block / cols
        return FinishWake(
            block = block,
            cell = finalCell,
            gaze = CrosstopherRig.gazeToward(dx.toDouble(), dy.toDouble(), REACH_CELLS),
        )
    }
}

/** Which board wake: the finish wake, or the milestone glance (not yet drawn on Android). */
enum class WakeKind { FINISH, MILESTONE }

/** The board wakes' beats, as the web plays them (wakeBeats.ts), held to vectors/crosstopher/
 *  wake-beats.json: he lifts, one eye opens, he looks, closes, settles. The finish wake holds the look
 *  about seven seconds (the owner's "6 to 8", 2026-12-14); the milestone glance is about a second.
 *  Pure over elapsed seconds, the MosaicEnvelope pattern. */
object FinishWakeBeats {
    enum class Phase { ENTER, WAKING, LOOK, CLOSE, LEAVE }

    /** A kind's beat boundaries and end, seconds from the wake's start. */
    private class Beats(val waking: Double, val look: Double, val close: Double, val leave: Double, val done: Double)

    private fun beats(kind: WakeKind): Beats = when (kind) {
        WakeKind.FINISH -> Beats(waking = 0.3, look = 0.72, close = 7.3, leave = 7.65, done = 7.95)
        WakeKind.MILESTONE -> Beats(waking = 0.12, look = 0.3, close = 0.65, leave = 0.7, done = 1.0)
    }

    /** When the finish wake's layer unmounts. */
    const val DURATION = 7.95

    /** When a wake of `kind`'s layer unmounts. */
    fun duration(kind: WakeKind): Double = beats(kind).done

    /** When he lifts out of his cell, seconds. */
    const val LIFT_AT = 0.05

    /** The lift's ease, seconds (a strong ease-out, as on the web: cubic-bezier(0.16, 1, 0.3, 1)). */
    const val LIFT_DURATION = 0.24

    /** His lean while lifted, degrees. */
    const val LIFT_DEGREES = -4.0

    /** From this cell size, in dp, he is the rendered tile; below it, a flat face. */
    const val GLAZE_AT = 56.0

    fun phase(elapsed: Double, kind: WakeKind = WakeKind.FINISH): Phase {
        val b = beats(kind)
        return when {
            elapsed < b.waking -> Phase.ENTER
            elapsed < b.look -> Phase.WAKING
            elapsed < b.close -> Phase.LOOK
            elapsed < b.leave -> Phase.CLOSE
            else -> Phase.LEAVE
        }
    }

    fun expression(p: Phase): CrosstopherExpression = when (p) {
        Phase.ENTER, Phase.CLOSE, Phase.LEAVE -> CrosstopherExpression.ASLEEP
        Phase.WAKING -> CrosstopherExpression.WAKING
        Phase.LOOK -> CrosstopherExpression.WATCHING
    }

    /** Whether he stands lifted out of his cell (tilted, his cell's frame showing). */
    fun lifted(elapsed: Double, kind: WakeKind = WakeKind.FINISH): Boolean =
        elapsed >= LIFT_AT && elapsed < duration(kind) && phase(elapsed, kind) != Phase.LEAVE
}
