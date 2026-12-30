// The bell, as on a hotel's counter: a brass dome on a tall porcelain foot, with a flat button to press, the twin of
// apps/web/src/crews/floor/bell.ts. It stands on the ground under the floor, near a thumb, where no puzzle ever is,
// always the same size and never turned. A mark cut into its foot says whether there is sound. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class FloorBell internal constructor() {
    /** There is sound. */
    var isOn = false
        internal set

    /** How far down its button is, 0 to 1. */
    internal val pressing = Spring()
    val down: Float get() = pressing.at
    internal var isPressed = false

    /** How it rocks while it rings, in radians. */
    internal var shivers = 0f
    internal var shiversSpeed = 0f

    /** Close up there are puzzles where it would stand, and it is not there. */
    var here = 1f
        internal set

    companion object {
        /** Its foot's radius in points on a phone, and on anything as wide as [IS_WIDE] or wider. */
        private const val ON_A_PHONE = 36f
        private const val ON_MORE = 42f
        private const val IS_WIDE = 620f

        /** How far it is from the edges of the screen, and at most from its middle. */
        private const val OFF = 8f
        private const val BESIDE = 214f

        /** How far it reaches up the screen from the middle of its foot, in its radii. */
        const val TALL = 1.58f

        /** How far it leans toward a reader who looks down on it, and would see only its top: 44 degrees. */
        const val LEANS = 0.76f

        /** Points under the floor that are the card's and the bell's. */
        const val STRIP = 112f

        fun radius(wide: Float): Float = if (wide < IS_WIDE) ON_A_PHONE else ON_MORE

        /** How far across its middle is. [aside]: points at the right that are the phone's own. */
        internal fun across(wide: Float, aside: Float = 0f): Float = min(wide - aside - radius(wide) - OFF, wide / 2 + BESIDE)

        /** Points to keep clear at the right of a card as wide as [card] at most, for the bell to stand beside it. */
        fun keeps(wide: Float, card: Float, aside: Float = 0f): Float {
            val left = across(wide, aside) - radius(wide) - OFF
            // On a wide screen the card is in the middle, and only has to move over a little.
            return min(wide - left, 16 + 2 * max(0f, wide / 2 + card / 2 - left))
        }
    }
}

/** The middle of its foot on the screen, and how far that goes to each side. */
val FloorWorld.bellSeen: FloorHandAt
    get() {
        val r = FloorBell.radius(frame.size.x)
        // It is seen half from the side, so its foot is a low oval, and all of its height is above that.
        return FloorHandAt(
            V2(FloorBell.across(frame.size.x, max(0f, frame.right - 12)), frame.size.y - frame.bottom + frame.strip - r * 0.5f - 16), r,
        )
    }

/** Whether a finger at this point of the screen has it. */
fun FloorWorld.takesBell(p: V2): Boolean {
    val (at, r) = bellSeen
    return bell.here > 0.5f && p.far(at - V2(0f, r * 0.53f)) < r * 1.2f
}
val FloorWorld.bellPose: FloorPose
    get() {
        val (seen, r) = bellSeen
        val ground = -FloorShapes.THICK
        val on = camera.onLevel(seen, ground, frame)
        val at = V3(on.x, -on.y, ground)
        return FloorPose(at, LEANING, r / camera.see(at, frame).scale * bell.here)
    }

/** The same for its dome and its button, which rock while it rings. */
val FloorWorld.domePose: FloorPose
    get() = bellPose.let { if (bell.shivers == 0f) it else it.copy(turn = it.turn * Quat.round(bell.shivers, Y)) }
private val LEANING = Quat.round(-FloorBell.LEANS, X)

/** A finger on its button, or off that again. */
fun FloorWorld.pressBell(down: Boolean) {
    if (down && !bell.isPressed) told += FloorTold.Button
    bell.isPressed = down
}

/** There is sound now, or there is none. */
fun FloorWorld.setSound(on: Boolean) {
    bell.isOn = on
    if (on && !isCalm) bell.shiversSpeed = 1.9f
}

internal fun FloorWorld.stepBell(dt: Float): Boolean {
    val pressing = bell.pressing
    val to = if (bell.isPressed) 1f else 0f
    pressing.step(to, if (bell.isPressed) 14f else 7f, if (isCalm || bell.isPressed) 1f else 0.5f, dt)
    var isBusy = abs(pressing.at - to) + abs(pressing.speed) * 0.02f > 0.004f
    if (!isBusy) pressing.rest(to)
    val here = if (isNear || hockey != null) 0f else 1f
    if (bell.here != here) {
        isBusy = true
        bell.here = if (isCalm || abs(bell.here - here) < 0.01f) here else ease(bell.here, here, 14f, dt)
    }
    val w = TAU * 9
    bell.shiversSpeed += (-w * w * bell.shivers - 9 * bell.shiversSpeed) * dt
    bell.shivers += bell.shiversSpeed * dt
    if (abs(bell.shivers) + abs(bell.shiversSpeed) * 0.02f > 0.0015f) return true
    bell.shivers = 0f
    bell.shiversSpeed = 0f
    return isBusy
}
