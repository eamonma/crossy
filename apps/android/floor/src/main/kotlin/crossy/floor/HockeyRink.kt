// Air hockey with the crew's glass (design/crews/AIR-HOCKEY.md). The rink it is played in, in its own points: the same on
// every phone and for every crew. `x` goes right and `y` toward the reader, as on the floor. The numbers are in
// air-hockey.json. Nothing here is made anew in a step, so that a frame leaves nothing to clear away: a point is two
// numbers, and what is found out is written where the caller says. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.sqrt
import kotlinx.serialization.Serializable

enum class HockeySide { NEAR, FAR }

internal fun lengthOf(x: Double, y: Double): Double = sqrt(x * x + y * y)

/** How far a point is outside the wall, less than nothing for one inside, and the way out; and the nearest that a mallet
 *  can be to a point. */
internal class HockeyWall {
    var out = 0.0
    var wayX = 0.0
    var wayY = 0.0
    var atX = 0.0
    var atY = 0.0
}

/** How large it is, which is written down with a match, since a later build may have another. */
@Serializable
data class HockeyRink(val halfWidth: Double = own.halfWidth, val halfLength: Double = own.halfLength) {
    /** The goal, across. */
    val mouth: Double get() = 2 * halfWidth * own.gap

    /** How much faster everything goes here than on the ice it was tuned on, so that a shot takes as long to get there. */
    internal val pace: Double get() = halfLength / own.tuned
    val middleX: Double get() = halfWidth
    val middleY: Double get() = halfLength
    val top: Double get() = 0.0
    val bottom: Double get() = 2 * halfLength

    internal fun wall(x: Double, y: Double, into: HockeyWall) {
        val dx = x - middleX
        val dy = y - middleY
        val sx = if (dx < 0) -1.0 else 1.0
        val sy = if (dy < 0) -1.0 else 1.0
        val qx = abs(dx) - (halfWidth - CORNER)
        val qy = abs(dy) - (halfLength - CORNER)
        if (qx > 0 && qy > 0) {
            val far = lengthOf(qx, qy)
            into.out = far - CORNER
            into.wayX = sx * qx / far
            into.wayY = sy * qy / far
        } else if (qx > qy) {
            into.out = qx - CORNER
            into.wayX = sx
            into.wayY = 0.0
        } else {
            into.out = qy - CORNER
            into.wayX = 0.0
            into.wayY = sy
        }
    }

    /** In front of a gap there is no wall. */
    internal fun isOpen(x: Double, y: Double): Boolean = abs(x - middleX) < mouth / 2 && abs(y - middleY) > halfLength - own.open

    /** How far across a goal's left post is (-1), or its right one (1). */
    internal fun post(side: Int): Double = middleX + side * mouth / 2

    /** Whether the glass may be here. For the tests. */
    internal fun holds(x: Double, y: Double): Boolean = isOpen(x, y) || HockeyWall().also { wall(x, y, it) }.out + HockeyPuck.RADIUS <= 0.06

    /** The nearest a mallet can be to a point: in its own half and inside the wall. Its edge stays a glass's own radius from
     *  the line, so that one on the line is in reach of neither and never pinched between two. */
    internal fun keep(x: Double, y: Double, side: HockeySide, into: HockeyWall) {
        val isNear = side == HockeySide.NEAR
        val line = middleY + (if (isNear) 1 else -1) * (HockeyMallet.RADIUS + HockeyPuck.RADIUS)
        into.atX = x
        into.atY = y
        repeat(4) {
            if (if (isNear) into.atY < line else into.atY > line) into.atY = line
            wall(into.atX, into.atY, into)
            val over = into.out + HockeyMallet.RADIUS
            if (over > 0) {
                into.atX -= into.wayX * over
                into.atY -= into.wayY * over
            }
        }
    }

    /** How far along the glass lies to be served, in the middle. */
    internal fun serve(side: HockeySide): Double = middleY + if (side == HockeySide.NEAR) own.serve else -own.serve

    companion object {
        private val own = HockeyNumbers.own.rink

        /** Seconds in one step. Everything here is worked out in these and drawn between two of them. */
        val STEP: Double = 1 / HockeyNumbers.own.steps
        val CORNER: Double = own.corner
        internal val POST: Double = own.post
        internal val GOES: Double = own.goes

        /** How many of its points one place of the floor is, so that a daily is an eighth of the ice across and a little more. */
        val PER_PLACE: Double = own.perPlace
    }
}

/** Numbers that look like chance and are always the same for one seed: mulberry32. */
@Serializable
internal class HockeyDice(private var state: Int) {
    fun next(): Double {
        state += 0x6D2B79F5
        var t = (state xor (state ushr 15)) * (1 or state)
        t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
        return ((t xor (t ushr 14)).toLong() and 0xFFFFFFFFL) / 4_294_967_296.0
    }
    fun within(span: Span): Double = span.least + next() * (span.most - span.least)
}
