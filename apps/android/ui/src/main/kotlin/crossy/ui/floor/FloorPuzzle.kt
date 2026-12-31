// One of a crew's solved puzzles as the floor draws it: where it lies, its black squares, and whose colour each
// other square is. Numbers for people and no letter (PROTOCOL.md section 12d, "Puzzles laid out"; INV-6).

package crossy.ui.floor

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.floor.FloorPlan
import crossy.floor.FloorStone
import crossy.floor.V2
import crossy.floor.V3
import crossy.store.endgame.Animals
import crossy.store.endgame.Kiln
import crossy.ui.GridGround
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

internal class FloorPuzzle(
    val stone: FloorStone,
    /** Row by row, one for each square: a roster slot, [SOMEONE], [BLACK] or [NOBODY]. */
    val squares: IntArray,
    /** The squares in the order they were placed. */
    val order: IntArray,
    /** The rarest title its room earned. */
    val lead: Lead?,
    /** The reader has a seat in its room. */
    val opens: Boolean,
) {
    /** [cell]: the last square of what it was for, or none. */
    data class Lead(val kind: String, val cell: Int?)

    override fun equals(other: Any?) = other is FloorPuzzle && other.stone == stone && other.lead == lead && other.opens == opens &&
        other.squares.contentEquals(squares) && other.order.contentEquals(order)
    override fun hashCode() = stone.hashCode() * 31 + squares.contentHashCode()

    /** The colour it gives light that goes through it: everybody's in it, by how much of it is theirs. */
    fun tone(people: List<V3>): V3 {
        val count = IntArray(people.size)
        for (who in squares) if (who < count.size) count[who]++
        var sum = V3.ZERO
        for ((who, much) in count.withIndex()) {
            if (much == 0) continue
            val c = people[who]
            sum += V3(c.x.pow(2.4f), c.y.pow(2.4f), c.z.pow(2.4f)) * much.toFloat()
        }
        // Warm glass is still in it.
        return sum / max(maxOf(sum.x, sum.y, sum.z), 1e-6f) * 0.8f + V3(0.24f, 0.21f, 0.17f)
    }

    /** Where the title's animal stands: on the black square nearest what it was for, as on the finished board itself,
     *  and near the foot of a puzzle that has none. A little below the square's middle, and never so near an edge
     *  that it stands off its slab. Null for a kind this build has no animal for. */
    fun spot(slab: FloorPlan.Slab): V2? {
        val lead = lead?.takeIf { it.kind in Animals.KINDS } ?: return null
        val blocks = squares.indices.filter { squares[it] == BLACK }.toSet()
        val at = Animals.rest(listOf(lead.kind to listOfNotNull(lead.cell)), Kiln.Board(stone.cols, stone.rows, blocks)).single()
        val half = slab.size / 2f
        val on = if (at is Animals.Place.Block) {
            V2(at.cell % stone.cols + 0.5f, at.cell / stone.cols + 0.8f) * FloorPlan.SQUARE - half
        } else {
            V2(0f, half.y - 0.08f)
        }
        val side = max(0f, half.x - 0.23f)
        return slab.middle + V2(min(side, max(-side, on.x)), min(half.y - 0.08f, max(min(0f, 0.32f - half.y), on.y)))
    }

    companion object {
        const val BLACK = 255

        /** A square nobody is known to have placed. */
        const val NOBODY = 254

        /** The colour of somebody nobody remembers, after the roster's twelve. */
        const val SOMEONE = 12

        /** The colours as they run together on the settled puzzle, [side] points each way from the top left: red, green and
         *  blue, and how much of them there is, four numbers a point. The black squares lend none. The twin of
         *  FloorShaders.field, for a picture of one puzzle that is not on the floor. */
        fun field(squares: IntArray, cols: Int, rows: Int, people: List<V3>, side: Int): FloatArray {
            val across = shares(cols, side)
            val down = shares(rows, side)
            val out = FloatArray(side * side * 4)
            for (at in 0 until side * side) {
                val i = at % side
                val j = at / side
                var white = 0f
                for (b in 0 until SPREAD) for (a in 0 until SPREAD) {
                    val x = near(i, a, cols, side)
                    val who = squares[near(j, b, rows, side) * cols + x]
                    if (who == BLACK) continue
                    val much = across[i * SPREAD + a] * down[j * SPREAD + b]
                    white += much
                    val colour = people.getOrNull(who) ?: continue
                    out[at * 4] += colour.x * much
                    out[at * 4 + 1] += colour.y * much
                    out[at * 4 + 2] += colour.z * much
                    out[at * 4 + 3] += much
                }
                for (k in 0 until 4) out[at * 4 + k] = min(1f, out[at * 4 + k] / max(0.35f, white))
            }
            return out
        }

        /** The squares round a point that lend it colour, along one way. */
        private const val SPREAD = 5
        private fun on(at: Int, count: Int, side: Int): Float = (at + 0.5f) / side * count
        private fun near(at: Int, by: Int, count: Int, side: Int): Int = (on(at, count, side).toInt() + by - SPREAD / 2).coerceIn(0, count - 1)

        /** How much each of those has of it. */
        private fun shares(count: Int, side: Int) = FloatArray(side * SPREAD) { k ->
            val g = on(k / SPREAD, count, side)
            val low = (g.toInt() + k % SPREAD - SPREAD / 2 - g) / 0.62f
            fun share(v: Float) = 1 / (1 + exp(-1.7f * v))
            share(low + 1 / 0.62f) - share(low)
        }
    }
}

/** What the floor is made of, from the app's own paper, so each theme's floor is that theme's. Red, green and blue,
 *  0 to 1, as they look. The numbers are iOS FloorLook's. */
internal class FloorLook(private val on: GridGround) {
    val isDark: Boolean = on.isDark

    // By lamplight the ground is what the lamp finds there, and not the dark itself. By day it is a step down from the
    // page, so that the white glaze stands off it.
    val ground = if (isDark) V3(0.25f, 0.26f, 0.31f) else on.tokens.canvas.light() * 0.96f
    val far = if (isDark) V3(0.2f, 0.21f, 0.26f) else on.tokens.canvas.light() * 0.91f
    val shade = if (isDark) V3.ZERO else V3(0.23f, 0.2f, 0.14f)
    val paper = if (isDark) V3(0.36f, 0.39f, 0.47f) else on.board.cell.light() * 0.99f
    val block = if (isDark) V3(0.035f, 0.035f, 0.05f) else on.board.block.light()
    val clay = if (isDark) V3(0.5f, 0.53f, 0.62f) else V3(0.84f, 0.815f, 0.76f)
    val white = if (isDark) V3(0.84f, 0.87f, 0.93f) else V3(0.985f, 0.98f, 0.965f)
    val notch = if (isDark) V3(0.42f, 0.45f, 0.55f) else V3(0.73f, 0.66f, 0.55f)
    val seat = if (isDark) V3(0.47f, 0.5f, 0.6f) else V3(0.69f, 0.66f, 0.59f)

    /** The bell's, matt: the only metal here, with today's stop on the table. */
    val brass = if (isDark) V3(0.86f, 0.74f, 0.52f) else V3(0.84f, 0.7f, 0.45f)

    /** The roster's twelve on this ground, and last somebody nobody remembers. */
    val people: List<V3> = IdentityRoster.colors.map { on.rosterColor(it).light() } +
        if (isDark) V3(0.41f, 0.43f, 0.47f) else V3(0.55f, 0.55f, 0.53f)

    override fun equals(other: Any?) = other is FloorLook && other.on == on
    override fun hashCode() = on.hashCode()

    private fun RGBColor.light() = V3(unitRed.toFloat(), unitGreen.toFloat(), unitBlue.toFloat())
}
