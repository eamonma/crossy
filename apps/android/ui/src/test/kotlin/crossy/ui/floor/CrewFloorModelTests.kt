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
 *  page by page. The twin of iOS CrewFloorModelTests. */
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
        assertFalse(model.isStale, "it has said so")
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(emptyList(), emptyList(), null))
        model.look()
        assertFalse(model.isThere, "a crew that has solved nothing has no floor to go to")
        server.tiles[null] = offline
        model.look()
        assertFalse(model.isThere)
        assertTrue(model.isStale)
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

    // A puzzle taken out

    /** The five after number [out] was taken out: those after it are counted one lower and lie where they did. */
    private class Without(val stones: List<CrewStone>, private val was: List<Int>, private val tile: (Int) -> CrewTile) {
        fun tile(number: Int): CrewTile = tile.invoke(was[number - 1]).copy(number = number)
        fun page(vararg numbers: Int, next: Int?) = CrewsAnswer.Got(CrewTiles(numbers.map { tile(it) }, stones, next))
    }
    private fun without(out: Int): Without {
        val was = (1..5).filter { it != out }
        return Without(was.mapIndexed { i, number -> stones[number - 1].copy(number = i + 1) }, was) { tile(it) }
    }
    private fun games() = model.tiles.toSortedMap().values.map { it.face.gameId }

    /** Every number after it is now another puzzle's, on pages that have not been read again. */
    @Test
    fun `a puzzle taken out takes its tile, and none is left under another's number, PROTOCOL 12d`() = runTest {
        server.tiles[null] = page(5, 4, next = 4)
        server.tiles[4] = page(3, 2, 1, next = null)
        model.look()
        model.fill()
        val now = without(2)
        server.tiles[null] = now.page(4, next = 4)
        server.tiles[4] = now.page(3, 2, 1, next = null)
        model.look()
        assertEquals(now.stones, model.stones)
        assertEquals(listOf("g-1", "g-5"), games(), "the first is where it was, and the last came with the page")
        model.fill()
        assertEquals(listOf("g-1", "g-3", "g-4", "g-5"), games())
    }

    @Test
    fun `the last puzzle laid, taken out, leaves the rest alone`() = runTest {
        server.tiles[null] = page(5, 4, next = 4)
        server.tiles[4] = page(3, 2, 1, next = null)
        model.look()
        model.fill()
        server.tiles[null] = without(5).page(4, next = 4)
        model.look()
        assertEquals(listOf("g-1", "g-2", "g-3", "g-4"), games())
        val asked = server.calls("tiles").size
        model.fill()
        assertEquals(asked, server.calls("tiles").size, "what is still where it was is not read again")
    }

    /** One that could not be read is not one that cannot be: the number is another puzzle's now. */
    @Test
    fun `a number that did not read is asked for again once it is another's number`() = runTest {
        server.tiles[null] = page(5, 4, 2, 1, next = null)
        model.look()
        model.fill()
        assertEquals(1, server.calls("tiles").size)
        val now = without(1)
        server.tiles[null] = now.page(4, next = 4)
        server.tiles[4] = now.page(3, 2, 1, next = null)
        model.look()
        model.fill()
        assertEquals(listOf("g-2", "g-3", "g-4", "g-5"), games())
    }

    /** A floor of these games' puzzles, all of one size, in the order they were solved. The first page has the last of
     *  them and any other all that are before it, but for one there is no reading. */
    private fun serve(vararg games: String, last: Int, unreadable: String? = null) {
        val stones = games.mapIndexed { i, game -> CrewStone(i + 1, x = -7, y = 12 + i * 4, cols = 3, rows = 3, gameId = game) }
        val tiles = stones.filter { it.gameId != unreadable }
            .map { tile(1).copy(number = it.number, stone = CrewTile.Place(it.x, it.y), face = Sample.face(it.gameId!!)) }
        val first = games.size - last + 1
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(tiles.filter { it.number >= first }, stones, first))
        for (before in 2..first) server.tiles[before] = CrewsAnswer.Got(CrewTiles(tiles.filter { it.number < before }, stones, null))
    }

    /** Puzzles of one size take each other's very places, so only the game tells one from the next. */
    @Test
    fun `an old puzzle that joins, in the place of another, leaves none under its number, PROTOCOL 12d`() = runTest {
        serve("g-1", "g-2", "g-3", "g-4", "g-5", last = 2)
        model.look()
        model.fill()
        serve("g-1", "old", "g-2", "g-3", "g-4", "g-5", last = 2)
        model.look()
        assertEquals(listOf("g-1", "g-4", "g-5"), games(), "the first is where it was, and the last two came with the page")
        model.fill()
        assertEquals(listOf("g-1", "old", "g-2", "g-3", "g-4", "g-5"), games())
    }

    @Test
    fun `a number that did not read is asked for again once another puzzle has its place`() = runTest {
        serve("g-1", "g-2", "g-3", "g-4", "g-5", last = 2, unreadable = "g-2")
        model.look()
        model.fill()
        assertEquals(listOf("g-1", "g-3", "g-4", "g-5"), games())
        serve("g-1", "old", "g-3", "g-4", "g-5", last = 2)
        model.look()
        model.fill()
        assertEquals(listOf("g-1", "old", "g-3", "g-4", "g-5"), games())
    }

    /** The server was replaced while the app was open. */
    @Test
    fun `a server that begins to say which puzzle a stone is has nothing read again`() = runTest {
        server.tiles[null] = page(5, 4, 3, 2, 1, next = null)
        model.look()
        serve("g-1", "g-2", "g-3", "g-4", "g-5", last = 1)
        model.look()
        assertEquals(listOf("g-1", "g-2", "g-3", "g-4", "g-5"), games())
    }

    // What is drawn

    /** What is drawn and what is said of it change together. */
    @Test
    fun `the floor as laid keeps the puzzles it was made from`() =
        assertEquals(mapOf(5 to tile(5)), FloorLaid.of(stones, mapOf(5 to tile(5))).tiles)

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
