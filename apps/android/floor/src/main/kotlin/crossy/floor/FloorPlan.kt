// Where a crew's solved puzzles lie round its table (PROTOCOL.md section 12d, "Puzzles laid out"), and what is
// under a point of the floor. The server gives the places. Pure.
//
// Lengths here are in places: fifteen squares, a daily's side, is one. `x` grows to the right and `y` toward the
// reader, as on the wire, and the middle of the table's own square is 0, 0.

package crossy.floor

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** One puzzle's place, in squares: its top left square, and its size. */
data class FloorStone(val number: Int, val x: Int, val y: Int, val cols: Int, val rows: Int)

data class FloorBox(val left: Float, val top: Float, val right: Float, val bottom: Float)

class FloorPlan(val stones: List<FloorStone>) {
    class Slab internal constructor(val number: Int, val middle: V2, val size: V2) {
        /** How far a point is outside it, along each way. Nothing for one inside. */
        internal fun outside(p: V2, margin: Float = 0f): V2 {
            val d = (p - middle).absolute()
            return V2(max(0f, d.x - size.x / 2 - margin), max(0f, d.y - size.y / 2 - margin))
        }
    }

    /** In the order they were given. */
    val slabs: List<Slab> = stones.map { stone ->
        Slab(
            stone.number,
            V2((stone.x + (stone.cols - 1) / 2f) * SQUARE, (stone.y + (stone.rows - 1) / 2f) * SQUARE),
            V2(stone.cols * SQUARE, stone.rows * SQUARE),
        )
    }

    /** For each slab, those with no more than a joint between. */
    val neighbours: List<IntArray> = slabs.indices.map { i ->
        slabs.indices.filter { j ->
            val apart = (slabs[i].middle - slabs[j].middle).absolute() - (slabs[i].size + slabs[j].size) / 2f
            i != j && max(apart.x, apart.y) < SQUARE * 1.5f
        }.toIntArray()
    }

    /** The floor's edges with none of these laid, with the first, and so on to all of them. */
    internal val edgesAt: List<FloorBox> =
        slabs.runningFold(FloorBox(-CLEARING, -CLEARING, CLEARING, CLEARING)) { edges, slab ->
            val low = slab.middle - slab.size / 2f
            val high = slab.middle + slab.size / 2f
            FloorBox(min(edges.left, low.x), min(edges.top, low.y), max(edges.right, high.x), max(edges.bottom, high.y))
        }
    val edges: FloorBox get() = edgesAt.last()

    /** The ground outside the floor. Whatever else is bare is a gap with puzzles all round, and floor too. */
    private val outside = Outside(slabs, edges)

    override fun equals(other: Any?) = other is FloorPlan && other.stones == stones
    override fun hashCode() = stones.hashCode()

    /** The slab a point is on. None in a joint, on the table's own squares, or off the floor. */
    fun slab(p: V2): Int? = at(p).takeIf { it >= 0 }

    /** The same as a bare number, less than nothing for none, for whoever asks in every frame. */
    fun at(p: V2): Int {
        for (i in slabs.indices) if (slabs[i].outside(p) == V2.ZERO) return i
        return -1
    }

    /** The slab whose edge is nearest; of two a point is as near to, the one whose middle is. */
    fun closest(p: V2): Int? {
        var best: Int? = null
        var (least, leastMiddle) = Float.POSITIVE_INFINITY to Float.POSITIVE_INFINITY
        for (i in slabs.indices) {
            val far = slabs[i].outside(p).long
            val middle = p.far(slabs[i].middle)
            if (far > least || (far == least && middle >= leastMiddle)) continue
            best = i
            least = far
            leastMiddle = middle
        }
        return best
    }

    /** The point itself on the floor, and off it the nearest point of the floor's edge. */
    fun nearest(p: V2): V2 {
        val round = CLEARING + MARGIN
        val far = p.long
        if (far <= round || outside.isWithin(p)) return p
        var best = p * (round / far)
        var least = far - round
        for (slab in slabs) {
            val off = slab.outside(p, MARGIN)
            if (off == V2.ZERO) return p
            if (off.long >= least) continue
            least = off.long
            val half = (slab.size / 2f).grown(MARGIN)
            best = p.clamped(slab.middle - half, slab.middle + half)
        }
        return best
    }

    /** Whether a point is bare ground that can be reached from beyond the floor, on a coarse net of the ground. */
    private class Outside(slabs: List<Slab>, edges: FloorBox) {
        private val low: V2
        private val wide: Int
        private val high: Int
        private val isOut: BooleanArray

        init {
            val room = MARGIN + 3 * STEP
            low = V2(edges.left - room, edges.top - room)
            wide = ((edges.right + room - low.x) / STEP).toInt() + 2
            high = ((edges.bottom + room - low.y) / STEP).toInt() + 2
            val isFloor = BooleanArray(wide * high)
            fun mark(from: V2, to: V2, isOn: (V2) -> Boolean) {
                val a = (from - low) / STEP
                val b = (to - low) / STEP
                for (y in max(0, a.y.toInt())..min(high - 1, max(0, b.y.toInt() + 1))) {
                    for (x in max(0, a.x.toInt())..min(wide - 1, max(0, b.x.toInt() + 1))) {
                        if (isOn(low + V2(x.toFloat(), y.toFloat()) * STEP)) isFloor[y * wide + x] = true
                    }
                }
            }
            val round = CLEARING + MARGIN
            mark(V2(-round, -round), V2(round, round)) { it.long <= round }
            for (slab in slabs) {
                val half = (slab.size / 2f).grown(MARGIN)
                mark(slab.middle - half, slab.middle + half) { slab.outside(it, MARGIN) == V2.ZERO }
            }
            // From a corner, over everything that is not floor.
            isOut = BooleanArray(wide * high)
            val next = IntArray(wide * high)
            var left = 1
            isOut[0] = true
            while (left > 0) {
                val i = next[--left]
                for (k in 0 until 4) {
                    val x = i % wide + WAYS[k * 2]
                    val y = i / wide + WAYS[k * 2 + 1]
                    if (x < 0 || y < 0 || x >= wide || y >= high || isFloor[y * wide + x] || isOut[y * wide + x]) continue
                    isOut[y * wide + x] = true
                    next[left++] = y * wide + x
                }
            }
        }

        /** A bare point is in a gap when nothing beside it is outside. */
        fun isWithin(p: V2): Boolean {
            val x = floor((p.x - low.x) / STEP).toInt()
            val y = floor((p.y - low.y) / STEP).toInt()
            if (x < 0 || y < 0 || x + 1 >= wide || y + 1 >= high) return false
            return !isOut[y * wide + x] && !isOut[y * wide + x + 1] && !isOut[(y + 1) * wide + x] && !isOut[(y + 1) * wide + x + 1]
        }

        private companion object {
            const val STEP = 0.08f
            val WAYS = intArrayOf(1, 0, -1, 0, 0, 1, 0, -1)
        }
    }

    companion object {
        /** A square of a crossword. */
        const val SQUARE = 1f / 15

        /** How far the floor goes on past its stones, so that small gaps among them are floor too. */
        const val MARGIN = 0.24f

        /** The table keeps the squares within eleven of the middle. */
        internal const val CLEARING = 11.5f / 15
    }
}
