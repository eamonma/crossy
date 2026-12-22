// The duck (design/solve/FLARE.md F9): for about a second the board steps back so a few squares can
// come forward. It is a state of the board, not of any one feature. A request names the squares that
// stay forward and how long they hold; one duck runs at a time, and a newer request replaces the one
// running. The viewer's own word and square always stay forward, so nobody loses their place. The
// flare is its only caller; a clue that names another clue makes the board step back by a rule of its
// own, for as long as the clue is open (Salience.kt).
//
// What steps back is the board's treatments (other cursors, highlights, stickers, square grounds),
// never a letter: the grid multiplies its coats by [treatment] and sinks the squares toward the
// blocks (FlarePaint.duckedSquare), and the letters draw over both at full ink. Under Reduce Motion
// there is no duck at all (F17).

package crossy.ui

import kotlin.math.max

data class BoardDuck(
    /** The squares the running duck keeps forward; empty when none runs. */
    val forward: Set<Int> = emptySet(),
    /** When the running duck began, on the reactionNow() clock; null when none runs. */
    val startedAt: Double? = null,
    val holdSeconds: Double = HOLD_SECONDS,
) {
    /** What a caller asks for: the squares that stay forward, and how long the board holds back. */
    data class Request(val forward: Set<Int>, val holdSeconds: Double = HOLD_SECONDS)

    /** [request] replaces whatever runs. Under Reduce Motion nothing runs: the board never dips. */
    fun requested(request: Request, now: Double, reduceMotion: Boolean = false): BoardDuck =
        if (reduceMotion) BoardDuck() else BoardDuck(request.forward, now, max(0.0, request.holdSeconds))

    /** How far the board has stepped back, 0 (not at all) to 1: eased down, held, eased back. */
    fun depth(now: Double): Float {
        val start = startedAt ?: return 0f
        val t = now - start
        return when {
            t <= 0.0 -> 0f
            t < DOWN_SECONDS -> easeOut(t / DOWN_SECONDS)
            t < DOWN_SECONDS + holdSeconds -> 1f
            t < DOWN_SECONDS + holdSeconds + BACK_SECONDS -> 1f - easeInOut((t - DOWN_SECONDS - holdSeconds) / BACK_SECONDS)
            else -> 0f
        }
    }

    /** When the board is whole again, or null when nothing runs. */
    fun endsAt(): Double? = startedAt?.let { it + DOWN_SECONDS + holdSeconds + BACK_SECONDS }

    fun isRunning(now: Double): Boolean = endsAt()?.let { now < it } ?: false

    /** Whether [cell] stays forward: a requested square, or the viewer's own word or square. */
    fun isForward(cell: Int, viewerWord: Set<Int>, viewerSquare: Int?): Boolean =
        cell in forward || cell in viewerWord || cell == viewerSquare

    companion object {
        const val DOWN_SECONDS: Double = 0.15
        const val HOLD_SECONDS: Double = 0.6
        const val BACK_SECONDS: Double = 0.25

        /** How much of a treatment's strength is taken away at full depth. A trace stays, so a friend's
         *  cursor dims rather than vanishes. */
        const val TREATMENT_DIP: Float = 0.72f

        /** A treatment's strength at [depth]: 1 at rest, a trace at full depth. */
        fun treatment(depth: Float): Float = 1f - TREATMENT_DIP * depth.coerceIn(0f, 1f)

        internal fun easeOut(x: Double): Float = (1.0 - (1.0 - x) * (1.0 - x)).toFloat()

        internal fun easeInOut(x: Double): Float =
            (if (x < 0.5) 2 * x * x else 1 - (-2 * x + 2) * (-2 * x + 2) / 2).toFloat()
    }
}
