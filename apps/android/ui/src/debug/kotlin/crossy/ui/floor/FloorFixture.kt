// A crew's floor with no crew: so many made up puzzles, laid as the server lays them, for the lab and the tests. The
// same crew, sizes and squares as iOS FloorFixture. Debug builds only.

package crossy.ui.floor

import crossy.floor.FloorCamera
import crossy.floor.FloorStone
import crossy.floor.Quat
import crossy.floor.V3
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewSolve
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import crossy.store.endgame.Animals
import java.time.Instant
import java.time.ZoneId
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.sqrt

object FloorFixture {
    val COUNTS = listOf(1, 3, 10, 25, 40, 50, 200, 300)

    /** The four who solved them. */
    internal val SLOTS = intArrayOf(2, 1, 0, 4)
    private val SIZES = intArrayOf(15, 15, 21, 15, 9, 15, 15, 5, 13, 15, 15, 21, 15, 11, 15, 5, 15, 9, 15, 15)
    const val YOU = "you"
    val PEOPLE = listOf(YOU to null, "ivo" to "Ivo", "sena" to "Sena Aydın", "tomas" to "Tomas").mapIndexed { i, (id, name) ->
        CrewPerson(id, name, avatarUrl = null, slot = SLOTS[i], joinedAt = "2026-01-04T20:00:00.000Z", asked = false)
    }
    internal val chairs = FloorChair.of(PEOPLE, YOU)
    private val FIRST = listOf("Night", "Low", "Tin", "Half", "Left", "Small", "Second", "Loose", "Slow", "Paper", "Salt")
    private val LAST = listOf(
        "Bus", "Tide", "Roof", "Past", "Luggage", "Hours", "Breakfast", "Change", "Burn", "Lanterns", "Water", "Harbour", "Kitchen", "Weather",
        "Letters", "Moon", "Umbrella",
    )

    /** Two hundred names, each once or nearly. */
    private fun title(i: Int): String =
        if (i % 19 == 7) "The Long Way Round, With Stops" else "${FIRST[i % FIRST.size]} ${LAST[(i + i / 11 * 5) % LAST.size]}"

    /** A crew that has solved this many or more has one puzzle that joined late: laid among the last of them, at the edge, and
     *  solved long before those. */
    private const val FEWEST_WITH_ONE_LATE = 40

    /** Which it was of all of them by the day it was solved, from nought, for each in the order they were laid. */
    internal fun solvedOrder(count: Int): List<Int> {
        if (count < FEWEST_WITH_ONE_LATE) return List(count) { it }
        val late = count - 4
        val was = count / 4
        return List(count) { if (it == late) was else if (it in was until late) it + 1 else it }
    }

    /** When each was solved, the first of them first: of an evening, on three nights in five, and the last of them the
     *  evening before [now]. */
    private fun evenings(count: Int, now: Instant): List<Instant> {
        val zone = ZoneId.systemDefault()
        val today = now.atZone(zone).toLocalDate()
        return List(count) { i ->
            today.minusDays(1L + (count - 1 - i) * 17 / 10).atStartOfDay(zone).plusMinutes(20 * 60 + i * 37L % 170).toInstant()
        }
    }
    val NOW: Instant = Instant.ofEpochSecond(1_798_650_000)

    /** How the crystal has a puzzle in the hand that is turned so far and tipped so far. */
    internal fun held(turn: Float, tip: Float): Quat = Quat.round(atan2(FloorCamera.UP.z, FloorCamera.UP.y), V3(1f, 0f, 0f)) *
        Quat.round(turn, V3(0f, 1f, 0f)) * Quat.round(tip, V3(1f, 0f, 0f))

    class Answer(val stones: List<CrewStone>, val tiles: Map<Int, CrewTile>)

    internal fun laid(count: Int): FloorLaid = puzzles(count).let { all -> FloorLaid.of(all.map { it.stone }, all) }

    /** The same puzzles as the server would send them, the first solved first, solved by these four. */
    fun answer(count: Int, people: List<CrewPerson> = PEOPLE, now: Instant = NOW): Answer {
        val puzzles = puzzles(count)
        val order = solvedOrder(count)
        val evenings = evenings(count, now)
        val tiles = puzzles.mapIndexed { i, puzzle ->
            val stone = puzzle.stone
            val mask = List(stone.rows) { y -> String(CharArray(stone.cols) { if (puzzle.squares[y * stone.cols + it] == FloorPuzzle.BLACK) '#' else '.' }) }
            CrewTile(
                number = order[i] + 1, stone = CrewTile.Place(stone.x, stone.y),
                face = CrewPuzzleFace("lab-$i", title(i), stone.rows, stone.cols, mask),
                solve = CrewSolve((180 + i * 97 % 2400).toDouble(), people.map { it.userId }.filterIndexed { k, _ -> (k + 3 + i) % 5 != 0 }, others = if (i % 4 == 1) 1 else 0),
                completedAt = evenings[order[i]].toString(), open = i % 6 != 4,
                people = people.map { CrewTile.Painter(it.userId, it.slot) },
                squares = puzzle.squares.map { who -> if (who == FloorPuzzle.BLACK) null else SLOTS.indexOf(who) }, order = puzzle.order.toList(),
                lead = puzzle.lead?.let { CrewTile.Lead(it.kind, if (i % 2 == 0) listOf(i % 4) else emptyList(), it.cell) },
            )
        }
        val stones = tiles.map { CrewStone(it.number, it.stone!!.x, it.stone!!.y, it.face.cols, it.face.rows) }.sortedBy { it.number }
        return Answer(stones, tiles.associateBy { it.number })
    }

    internal fun puzzles(count: Int): List<FloorPuzzle> {
        val sides = List(count) { SIZES[it * 7 % SIZES.size] }
        // The ones that play air hockey each in their own way come first.
        val first = listOf("closer", "sprinter", "can-opener", "ice-breaker")
        val kinds = first + (Animals.KINDS.keys - first.toSet()).sorted()
        return places(sides).zip(sides).mapIndexed { i, (place, side) ->
            val dice = Dice(i + 11)
            val squares = paint(side, dice)
            FloorPuzzle(
                FloorStone(i + 1, place.first, place.second, side, side), squares,
                lead = if (i % 3 == 0 || count <= 3) FloorPuzzle.Lead(kinds[(if (count <= 3) i else i / 3) % kinds.size], (dice.next() * side * side).toInt()) else null,
                order = order(squares, side, dice), opens = i % 6 != 4,
            )
        }
    }

    private class Dice(seed: Int) {
        private var state = seed.toULong() * 0x9E3779B97F4A7C15uL
        fun next(): Float {
            state = state * 6_364_136_223_846_793_005uL + 1_442_695_040_888_963_407uL
            return ((state shr 40) and 0xFFFFFFuL).toFloat() / 0x1000000
        }
    }

    /** Black squares even about the middle, and each person's squares together, as words are. */
    private fun paint(side: Int, dice: Dice): IntArray {
        val hills = List(4) { FloatArray(64) { dice.next() } }
        fun hill(who: Int, x: Float, y: Float): Float {
            val i = x.toInt()
            val j = y.toInt()
            val f = x - i
            val g = y - j
            fun at(i: Int, j: Int) = hills[who][(j and 7) * 8 + (i and 7)]
            return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
        }
        val squares = IntArray(side * side) { cell -> SLOTS[(0 until 4).maxBy { hill(it, cell % side / 3.4f, cell / side / 6f) }] }
        repeat(if (side < 7) 1 else side * side / 26) {
            val x = (dice.next() * side).toInt()
            val y = (dice.next() * side).toInt()
            val isDown = dice.next() > 0.6f
            val long = if (side < 7) 1 else 1 + (dice.next() * 3.4f).toInt()
            for (k in 0 until long) {
                val i = if (isDown) x else x + k
                val j = if (isDown) y + k else y
                if (i >= side || j >= side) continue
                squares[j * side + i] = FloorPuzzle.BLACK
                squares[(side - 1 - j) * side + side - 1 - i] = FloorPuzzle.BLACK
            }
        }
        return squares
    }

    /** Placed much as a crossword is: across the grid in runs, here and there at once. */
    private fun order(squares: IntArray, side: Int, dice: Dice): IntArray {
        val starts = FloatArray(side) { dice.next() }
        val times = FloatArray(squares.size) { starts[it / side] * 0.7f + (it % side).toFloat() / side * 0.25f + dice.next() * 0.05f }
        return squares.indices.filter { squares[it] != FloorPuzzle.BLACK }.sortedBy { times[it] }.toIntArray()
    }

    /** Where each lies: nearest the table and closest against the rest, on one lattice of squares, near a little nearer
     *  up and down for a floor the shape of a phone. It stands in for the server's own sums. */
    private fun places(sides: List<Int>): List<Pair<Int, Int>> {
        val hole = 11
        val tall = 1.5f
        val touch = 9f
        val half = ceil(sqrt((sides.size + 6).toFloat()) * 15 * tall).toInt() + 40
        val wide = 2 * half
        val full = ByteArray(wide * wide)
        for (y in -hole..hole) for (x in -hole..hole) if (sqrt((x * x + y * y).toFloat()) <= hole + 0.3f) full[(y + half) * wide + x + half] = 1
        fun at(x: Int, y: Int) = full[(y + half) * wide + x + half].toInt()
        fun isFree(x: Int, y: Int, w: Int): Boolean {
            for (k in 0 until w) if (at(x, y + k) + at(x + w - 1, y + k) + at(x + k, y) + at(x + k, y + w - 1) > 0) return false
            for (j in 4 until w step 4) for (i in 4 until w step 4) if (at(x + i, y + j) > 0) return false
            return true
        }
        val rects = arrayListOf(intArrayOf(-hole, -hole, 2 * hole + 1))
        return sides.map { side ->
            val w = side + 1
            var best = 0 to hole + 1
            var least = Float.POSITIVE_INFINITY
            fun look(x: Int, y: Int) {
                val mx = x + w / 2f
                val my = (y + w / 2f - 2) / tall
                val far = sqrt(mx * mx + my * my)
                if (far - touch >= least || !isFree(x, y, w)) return
                var touches = 0
                for (k in 0 until w) touches += at(x + k, y - 1) + at(x + k, y + w) + at(x - 1, y + k) + at(x + w, y + k)
                val score = far - touch * touches / (4 * w)
                if (score < least) {
                    best = x to y
                    least = score
                }
            }
            for ((x, y, long) in rects) for (t in 1 - w until long) {
                look(x + long, y + t)
                look(x - w, y + t)
                look(x + t, y + long)
                look(x + t, y - w)
            }
            for (j in best.second until best.second + w) for (i in best.first until best.first + w) full[(j + half) * wide + i + half] = 1
            rects += intArrayOf(best.first, best.second, w)
            best
        }
    }
}
