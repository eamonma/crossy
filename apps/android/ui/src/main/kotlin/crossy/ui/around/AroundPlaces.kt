// Where everyone stands when the board steps back: the board gets smaller about its middle and the people in the
// room stand at its edges, the reader in the middle of the near one. Free colours come out in the gaps between
// them. The twin of apps/web/src/around/places.ts. Pure: sizes in, numbers out, in dp.
//
// A place is a number from 0 to 4, a walk round the board: 0 to 1 is the near edge from right to left and the
// corner after it, then the left edge, the far one and the right one. So somebody can go round a corner on their
// way to another place, and the short way round is arithmetic.

package crossy.ui.around

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** The board stepped back. */
internal data class AroundBack(
    /** The middle of the small board, and its size. */
    val middle: Offset,
    val size: Size,
    /** How big a person's place is. */
    val place: Float,
    /** Names on one line, where there is little room. */
    val isTight: Boolean,
) {
    val frame: Rect get() = Rect(middle - Offset(size.width / 2, size.height / 2), size)
}

internal object AroundPlaces {
    /** The most people who stand round a board. A room with more keeps its list. */
    const val MOST = 24

    /** A board smaller than this is no picture of the puzzle, and a place smaller than this is no target. */
    private const val LEAST_BOARD = 116f
    private const val LEAST_PLACE = 30f

    /** How far a place reaches past the board's edge, in places: its own half and how far out its middle is, and at
     *  the sides half of a name, which is wider than the place. */
    private const val REACH = 1.18f
    private const val REACH_NAMED = 1.65f

    /** The share of each quarter of the walk that is the edge. The rest is the corner after it. */
    private const val SHARE = 0.84f

    /** How many stand at each edge: near, left, far, right. */
    private val sides = listOf(
        listOf(1, 0, 0, 0), listOf(1, 0, 1, 0), listOf(1, 1, 0, 1), listOf(1, 1, 1, 1), listOf(1, 1, 2, 1), listOf(1, 2, 1, 2),
        listOf(1, 2, 2, 2), listOf(2, 2, 2, 2), listOf(2, 2, 3, 2), listOf(2, 3, 2, 3), listOf(2, 3, 3, 3), listOf(3, 3, 3, 3),
    )

    fun edges(people: Int): List<Int> = when {
        people <= 0 -> listOf(0, 0, 0, 0)
        people <= sides.size -> sides[people - 1]
        // The far edge is crowded first and the reader's own last.
        else -> listOf(3, 1, 0, 2).map { people / 4 + if (it < people % 4) 1 else 0 }
    }

    /** How the board and the places stand in the room there is, or null where there is too little of it. [board] is
     *  the board as it is solved on and [room] what the picture may cover. */
    fun stepBack(board: Rect, room: Rect, people: Int): AroundBack? {
        if (people !in 1..MOST || board.width <= 0 || board.height <= 0) return null
        val isTight = room.height < 420 || room.width < 600
        val name = if (isTight) 18f else 36f
        val tall = board.height / board.width
        // A place is about a fifth of the board, and never less than a finger asks for on a phone.
        val wide = room.width / (1 + 2 * REACH_NAMED * 0.19f)
        var place = min(74f, max(min(50f, room.width * 0.127f), wide * 0.19f))
        if (room.height < 420) place = min(place, 44f)
        val across = room.width - 2 * REACH_NAMED * place
        val down = (room.height - 2 * (REACH * place + name)) / tall
        val w = minOf(across, down, board.width * 0.72f)
        // Not so big that the ones at one edge touch.
        val crowd = edges(people).max()
        place = minOf(place, SHARE * min(w, w * tall) / crowd, w * 0.24f)
        if (w < LEAST_BOARD || w * tall < LEAST_BOARD || place < LEAST_PLACE) return null
        return AroundBack(room.center, Size(w, w * tall), place, isTight)
    }

    /** From the middle of the board: right and down are positive. [turn] is how far somebody here is turned, in
     *  degrees, so that they face the board. */
    data class Spot(val x: Float, val y: Float, val turn: Double)

    private fun round(walk: Double): Double = walk.mod(4.0)

    /** Where a place is, [out] past the edge of a board of this size. */
    fun spot(walk: Double, size: Size, out: Float): Spot {
        val at = round(walk)
        val edge = at.toInt()
        val along = (at - edge).toFloat()
        val long = if (edge % 2 == 0) size.width else size.height
        val half = (if (edge % 2 == 0) size.height else size.width) / 2
        var x = (0.5f - along / SHARE) * long
        var y = half + out
        var corner = 0f
        if (along > SHARE) {
            corner = (along - SHARE) / (1 - SHARE) * (PI / 2).toFloat()
            x = -long / 2 - sin(corner) * out
            y = half + cos(corner) * out
        }
        val turned = edge * PI / 2
        val c = cos(turned).toFloat()
        val s = sin(turned).toFloat()
        return Spot(x * c - y * s, x * s + y * c, turn = 180 + edge * 90 + corner * 180 / PI)
    }

    /** The edge a place is at, 0 to 3: near, left, far, right. */
    fun edge(walk: Double): Int = round(walk).toInt()

    /** Each person's place, in the order given, the reader first. */
    fun places(ids: List<String>): Map<String, Double> {
        val at = LinkedHashMap<String, Double>()
        val next = ids.iterator()
        edges(ids.size).forEachIndexed { edge, here ->
            repeat(here) { i -> if (next.hasNext()) at[next.next()] = edge + (i + 0.5) / here * SHARE }
        }
        return at
    }

    /** The place [walk], counted so that going there from [to] is the short way round. */
    fun nearest(walk: Double, to: Double): Double = to + round(walk - to + 2) - 2

    /** The same people with one of them first and the rest following round. */
    fun <T> starting(people: List<T>, first: (T) -> Boolean): List<T> {
        val i = people.indexOfFirst(first)
        return if (i < 0) people else people.drop(i) + people.take(i)
    }

    // MARK: The free colours

    /** Round the colour wheel, so that the free colours stand in an order the eye knows. */
    val WHEEL = listOf(10, 1, 4, 6, 2, 9, 5, 0, 8, 3, 7, 11)

    private class Gap(val start: Double, val long: Double, val worth: Double, var holds: Int = 0)

    /** Where this many free colours come out between people who stand at [between]: in the widest gap first, and
     *  evenly within each. In order round the board. */
    fun gaps(count: Int, between: List<Double>): List<Double> {
        if (count <= 0) return emptyList()
        if (between.isEmpty()) return List(count) { 4 * (it + 0.5) / count }
        val at = between.map(::round).sorted()
        val gaps = at.indices.map { i ->
            val next = if (i + 1 < at.size) at[i + 1] else at[0] + 4
            val apart = round(next - at[i])
            val long = if (apart == 0.0) 4.0 else apart
            // Two at one side have a name under each, so little room between them.
            val side = at[i].toInt()
            Gap(at[i], long, long * if (side % 2 == 1 && next.toInt() == side) 0.45 else 1.0)
        }
        repeat(count) {
            var best = gaps[0]
            for (gap in gaps.drop(1)) if (gap.worth / (gap.holds + 1) > best.worth / (best.holds + 1) + 1e-6) best = gap
            best.holds += 1
        }
        return gaps.flatMap { gap -> List(gap.holds) { round(gap.start + gap.long * (it + 1) / (gap.holds + 1)) } }
    }

    /** The free colours in the order they stand in, from the order they stood in before. A colour that was taken
     *  gives its place to the one that was given up for it, so that the two change over and nothing else moves. */
    fun standing(before: List<Int>, free: List<Int>): List<Int> {
        val all = WHEEL.filter { it in free }
        val fresh = all.filter { it !in before }
        val gone = before.filter { it !in free }
        if (before.isEmpty() || fresh.size != gone.size) return all
        return before.map { slot -> gone.indexOf(slot).let { if (it >= 0) fresh[it] else slot } }
    }
}
