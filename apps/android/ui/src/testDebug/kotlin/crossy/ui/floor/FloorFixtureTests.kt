package crossy.ui.floor

import crossy.floor.FloorPlan
import crossy.floor.FloorStone
import crossy.floor.V2
import crossy.floor.V3
import crossy.ui.GridGround
import java.io.File
import kotlin.math.max
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The made up floors keep the wire's own promises (PROTOCOL.md section 12d), so what is tried on them is what a
 *  crew's floor will be. The twin of iOS FloorFixtureTests. */
class FloorFixtureTests {
    @Test
    fun `every count has an empty square between stones, and keeps the table's clear`() {
        for (count in FloorFixture.COUNTS) {
            val stones = FloorFixture.puzzles(count).map { it.stone }
            assertEquals((1..count).toList(), stones.map { it.number })
            val taken = HashSet<Pair<Int, Int>>()
            for (stone in stones) for (y in stone.y until stone.y + stone.rows) for (x in stone.x until stone.x + stone.cols) {
                assertTrue(x * x + y * y > 121, "in the table's squares")
                assertTrue(taken.add(x to y), "two on one square")
            }
            for ((i, a) in stones.withIndex()) for (b in stones.drop(i + 1)) {
                val across = max(a.x - (b.x + b.cols), b.x - (a.x + a.cols))
                val down = max(a.y - (b.y + b.rows), b.y - (a.y + a.rows))
                assertTrue(max(across, down) >= 1, "${a.number} and ${b.number} have no joint")
            }
        }
    }

    /** A gap among the stones is no edge: the crystal slides over it. */
    @Test
    fun `no floor has a hole the crystal would stop at`() {
        for (count in FloorFixture.COUNTS) assertEquals(0, holes(FloorPlan(FloorFixture.puzzles(count).map { it.stone })), "$count puzzles")
    }

    /** The same on the floors the server makes (vectors/crews/stones.json, `run`), after every puzzle laid. */
    @Test
    fun `the server's own floors have none either`() {
        val folder = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/crews") }.first { it.isDirectory }
        val runs = Json.parseToJsonElement(File(folder, "stones.json").readText()).jsonObject.getValue("run").jsonArray
        assertEquals(4, runs.size)
        for (run in runs) {
            fun pairs(of: kotlinx.serialization.json.JsonElement) = of.jsonArray.map { pair -> pair.jsonArray.map { it.jsonPrimitive.int } }
            val sizes = pairs(run.jsonObject.getValue("given").jsonObject.getValue("sizes"))
            val places = pairs(run.jsonObject.getValue("then"))
            val stones = sizes.zip(places).mapIndexed { i, (size, at) -> FloorStone(i + 1, at[0], at[1], size[0], size[1]) }
            for (count in listOf(1, 2, 4, 7, 12, stones.size)) assertEquals(0, holes(FloorPlan(stones.take(count))), "${run.jsonObject["name"]} at $count")
        }
    }

    /** Points of bare ground with floor all round them. */
    private fun holes(plan: FloorPlan): Int {
        val step = 0.1f
        val low = V2(plan.edges.left - 0.5f, plan.edges.top - 0.5f)
        val w = ((plan.edges.right + 0.5f - low.x) / step).toInt()
        val h = ((plan.edges.bottom + 0.5f - low.y) / step).toInt()
        val isBare = BooleanArray(w * h) { i ->
            val p = low + V2((i % w).toFloat(), (i / w).toFloat()) * step
            plan.nearest(p) != p
        }
        val next = ArrayDeque(listOf(0))
        isBare[0] = false
        while (next.isNotEmpty()) {
            val i = next.removeLast()
            for ((dx, dy) in listOf(1 to 0, -1 to 0, 0 to 1, 0 to -1)) {
                val x = i % w + dx
                val y = i / w + dy
                if (x < 0 || y < 0 || x >= w || y >= h || !isBare[y * w + x]) continue
                isBare[y * w + x] = false
                next += y * w + x
            }
        }
        return isBare.count { it }
    }

    @Test
    fun `animals stand on their own slab`() {
        val puzzles = FloorFixture.puzzles(50)
        val plan = FloorPlan(puzzles.map { it.stone })
        val spots = puzzles.mapIndexedNotNull { i, puzzle -> puzzle.spot(plan.slabs[i])?.let { i to it } }
        for ((i, spot) in spots) assertEquals(i, plan.slab(spot))
        assertTrue(spots.size > 10)
    }

    @Test
    fun `a puzzle's light is the colour of whoever did most of it`() {
        val one = FloorPuzzle(FloorStone(1, 12, 0, 2, 1), squares = intArrayOf(1, FloorPuzzle.BLACK), order = intArrayOf(0), lead = null, opens = true)
        val tone: V3 = one.tone(FloorLook(GridGround.OBSERVATORY).people)
        assertTrue(tone.x > tone.z * 2, "orange")
    }

    @Test
    fun `the lab's puzzles are what a server would send`() {
        val answer = FloorFixture.answer(25)
        val laid = FloorLaid.of(answer.stones, answer.tiles)
        assertEquals(FloorFixture.puzzles(25).map { it.squares.toList() }, laid.puzzles.map { it!!.squares.toList() })
        assertTrue(laid.standing().size > 5)
    }

    /** A crew of forty or more has one that joined late: laid at the edge, and counted among the first. */
    @Test
    fun `one joined late is counted by its day, and lies with the last`() {
        for (count in listOf(40, 200)) {
            val answer = FloorFixture.answer(count)
            assertEquals((1..count).toList(), answer.stones.map { it.number })
            val days = (1..count).map { answer.tiles.getValue(it).completedAt }
            assertEquals(days.sorted(), days, "numbered by the day they were solved")
            assertEquals(count / 4 + 1, answer.tiles.values.single { it.face.gameId == "lab-${count - 4}" }.number)
        }
        assertEquals(listOf("lab-0", "lab-1", "lab-2"), (1..3).map { FloorFixture.answer(3).tiles.getValue(it).face.gameId })
    }

    /** As the server lists them and lays them: ten a page and fifty, the last solved first. */
    @Test
    fun `the lab's crew is read a page at a time`() {
        val solved = crossy.ui.crews.LabSolved(60, FloorFixture.PEOPLE)
        val first = solved.games()
        assertEquals(10, first.games.size)
        assertEquals(solved.last, first.games.first().completedAt)
        val next = solved.games(before = first.nextBefore)
        assertTrue(next.games.first().completedAt < first.games.last().completedAt)
        assertEquals(50, solved.tiles().tiles.size)
        assertEquals((10 downTo 1).toList(), solved.tiles(before = solved.tiles().nextBefore).tiles.map { it.number })
        assertEquals(null, crossy.ui.crews.LabSolved(3, FloorFixture.PEOPLE).games().nextBefore)
    }

    /** While the table turns only the card's words change, and not its size. */
    @Test
    fun `nothing the card says of a turned table is longer than what it is made as large as`() {
        for (count in FloorFixture.COUNTS) {
            val tiles = FloorFixture.answer(count).tiles
            val longest = FloorWords.longest(tiles, count)
            assertEquals(2, longest.lines.size)
            for (said in (0..count).map { FloorWords.night(it, count, tiles[it]) } + FloorWords.table(count)) {
                assertTrue(said.title.length <= longest.title.length && said.lines.size <= 2)
                for ((a, b) in said.lines.zip(longest.lines)) assertTrue(a.length <= b.length, "$a, $b")
            }
        }
    }

    /** Square for square, so that a picture of one here can be laid beside the website's. */
    @Test
    fun `the puzzles with the hard backs are the website's`() {
        val got = FloorHard.answer.tiles.toSortedMap().values.map { tile ->
            val said = listOf(
                tile.face.mask.joinToString(""), tile.squares.joinToString(",") { it?.toString() ?: "-" }, tile.order.joinToString(","),
                tile.people.joinToString(",") { "${it.userId ?: "-"}:${it.slot ?: "-"}" },
            ).joinToString("|")
            java.security.MessageDigest.getInstance("SHA-256").digest(said.toByteArray()).joinToString("") { "%02x".format(it) }.take(12)
        }
        assertEquals(
            listOf(
                "43a66c738ce6", "8c578c2257f9", "bf2989b9313c", "81b2521d5bcc", "1883a7f6a8c2", "6d6d0219d9a9",
                "18f2dbd6cf33", "c6f42de5c2eb", "0377146ac661", "44f9b06da927", "93aecc9acd29", "4efd59b66a41",
            ),
            got,
        )
    }
}
