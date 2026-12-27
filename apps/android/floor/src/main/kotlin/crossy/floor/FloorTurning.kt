// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn. It is heavy,
// runs on when let go fast, and then winds itself forward to today in one sweep. Past today and before the first
// puzzle there is nothing, so it leans that far and no more. A puzzle is there or not, with some give in between, so
// that a finger that rests between two moves neither. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

class FloorTurning(private val count: Int) {
    /** Radians from today. Less than nothing is back. */
    var turn = 0f
        private set(value) {
            field = value
            count()
        }

    /** How many puzzles are shown. */
    var shown = count
        private set

    /** How many have gone or come since this was last asked. */
    private var passed = 0
    private var speed = 0f
    private var isHeld = false

    /** Where a hand has taken it, the leaning not counted. */
    private var taken = 0f
    private var from = 0f
    private var rest = 0f
    private var wants: Float? = null

    /** Where it winds forward from, and how far through that it is, 0 to 1. */
    private var sweeps: Float? = null
    private var along = 0f

    /** Seconds into turning by itself to show that it does. */
    private var shows: Float? = null

    private val least: Float get() = -count / PER_TURN * TAU

    /** The same as [shown], with how far it is on its way to the next. */
    val exact: Float get() = clamp(count + turn / TAU * PER_TURN, 0f, count.toFloat())

    /** It is turned back, is on its way, or a hand is on it. */
    val isAway: Boolean get() = turn != 0f || isHeld || wants != null || shows != null

    private fun count() {
        val exact = exact
        while (exact < shown - GOES && shown > 0) {
            shown--
            passed++
        }
        while (exact > shown + 1 - RETURNS && shown < count) {
            shown++
            passed++
        }
        // At either end there is nothing further to turn to.
        if (exact <= 0f && shown > 0 || exact >= count && shown < count) {
            passed += abs(shown - exact.toInt())
            shown = exact.toInt()
        }
    }
    internal fun takePassed(): Int = passed.also { passed = 0 }

    /** A finger on it, at this angle from its middle. */
    fun take(angle: Float) {
        isHeld = true
        wants = null
        sweeps = null
        shows = null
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
        sweeps = null
        rest = 0f
        this.speed = clamp(speed, -26f, 26f)
    }

    /** Kept where this many puzzles are, until it is let go. */
    fun hold(shown: Int) {
        isHeld = false
        sweeps = null
        shows = null
        speed = 0f
        wants = (shown.coerceIn(0, count) - count) / PER_TURN * TAU
    }

    /** It turns back a little by itself, as far as the last puzzle, and home again. */
    internal fun show() {
        if (!isAway && count > 0) shows = 0f
    }
    internal fun stopShowing() {
        if (shows == null) return
        shows = null
        letGo(0f)
        rest = WAITS
    }
    internal val isShowing: Boolean get() = shows != null

    /** Whether it still moves, or will. */
    fun step(dt: Float, isCalm: Boolean): Boolean {
        shows?.let { time ->
            val now = time + dt
            val t = now / SHOWS
            // Out and back, and a moment out there.
            turn = if (t < 1) -PEEKS * max(0f, sin(PI.toFloat() * smooth(0f, 1f, t))).pow(0.8f) else 0f
            shows = if (t < 1) now else null
            return true
        }
        wants?.let { to ->
            val by = to - turn
            if (by == 0f) return false
            turn = if (isCalm || abs(by) < 0.001f) to else turn + by * (1 - exp(-dt * 7))
            return true
        }
        if (isHeld || (turn == 0f && speed == 0f)) return false
        if (speed != 0f && !isCalm) {
            // As the crystal does: most of a share of its speed a second, and as much again however slow it goes, so
            // that it comes down to nothing and does not stop all at once.
            val fast = abs(speed)
            speed *= max(0f, fast * exp(-dt * 1.15f) - dt * 0.9f) / fast
            turn += speed * dt
            if (turn > 0) {
                speed *= exp(-dt * 14)
                if (abs(speed) < 0.6f) speed = 0f
            }
            if (turn < least) {
                turn = least
                speed *= -0.25f
            }
            rest = 0f
            return true
        }
        speed = 0f
        if (turn > 0) {
            turn = if (turn < 0.003f) 0f else turn * exp(-dt * 9)
            return true
        }
        rest += dt
        if (rest < WAITS) return true
        val start = sweeps ?: turn.also {
            sweeps = it
            along = 0f
        }
        // Longer for further, though a hundred puzzles are not waited for.
        along += dt / clamp(0.55f + 0.28f * abs(start).pow(0.6f), 0.7f, 2.4f)
        turn = if (along >= 1) 0f else start * (1 - smooth(0f, 1f, along))
        if (along >= 1) sweeps = null
        return true
    }

    companion object {
        /** Puzzles in one turn. */
        const val PER_TURN = 12f

        /** How far on its way a puzzle goes, and how far on its way back it is there again. */
        private const val GOES = 0.65f
        private const val RETURNS = 0.35f

        /** How far it leans where there is nothing more, and how long it waits, once still, before it winds forward. */
        private const val LEANS = 0.5f
        private const val WAITS = 0.7f

        /** How far it turns to show that it does, a little more than one puzzle takes, and in how many seconds. */
        private const val PEEKS = 0.8f / PER_TURN * TAU
        private const val SHOWS = 1.9f
    }
}
