// The crystal itself: a heavy piece of glass. It comes after a finger and goes on when it is let go. What it meets
// on the way is the world's (FloorWorld).

package crossy.floor

import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

class FloorCrystal {
    /** Its foot's middle, how fast that goes, in places, and how high it stands. */
    var at = V2.ZERO
        internal set
    var speed = V2.ZERO
        internal set
    internal val rise = Spring()
    val high: Float get() = rise.at

    /** In its own place, or on its way down on to it. */
    var isOnTable = true
        internal set
    internal var isLanding = false

    /** Where the finger would have it, while one does. */
    internal var hold: V2? = null

    /** Where it goes by itself. */
    internal var goal: V2? = null

    /** How far it has drawn in to fit the table's seat, 0 to 1. */
    internal val seated = Spring(1f)

    /** It has met the floor's edge under the finger, and says so once. */
    internal var isAtEdge = false

    /** After the finger, on a spring. */
    internal fun follow(to: V2, hz: Float, damp: Float, dt: Float) {
        val w = hz * TAU
        val by = 1 / (1 + 2 * damp * w * dt + w * w * dt * dt)
        speed = (speed + (to - at) * (w * w * dt)) * by
        at += speed * dt
    }

    /** Let go at so many points a second. Points, and not places, so that a throw feels the same however many
     *  puzzles are in view. */
    fun slide(points: V2, scale: Float) {
        speed = points * (min(1f, FASTEST / max(points.long, 1f)) / scale)
    }

    /** On over the floor by itself, slowing. */
    fun glide(dt: Float, scale: Float) {
        val fast = speed.long
        if (fast <= 0) return
        at += speed * dt
        speed *= max(0f, fast * exp(-dt * DRAG) - dt * GRIP / scale) / fast
    }

    companion object {
        /** How it comes after the finger. Slower would leave it behind the hand, and quicker would weigh nothing. */
        const val FOLLOWS_HZ = 4.8f
        const val FOLLOWS_DAMP = 0.88f

        /** What slows it: most of this share of its speed a second, and this much more, in points a second. */
        const val DRAG = 1.5f
        const val GRIP = 170f

        /** Slower than this, in points a second, it settles on the puzzle it is on. */
        const val SETTLES = 95f

        /** No throw is faster. */
        const val FASTEST = 2600f
    }
}
