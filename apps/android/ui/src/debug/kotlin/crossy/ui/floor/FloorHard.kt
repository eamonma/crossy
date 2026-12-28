// The puzzles whose backs are the hard ones, for the lab and the tests: many people and long names, one alone, a mini, a
// Sunday, no title, somebody who is not in the crew, squares nobody is known to have placed, and a narrow one. The same
// numbers make them as in the website's lab (apps/web/src/demo/crewFloorFixture.ts, `hardTiles`), so its pictures and an
// Android phone's are of the same puzzles. Debug builds only.

package crossy.ui.floor

import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewSolve
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import java.time.Instant
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt

object FloorHard {
    private class Hard(
        val id: String, val title: String?, val rows: Int, val cols: Int, val people: Int, val seconds: Int?, val at: Pair<Int, Int>, val others: Int = 0,
        /** How many squares nobody is known to have placed. */
        val unknown: Int = 0,
    )
    private val ALL = listOf(
        Hard("four", "Second Breakfast", 15, 15, 4, 2460, -7 to 12),
        Hard("one", "Quiet Carriage", 15, 15, 1, 3780, -7 to -26),
        Hard("nine", "A Short History of Nearly Every Sandwich", 15, 15, 9, 8040, -26 to -7),
        Hard("mini", "Espresso", 5, 5, 2, 130, 10 to 5),
        Hard("sunday", "Off the Rails", 21, 21, 6, 6720, 9 to -27),
        Hard("untitled", null, 16, 15, 3, null, -23 to 9),
        Hard("other", "Left Luggage", 15, 15, 3, 3060, 9 to 11, others = 1),
        Hard("unknown", "Half Past", 15, 15, 3, 1500, -23 to -23, others = 3, unknown = 70),
        Hard("nothing", "Before We Kept Count", 15, 15, 2, null, 16 to -5, unknown = 999),
        Hard("twelve", "House Full", 15, 15, 12, 2220, -7 to 28),
        Hard("eight", "The Long Way Round", 15, 15, 8, 2220, -7 to -42),
        Hard("narrow", "Tall Story", 21, 13, 4, 5100, -21 to 26),
    )

    /** What each is called, in the order they lie. */
    val IDS = ALL.map { it.id }

    private val PEOPLE = listOf(
        Triple("you", "Mara Oyelaran", 2), Triple("ivo", "Ivo", 1), Triple("sena", "Sena Aydın", 0), Triple("tomas", "Tomas", 4), Triple("june", "June", 5),
        Triple("wren", "Wren Halloran-Whitcombe", 3), Triple("paz", "Paz", 6), Triple("olu", "Olu", 9), Triple("kit", "Kit", 10), Triple("bea", "Bea", 8),
        Triple("noor", "Noor", 7), Triple("ash", "Ash", 11),
    )
    private val LONG = listOf(
        "Maximiliana Oyelaran-Whitlock", "the quick brown fox", "Søren Kjærgaard-Østergård", "Sena Aydın", "Bartholomew Featherstonehaugh",
        "Agnieszka Wiśniewska", "Ivo", "さくら", "Theodora Papadimitriou", "Konstantina Papadopoulou", "Wolfgang Amadeus Hollenstein", "June Park",
    )

    /** The crew, by their names or by [isLong] ones. */
    fun people(isLong: Boolean): List<CrewPerson> = PEOPLE.mapIndexed { i, (id, name, slot) ->
        CrewPerson(id, if (isLong) LONG[i] else name, avatarUrl = null, slot = slot, joinedAt = "2026-08-30T19:00:00.000Z", asked = false)
    }

    /** The same numbers for one seed, always. */
    private class Lots(seed: Int) {
        private var n = (seed * 48_271L % 2_147_483_647).takeIf { it != 0L } ?: 1
        fun next(): Double {
            n = n * 16_807 % 2_147_483_647
            return n / 2_147_483_647.0
        }
    }

    /** A pattern the same turned half round, with no run of white under three across. */
    private fun pattern(rows: Int, cols: Int, lot: Lots): List<String> {
        val black = HashSet<Int>()
        val want = (rows * cols * if (rows < 7) 0.1 else 0.165).roundToInt()
        fun fits(): Boolean {
            for (r in 0 until rows) {
                var run = 0
                for (c in 0..cols) {
                    if (c < cols && r * cols + c !in black) {
                        run++
                        continue
                    }
                    if (run in 1..2) return false
                    run = 0
                }
            }
            return true
        }
        var tries = 0
        while (tries++ < 900 && black.size < want) {
            val cell = floor(lot.next() * rows * cols).toInt()
            val pair = rows * cols - 1 - cell
            if (cell in black) continue
            black += cell
            black += pair
            if (!fits()) black -= setOf(cell, pair)
        }
        return List(rows) { r -> String(CharArray(cols) { c -> if (r * cols + c in black) '#' else '.' }) }
    }

    val answer: FloorFixture.Answer by lazy {
        val tiles = ALL.mapIndexed { i, one ->
            val lot = Lots(i + 5)
            val mask = pattern(one.rows, one.cols, lot)
            val there = PEOPLE.take(one.people).map { it.first }
            val who = there + List(one.others) { "gone-$it" }
            val white = mask.joinToString("").indices.filter { mask[it / one.cols][it % one.cols] == '.' }
            val cells = white.take(max(0, white.size - one.unknown))
            // Everybody works at once, a few squares at a time.
            val placed = ArrayList<String>()
            while (placed.size < cells.size) {
                val userId = who[floor(lot.next().pow(1.3) * who.size).toInt()]
                repeat(1 + floor(-ln(lot.next()) * 3).toInt()) { if (placed.size < cells.size) placed += userId }
            }
            val came = placed.distinct()
            val squares = arrayOfNulls<Int>(one.rows * one.cols)
            for ((k, cell) in cells.withIndex()) squares[cell] = came.indexOf(placed[k])
            val slots = PEOPLE.associate { it.first to it.third } + ("gone-0" to 7)
            CrewTile(
                number = i + 1, stone = CrewTile.Place(one.at.first, one.at.second), face = CrewPuzzleFace(one.id, one.title, one.rows, one.cols, mask),
                solve = CrewSolve(one.seconds?.toDouble(), there, one.others),
                completedAt = Instant.parse("2026-%02d-%02dT19:00:00Z".format(12 - i % 4, 22 - i)).toString(), open = true,
                people = came.map { CrewTile.Painter(it.takeIf(there::contains), slots[it]) }, squares = squares.toList(), order = cells, lead = null,
            )
        }
        FloorFixture.Answer(tiles.map { CrewStone(it.number, it.stone!!.x, it.stone!!.y, it.face.cols, it.face.rows) }, tiles.associateBy { it.number })
    }
}
