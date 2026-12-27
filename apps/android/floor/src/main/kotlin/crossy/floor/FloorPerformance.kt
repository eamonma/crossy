// The whole floor performs: every puzzle the crew ever solved, one after another in the order they were, each
// square in its person's colour, and at the end all of those squares together make one of the crew's animals.
// Pure: how each slab stands at a moment of it.

package crossy.floor

import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/** [isCalm] for less motion: nothing turns over, and the picture comes and goes. */
class FloorPerformance(private val count: Int, private val isCalm: Boolean) {
    data class Slab(
        /** How much of its puzzle is in, and how far its colours have run together since. */
        val along: Float,
        val settled: Float,
        /** How high it stands, and how far it has turned over. */
        val up: Float,
        val turn: Float,
    )

    private var time = 0f

    /** 1 while it goes on, and quickly 0 once somebody touches the floor. */
    private var strength = 1f
    var isStopped = false
        private set

    /** How long the row of them takes and how long each one, and when that is over. */
    private val row = clamp(count * 0.32f, 0.6f, 8.6f)
    private val one = if (count < 30) 2.5f else 1.9f
    private val ends = if (isCalm) 0.1f else STARTS + row + one + 0.25f

    /** Puzzles that have begun. */
    var begun = 0
        private set

    internal val hasStarted: Boolean get() = time > 0

    fun stop() {
        isStopped = true
    }

    /** False once it is over. */
    fun step(dt: Float): Boolean {
        time += dt
        if (isStopped) {
            strength = max(0f, strength - dt * 3.6f)
        } else if (!isCalm) {
            begun = minOf(count, max(begun, floor((time - STARTS) / row * count).toInt() + 1))
        }
        return strength > 0 && time < ends + if (makesPicture) 3.5f else 0.4f
    }

    /** A picture wants enough slabs to be seen in. */
    private val makesPicture: Boolean get() = count >= 60

    /** How much of the last picture there is. */
    val picture: Float
        get() {
            if (!makesPicture) return 0f
            val t = time - ends
            return smooth(0f, 1f, t) * (1 - smooth(2.6f, 3.3f, t)) * strength
        }

    /** [covered] is how far up the table is. */
    fun slab(index: Int, covered: Float = 0f): Slab {
        if (isCalm) return Slab(1f, 1f, 0f, 0f)
        val place = index.toFloat() / max(1, count - 1)
        // First they turn over in one wave from the table, and come round with nothing on them.
        val turns = clamp((time - place * 0.62f) / 0.62f, 0f, 1f)
        val begins = STARTS + place * row
        val plays = clamp((time - begins) / one, 0f, 1f)
        val isBlank = turns > 0.5f
        // Quick at first and slower near the end, as somebody solving is not.
        val along = if (isBlank) 1 - (1 - plays).pow(1.6f) else 1f
        val rests = smooth(0f, 0.5f, time - begins - one)
        val bump = sin(HALF * clamp((time - begins) / 0.62f, 0f, 1f))
        val free = strength * clamp(1 - covered * FLAT_BY, 0f, 1f)
        return Slab(
            along = 1 - (1 - along) * strength,
            settled = if (isBlank) 1 - (1 - rests) * strength else 1f,
            up = max(0f, sin(HALF * turns) * 0.62f + bump * 0.2f) * free,
            turn = if (turns < 1) smooth(0f, 1f, turns) * TAU * free else 0f,
        )
    }

    private companion object {
        /** When the playing starts. */
        const val STARTS = 1.05f
        const val HALF = PI.toFloat()

        /** They are flat once the table is a fifth of its way up. */
        const val FLAT_BY = 5f
    }
}
