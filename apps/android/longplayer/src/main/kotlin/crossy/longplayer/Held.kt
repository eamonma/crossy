// How large a puzzle's back is in the hand (vectors/long-player/held.json). The front is seen through the crystal, which
// makes it larger, and the back lies on the crystal's foot with no glass before it. So the back is a larger thing than what
// is on the foot, and comes to its size as it turns. Pure.

package crossy.longplayer

import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min

class Sides(val wide: Double, val tall: Double)

/** How large one side of the front is seen, before the distance of the eye. [side] is of the longer. */
private fun seen(side: Double): Double {
    val n = Numbers.held
    val s = min(n.half, n.half * side / n.shows)
    return s * (n.near - n.far * s * s)
}

/** The back's own sides, the longer 1000: the shape its front is seen in through the glass. */
fun sidesOf(rows: Double, cols: Double): Sides {
    val longer = max(rows, cols)
    return Sides(1000 * seen(cols / longer) / seen(1.0), 1000 * seen(rows / longer) / seen(1.0))
}
fun sidesOf(rows: Int, cols: Int): Sides = sidesOf(rows.toDouble(), cols.toDouble())

/** Half the back's sides as it lies on the crystal's foot, in the crystal's radii. At rest it is as large on the screen as
 *  the front is there. [sides] are its own, [eye] the camera's focal length over the crystal's radius on the screen, and
 *  [turn] how far it is turned about the upright: 0 is the front at rest and a half turn the back. */
fun heldHalf(sides: Sides, eye: Double, turn: Double): Sides {
    val n = Numbers.held
    val t = min(1.0, max(0.0, -cos(turn) / n.grown))
    val rest = seen(1.0) * (eye - n.middle) / (eye + n.deep)
    val half = n.half + (rest - n.half) * (t * t * (3 - 2 * t))
    val longer = max(sides.wide, sides.tall)
    return Sides(sides.wide / longer * half, sides.tall / longer * half)
}
