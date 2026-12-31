// A crew's puzzles as the floor draws them, from what the server sent: every place, and the colours of those whose
// page has come. Worked out away from the main thread.

package crossy.ui.floor

import android.icu.util.Calendar
import crossy.crews.standingOn
import crossy.crews.tableSeats
import crossy.floor.FloorInHand
import crossy.floor.FloorPlan
import crossy.floor.FloorStone
import crossy.floor.FloorWorld
import crossy.longplayer.Numbers
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import kotlin.math.PI

internal class FloorLaid private constructor(
    val plan: FloorPlan,
    /** In the plan's order. Null for one whose colours have not come: a white slab in its place. */
    val puzzles: List<FloorPuzzle?>,
    /** What it was laid from, by number, so that what is said of a puzzle is said of the one that is drawn. */
    val tiles: Map<Int, CrewTile> = emptyMap(),
    /** The month each was solved in (FloorMonths), in the plan's order. Null for one whose day has not come. */
    val months: List<Int?> = emptyList(),
) {
    /** How a puzzle is in the hand. Read here, away from the main thread, as all of that file is. */
    val inHand = FloorInHand(tips = Numbers.hand.tips, half = (Numbers.held.half * Numbers.held.shows).toFloat())

    /** What each puzzle's animal is and where it would stand, null for one with none. */
    private val stands: List<FloorWorld.Standing?> = puzzles.mapIndexed { i, puzzle ->
        val spot = puzzle?.spot(plan.slabs[i]) ?: return@mapIndexed null
        FloorWorld.Standing(puzzle.lead!!.kind, i, spot)
    }

    /** Where a game's puzzle is in the plan. Null while its colours have not come. */
    fun placeOf(gameId: String): Int? = tiles.values.firstOrNull { it.face.gameId == gameId }?.let { it.number - 1 }?.takeIf { puzzles.getOrNull(it) != null }

    override fun equals(other: Any?) = other is FloorLaid && other.plan == plan && other.puzzles == puzzles && other.tiles == tiles && other.months == months
    override fun hashCode() = plan.hashCode()

    /** The animals on the floor with so many of the puzzles shown: one of each kind. */
    fun standing(shown: Int = stands.size): List<FloorWorld.Standing> =
        standingOn(stands.map { it?.kind }, shown).values.sorted().mapNotNull { stands[it - 1] }

    companion object {
        /** [known] is a plan of the same stones, to use again. [calendar]: the phone's own, for the month each was solved in.
         *  With none there are no months. */
        fun of(stones: List<CrewStone>, tiles: Map<Int, CrewTile>, known: FloorPlan? = null, calendar: Calendar? = null): FloorLaid {
            val places = stones.map { FloorStone(it.number, it.x, it.y, it.cols, it.rows) }
            return FloorLaid(
                known.of(places), places.map { stone -> tiles[stone.number]?.let { puzzleOf(it, stone) } }, tiles,
                months = if (calendar == null) emptyList() else stones.map { stone -> tiles[stone.number]?.let { FloorMonths.month(it.completedAt, calendar) } },
            )
        }

        @JvmName("ofPuzzles")
        fun of(stones: List<FloorStone>, puzzles: List<FloorPuzzle?>, known: FloorPlan? = null): FloorLaid =
            FloorLaid(known.of(stones), puzzles)

        private fun FloorPlan?.of(stones: List<FloorStone>): FloorPlan = this?.takeIf { it.stones == stones } ?: FloorPlan(stones)

        /** Null for a tile that is not the size of its stone. */
        fun puzzleOf(tile: CrewTile, stone: FloorStone = FloorStone(tile.number, 0, 0, tile.face.cols, tile.face.rows)): FloorPuzzle? {
            if (tile.face.cols != stone.cols || tile.face.rows != stone.rows) return null
            val mask = tile.face.mask.joinToString("")
            return FloorPuzzle(
                stone,
                squares = IntArray(mask.length) { i ->
                    if (mask[i] == '#') FloorPuzzle.BLACK
                    else tile.squares[i]?.let { tile.people[it].slot ?: FloorPuzzle.SOMEONE } ?: FloorPuzzle.NOBODY
                },
                order = tile.order.toIntArray(), lead = tile.lead?.let { FloorPuzzle.Lead(it.kind, it.cell) }, opens = tile.open,
            )
        }
    }
}

/** A chair at the table: whose colour, and how far round from the table's right, toward the reader first. */
internal data class FloorChair(
    val slot: Int,
    val turn: Float,
    /** Kept for somebody who has been asked and has not come. */
    val isAsked: Boolean = false,
) {
    companion object {
        /** The crew's chairs as this reader sees them, their own at the foot. */
        fun of(people: List<CrewPerson>, you: String): List<FloorChair> {
            val by = people.associateBy { it.userId }
            return tableSeats(people.map { it.userId }, you.takeIf { it in by }).mapNotNull { seat ->
                by[seat.userId]?.let { FloorChair(it.slot, ((seat.angle - 90) * PI / 180).toFloat(), it.asked) }
            }
        }
    }
}

/** The floor's puzzles as a list, the last solved first. */
internal fun floorRows(tiles: Map<Int, CrewTile>): List<CrewTile> = tiles.values.sortedByDescending { it.number }

/** The same puzzle as a crew's page has it. */
internal val CrewTile.solved: CrewPuzzleSolved get() = CrewPuzzleSolved(face, solve, completedAt, open)
