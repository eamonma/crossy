// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn. It is
// heavy, runs on when let go fast, and then winds itself forward to today. Past today and before the first puzzle
// there is nothing, so it leans that far and no more. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.abs
import kotlin.math.exp

class FloorTurning(private val count: Int) {
    /** Radians from today. Less than nothing is back. */
    var turn = 0f
        private set
    private var speed = 0f
    private var isHeld = false

    /** Where a hand has taken it, the leaning not counted. */
    private var taken = 0f
    private var from = 0f
    private var rest = 0f
    private var wants: Float? = null

    private val least: Float get() = -count / PER_TURN * TAU

    /** How many puzzles are shown, with the part of one that is coming or going. */
    val shown: Float get() = clamp(count + turn / TAU * PER_TURN, 0f, count.toFloat())

    /** It is turned back, is on its way, or a hand is on it. */
    val isAway: Boolean get() = turn != 0f || isHeld || wants != null

    /** A finger on it, at this angle from its middle. */
    fun take(angle: Float) {
        isHeld = true
        wants = null
        from = angle
        taken = turn
        speed = 0f
    }
    fun drag(angle: Float) {
        if (!isHeld) return
        taken += (angle - from).IEEErem(TAU)
        from = angle
        fun lean(past: Float) = LEANS * (1 - exp(-past / 0.9f))
        turn = if (taken > 0) lean(taken) else if (taken < least) least - lean(least - taken) else taken
    }

    /** Let go, still turning at so many radians a second. */
    fun letGo(speed: Float) {
        isHeld = false
        wants = null
        rest = 0f
        this.speed = clamp(speed, -26f, 26f)
    }

    /** Kept where this many puzzles are, until it is let go. */
    fun hold(shown: Int) {
        isHeld = false
        speed = 0f
        wants = (shown.coerceIn(0, count) - count) / PER_TURN * TAU
    }

    /** Whether it still moves, or will. */
    fun step(dt: Float, isCalm: Boolean): Boolean {
        wants?.let { to ->
            val by = to - turn
            turn = if (isCalm || abs(by) < 0.001f) to else turn + by * (1 - exp(-dt * 7))
            return by != 0f
        }
        if (isHeld || (turn == 0f && speed == 0f)) return false
        if (abs(speed) > 0.35f && !isCalm) {
            speed *= exp(-dt * 1.15f)
            turn += speed * dt
            if (turn > 0) {
                speed *= exp(-dt * 14)
                if (speed < 0.6f) speed = 0f
            }
            if (turn < least) {
                turn = least
                speed *= -0.25f
            }
            rest = 0f
            return true
        }
        speed = 0f
        rest += dt
        val rate = if (turn > 0) 9f else 3.4f * clamp((rest - WAITS) / WAITS, 0f, 1f)
        turn *= exp(-dt * rate)
        if (abs(turn) < 0.003f) turn = 0f
        return true
    }

    companion object {
        /** Puzzles in one turn. */
        const val PER_TURN = 12f

        /** How far it leans where there is nothing more, and how long it waits, once still, before it winds forward. */
        private const val LEANS = 0.5f
        private const val WAITS = 0.7f
    }
}
