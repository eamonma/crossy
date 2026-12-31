// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn. It is heavy,
// runs on when let go fast, and then winds itself forward to today in one sweep. Past today and before the first
// puzzle there is nothing, so it leans that far and no more. A puzzle is there or not, with some give in between, so
// that a finger that rests between two moves neither. The twin of iOS FloorTurning, number for number. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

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

    /** It stays where it was sent. */
    private var isKept = false

    /** Where a hand has taken it, the leaning not counted. */
    private var taken = 0f
    private var from = 0f
    private var rest = 0f

    /** On its way by itself, from one place to another in so many seconds. */
    private class Sweep(val from: Float, val to: Float, val seconds: Float) {
        var gone = 0f
    }
    private var sweep: Sweep? = null

    /** How long the rim has been rocking. */
    private var rocking: Float? = null

    private val least: Float get() = radians(-count)

    /** The same as [shown], with how far it is on its way to the next. */
    val exact: Float get() = clamp(count + turn / TAU * PER_TURN, 0f, count.toFloat())

    /** It is turned back, is on its way, or a hand is on it. */
    val isAway: Boolean get() = turn != 0f || isHeld || sweep != null || isKept

    /** A finger is on it. */
    internal val isInHand: Boolean get() = isHeld

    /** It is where it will stay, for now. */
    internal val isSettled: Boolean get() = sweep == null && rocking == null && speed == 0f && (isHeld || isKept || turn == 0f)

    private fun count() {
        val exact = exact
        while (shown > 0 && exact <= shown - GOES) {
            shown--
            passed++
        }
        while (shown < count && exact >= shown + 1 - RETURNS) {
            shown++
            passed++
        }
    }
    internal fun takePassed(): Int = passed.also { passed = 0 }

    /** Whatever it was doing by itself, it does no more. */
    private fun stop() {
        sweep = null
        rocking = null
        speed = 0f
    }

    /** A finger on it, at this angle from its middle. */
    fun take(angle: Float) {
        stop()
        isHeld = true
        isKept = false
        from = angle
        taken = turn
    }

    /** The finger is there now, and the table does not go with it. */
    internal fun follow(angle: Float) {
        from = angle
    }

    /** The finger has gone to this angle. A finger is never quite still, so it pulls the table by a string so long. */
    fun drag(angle: Float, slack: Float = 0f) {
        if (!isHeld) return
        val way = (angle - from).IEEErem(TAU)
        val by = if (way > slack) way - slack else if (way < -slack) way + slack else return
        taken += by
        from += by
        fun lean(past: Float) = LEANS * (1 - exp(-past / 0.9f))
        turn = if (taken > 0) lean(taken) else if (taken < least) least - lean(least - taken) else taken
    }

    /** Let go, still turning at so many radians a second. */
    fun letGo(speed: Float) {
        stop()
        isHeld = false
        isKept = false
        rest = 0f
        this.speed = clamp(speed, -FASTEST, FASTEST)
    }

    /** Kept where this many puzzles are, until it is let go. */
    fun hold(shown: Int) {
        stop()
        isHeld = false
        isKept = true
        go(radians(shown.coerceIn(0, count) - count))
    }

    /** Longer for further, though a hundred puzzles are not waited for. */
    private fun go(to: Float) {
        val far = abs(to - turn)
        sweep = if (far == 0f) null else Sweep(turn, to, min(2.4f, 0.42f + 0.3f * sqrt(far)))
    }

    // It says that it turns

    internal val isRocking: Boolean get() = rocking != null
    internal fun rock() {
        if (count > 0 && !isAway) rocking = 0f
    }

    /** Any touch, and it goes home from where it is. */
    internal fun stopRocking() {
        val time = rocking ?: return
        if (time >= ROCKS_FOR * TURNS_AT) return
        // The way home from there, at the same height on the other side.
        rocking = ROCKS_FOR * (1 - time / ROCKS_FOR / TURNS_AT * (1 - TURNS_AT))
    }

    // Time

    /** Whether it still moves, or will. */
    fun step(dt: Float, isCalm: Boolean): Boolean {
        rocking?.let { time ->
            val now = time + dt
            // Back in less than half of it, and home a little more slowly.
            val along = now / ROCKS_FOR
            val out = if (along < TURNS_AT) swept(along / TURNS_AT) else 1 - swept((along - TURNS_AT) / (1 - TURNS_AT))
            rocking = if (now < ROCKS_FOR) now else null
            turn = if (now < ROCKS_FOR) -ROCKS * max(0f, out) else 0f
            return true
        }
        sweep?.let {
            it.gone += dt
            val along = min(1f, it.gone / it.seconds)
            if (along >= 1) sweep = null
            turn = if (along < 1) mix(it.from, it.to, along * along * (3 - 2 * along)) else it.to
            return true
        }
        if (isHeld || isKept || (turn == 0f && speed == 0f)) return false
        if (speed != 0f && !isCalm) {
            turn += speed * dt
            // A share of its speed each second, and a little always, which brings it to a stand.
            val fast = abs(speed)
            val loses = (fast * SLOWS_BY + SLOWS_ALWAYS + if (turn > 0) fast * 14 else 0f) * dt
            speed = if (fast <= loses) 0f else speed - loses * if (speed > 0) 1 else -1
            if (turn < least) {
                turn = least
                speed *= -0.25f
            }
            rest = if (turn > 0) WAITS else 0f
            return true
        }
        speed = 0f
        rest += dt
        if (rest >= WAITS) go(0f)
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
        private const val SLOWS_BY = 0.9f
        private const val SLOWS_ALWAYS = 1.5f
        private const val FASTEST = 26f

        /** The rim's hint: ten degrees back, which no puzzle goes for, the seconds it takes with the way home, and how
         *  much of those it is on its way back. */
        private const val ROCKS = 10 * TAU / 360
        private const val ROCKS_FOR = 0.6f
        private const val TURNS_AT = 0.42f

        private fun radians(puzzles: Int): Float = puzzles / PER_TURN * TAU
    }
}
