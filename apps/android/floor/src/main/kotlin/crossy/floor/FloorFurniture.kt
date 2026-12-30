// The table and its chairs as things that stand on the floor: where they are, what is under them, and whether an animal
// stands before them or behind. Up to be turned they reach over the puzzles round them. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** [turns]: how far round each chair is, from the table's right toward the reader first. */
class FloorFurniture(internal val radius: Float, turns: List<Float>) {
    /** Its middle on the floor, how far across it is, and how far round the table it stands. */
    class Chair(val at: V2, val size: Float, val turn: Float)

    val chairs: List<Chair> = turns.map { turn ->
        Chair(V2(cos(turn), sin(turn)) * (OUT * radius), radius * if (turns.size > 7) AMONG_MANY else AMONG_FEW, turn)
    }

    /** How high the lowest thing over a point of the floor is, if anything stands there: the edge of a chair's seat, or
     *  the underside of the table. */
    fun cover(p: V2): Float? {
        var least = if (p.long < radius) radius * FloorShapes.TABLE_UNDER else Float.POSITIVE_INFINITY
        for (chair in chairs) if (p.far(chair.at) < chair.size * 0.5f) least = min(least, chair.size * 0.2f)
        return least.takeIf { it.isFinite() }
    }

    /** Whether something so wide, standing at a point of the floor, is behind what it is seen against. It is drawn under
     *  all of that then, and otherwise over all of it, and never half through a chair. */
    fun isBehind(p: V2, wide: Float): Boolean = hides(V2.ZERO, radius, p, wide) || chairs.any { hides(it.at, it.size * 0.5f, p, wide) }

    /** It stands up the screen, so it is seen against what is behind it and to that side. */
    private fun hides(at: V2, reach: Float, p: V2, wide: Float) =
        abs(p.x - at.x) < reach + wide * 0.5f && p.y < at.y + reach * 0.9f && p.y > at.y - reach - wide * 0.4f

    private companion object {
        /** How far out a chair stands, and how far across it is, in the table's radii. More than seven are smaller. */
        const val OUT = 1.12f
        const val AMONG_FEW = 0.84f
        const val AMONG_MANY = 0.62f
    }
}
