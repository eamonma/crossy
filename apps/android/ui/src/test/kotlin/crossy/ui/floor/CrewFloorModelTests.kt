package crossy.ui.floor

import crossy.protocol.CrewSolve
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import crossy.protocol.CrewTiles
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsStandIn
import crossy.ui.crews.Sample
import crossy.ui.crews.offline
import kotlin.math.PI
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** A crew's floor as it is read (PROTOCOL.md section 12d, "Puzzles laid out"): every place at once, and the colours
 *  page by page, with nothing already there moved. The twin of iOS CrewFloorModelTests. */
class CrewFloorModelTests {
    private val server = CrewsStandIn()
    private val model = CrewFloorModel("sun", server)

    private val stones = (1..5).map { CrewStone(it, x = -7, y = 12 + (it - 1) * 4, cols = 3, rows = 3) }
    private fun tile(number: Int, kind: String? = null) = CrewTile(
        number = number, stone = stones[number - 1].let { CrewTile.Place(it.x, it.y) }, face = Sample.face("g-$number"),
        solve = CrewSolve(60.0, listOf("maya"), others = 1), completedAt = "2026-12-22T19:41:00.000Z", open = true,
        people = listOf(CrewTile.Painter("maya", 3), CrewTile.Painter(null, null)),
        squares = listOf(0, 0, null, 1, 0, null, null, 1, 1), order = listOf(0, 1, 3, 4, 7, 8),
        lead = kind?.let { CrewTile.Lead(it, listOf(0), cell = 4) },
    )
    private fun page(vararg numbers: Int, next: Int?) = CrewsAnswer.Got(CrewTiles(numbers.map { tile(it) }, stones, next))

    @Test
    fun `a server with no stones has no floor`() = runTest {
        model.look()
        assertFalse(model.isThere)
        assertTrue(model.isTold)
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(emptyList(), emptyList(), null))
        model.look()
        assertFalse(model.isThere, "a crew that has solved nothing has no floor to go to")
        server.tiles[null] = offline
        model.look()
        assertFalse(model.isThere)
    }

    @Test
    fun `the first page has every place, and the rest have only colours`() = runTest {
        server.tiles[null] = page(5, 4, next = 4)
        server.tiles[4] = page(3, 2, next = 2)
        server.tiles[2] = page(1, next = null)
        model.look()
        assertTrue(model.isThere)
        assertEquals(stones, model.stones)
        assertEquals(setOf(4, 5), model.tiles.keys)
        assertEquals(1, server.calls("tiles").size, "the rest wait for somebody to go in")
        model.fill()
        assertEquals((1..5).toSet(), model.tiles.keys)
        assertEquals(listOf("tiles sun first", "tiles sun 4", "tiles sun 2"), server.calls("tiles"))
        model.fill()
        assertEquals(3, server.calls("tiles").size, "nothing is asked for twice")
    }

    @Test
    fun `a page that does not come leaves what did, and is asked for next time`() = runTest {
        server.tiles[null] = page(5, 4, next = 4)
        server.tiles[4] = offline
        model.look()
        model.fill()
        assertEquals(setOf(4, 5), model.tiles.keys)
        server.tiles[4] = page(3, 2, 1, next = null)
        model.fill()
        assertEquals(5, model.tiles.size)
    }

    @Test
    fun `a tile that did not read is not asked for for ever`() = runTest {
        server.tiles[null] = page(5, 3, next = 3)
        server.tiles[3] = page(1, next = null)
        model.look()
        model.fill()
        model.fill()
        assertEquals(2, server.calls("tiles").size)
        assertEquals(setOf(1, 3, 5), model.tiles.keys)
    }

    @Test
    fun `a failed look keeps the floor that was there`() = runTest {
        server.tiles[null] = page(5, 4, next = 4)
        model.look()
        server.tiles[null] = offline
        model.look()
        assertTrue(model.isThere)
        assertEquals(2, model.tiles.size)
    }

    // What is drawn

    @Test
    fun `every stone is laid, and one whose page has not come is blank in its place`() {
        val one = FloorLaid.of(stones, mapOf(5 to tile(5)))
        val two = FloorLaid.of(stones, mapOf(5 to tile(5), 1 to tile(1)))
        assertEquals(5, one.plan.slabs.size)
        assertEquals(listOf(true, true, true, true, false), one.puzzles.map { it == null })
        assertEquals(listOf(false, true, true, true, false), two.puzzles.map { it == null })
        assertEquals(one.plan, two.plan, "the floor does not move as colours come")
        assertEquals(one, FloorLaid.of(stones, mapOf(5 to tile(5)), known = one.plan))
    }

    @Test
    fun `a square is the colour that person wore then, black, or nobody's`() {
        val (black, someone, nobody) = Triple(FloorPuzzle.BLACK, FloorPuzzle.SOMEONE, FloorPuzzle.NOBODY)
        val puzzle = FloorLaid.of(stones, mapOf(5 to tile(5))).puzzles[4]!!
        assertEquals(listOf(3, 3, black, someone, 3, nobody, black, someone, someone), puzzle.squares.toList())
    }

    @Test
    fun `a tile that is not the size of its stone is blank`() {
        val large = stones.map { it.copy(cols = 5, rows = 5) }
        assertEquals(null, FloorLaid.of(large, mapOf(5 to tile(5))).puzzles[4])
    }

    @Test
    fun `one animal of each kind, on the last of its puzzles`() {
        val laid = FloorLaid.of(stones, mapOf(2 to tile(2, "closer"), 5 to tile(5, "closer"), 4 to tile(4, "unheard-of")))
        assertEquals(listOf("closer"), laid.standing().map { it.kind })
        assertEquals(listOf(4), laid.standing().map { it.slab })
        assertEquals(listOf(1), laid.standing(shown = 3).map { it.slab }, "turned back, it stands where it stood")
    }

    @Test
    fun `the reader sits at the foot of the table`() {
        val chairs = FloorChair.of(listOf(Sample.maya, Sample.theo, Sample.person("wes", "Wes", slot = 5, asked = true)), you = "theo")
        assertEquals(listOf(1, 5, 0), chairs.map { it.slot })
        assertEquals(PI.toFloat() / 2, chairs[0].turn, 1e-5f)
        assertEquals(listOf(false, true, false), chairs.map { it.isAsked })
    }

    @Test
    fun `the list has every puzzle the floor would have, the last solved first`() {
        assertEquals(listOf(5, 4, 1), floorRows(mapOf(1 to tile(1), 5 to tile(5), 4 to tile(4))).map { it.number })
        assertEquals(tile(3).face, tile(3).solved.face)
    }
}
