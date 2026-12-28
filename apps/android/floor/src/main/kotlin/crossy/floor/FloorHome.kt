// How a puzzle goes from the hand back to its place: one movement, by one clock. It starts from where it is and as fast as
// it was going, sets off at once, and comes to a stand where it lay. Down, round to flat, level, whole again and as large
// as it was, each slows to nothing, and nothing happens at the end (design/crews/PUZZLE-IN-HAND.md). Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

internal class FloorHome(held: FloorHeld) {
    /** One thing on its way to nothing: where it was, and how fast it was going. */
    private class Way(private val from: Float, private val speed: Float) {
        /** Where it is after a share [s] of so many seconds. Its speed at the start is the one it had, and at the end it has
         *  neither speed nor push. */
        fun at(s: Float, seconds: Float): Float {
            if (s >= 1) return 0f
            val s2 = s * s
            val s3 = s2 * s
            val left = 1 - s
            return from * (1 - s3 * (10 - 15 * s + 6 * s2)) + speed * seconds * (s - s3 * (6 - 8 * s + 3 * s2)) -
                from * EAGER * s2 * left * left * left
        }
    }

    // From a hand that throws it up it would go out of the reader's sight first.
    private val up = Way(held.up, clamp(held.rise.speed, -8f, 4f))
    private val turn = Way(held.turn, held.turning.speed)
    private val tip = Way(held.tipped, held.tipping.speed)
    private val effort = held.effort
    private val along = held.along
    private val settled = held.settled

    // Not far up yet, it has less of a way to go.
    private val seconds = DOWN * max(0.55f, sqrt(clamp(held.up, 0f, 1f))) + TURNING * min(1f, abs(held.turn) / PI.toFloat())
    private var time = 0f
    private var hasTouched = false

    /** True once, as it touches the floor. */
    fun touches(held: FloorHeld): Boolean {
        if (hasTouched || held.up >= TOUCHES) return false
        hasTouched = true
        return true
    }

    /** False until it is down. */
    fun step(dt: Float, held: FloorHeld, isCalm: Boolean): Boolean {
        time += dt
        val s = min(1f, time / seconds)
        if (isCalm) {
            // No swing, and it does not set off: it sinks to its place, as everything does with less motion.
            for (one in arrayOf(held.rise, held.turning, held.tipping)) one.step(0f, SINKS_HZ, 1f, dt)
        } else {
            val flat = seconds * FLAT
            held.rise.goTo(max(0f, up.at(s, seconds)), dt)
            held.turning.goTo(turn.at(time / flat, flat), dt)
            held.tipping.goTo(tip.at(time / flat, flat), dt)
        }
        val whole = swept(min(1f, s / WHOLE))
        held.giving.at = effort * (1 - whole)
        held.along = along + (1 - along) * whole
        held.settled = settled + (1 - settled) * swept(clamp((s - 0.3f) / WHOLE, 0f, 1f))
        return if (isCalm) held.up <= 0.001f else s >= 1
    }
    private fun Spring.goTo(to: Float, dt: Float) {
        speed = (to - at) / dt
        at = to
    }

    companion object {
        /** Seconds the way down takes, and so many more for a whole half turn. */
        private const val DOWN = 0.44f
        private const val TURNING = 0.12f

        /** How hard it sets off: a thing let go does not wait. */
        private const val EAGER = 4f

        /** The share of that by which it is flat, and by which its squares are on and it has let go of a press. */
        private const val FLAT = 0.85f
        private const val WHOLE = 0.6f

        /** How far up it is when it touches, and how hard it does. */
        private const val TOUCHES = 0.012f
        const val SOFTLY = 0.1f

        /** With less motion it sinks, this quickly. */
        private const val SINKS_HZ = 2.5f
    }
}
