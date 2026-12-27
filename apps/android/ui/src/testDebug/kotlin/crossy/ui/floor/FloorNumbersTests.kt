package crossy.ui.floor

import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.raiseTable
import crossy.floor.stand
import crossy.floor.takeUp
import crossy.floor.turnBack
import crossy.ui.GridGround
import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** One frame as the numbers the graphics chip is sent: what is there, how many of each, and where. */
class FloorNumbersTests {
    private val frame = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)
    private val look = FloorLook(GridGround.STUDIO)

    private fun world(count: Int, change: FloorWorld.() -> Unit = {}): Pair<FloorWorld, FloorLaid> {
        val laid = FloorFixture.laid(count)
        val world = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(look.people) })
        world.frame = frame
        world.stand(laid.standing())
        world.change()
        repeat(1200) { world.step(1f / 120) }
        return world to laid
    }
    private fun numbers(world: FloorWorld, laid: FloorLaid, kinds: List<String> = laid.standing().map { it.kind }) = FloorNumbers().apply {
        fill(world, look, laid.puzzles, FloorFixture.chairs, kinds.withIndex().associate { it.value to it.index }, hasWords = false)
    }

    @Test
    fun `at rest there is a slab and its shade for every puzzle, the table, its chairs and a bell`() {
        val (world, laid) = world(25)
        val now = numbers(world, laid)
        assertEquals(25, now.slabs.count)
        assertEquals(27, now.shades.count, "and the table's and the bell's")
        assertEquals(1 + 4 + 2, now.solids.count, "the bell with its button")
        assertEquals(4, now.chairs)
        assertEquals(0, now.held.count)
        assertEquals(laid.standing().size, now.figures.count + now.inFront.count)
    }

    @Test
    fun `a puzzle in the hand is in the crystal, and not in its place`() {
        val (world, laid) = world(25) { takeUp(6) }
        val now = numbers(world, laid)
        assertEquals(24, now.slabs.count)
        assertEquals(1, now.held.count)
    }

    /** With less motion nothing lifts: a puzzle that goes is seen through until it is gone. */
    @Test
    fun `turned back with less motion, a puzzle fades where it lies`() {
        val (world, laid) = world(8)
        fun gone(calm: Boolean): Pair<FloatArray, Boolean> {
            world.isCalm = calm
            world.turnBack(8)
            repeat(600) { world.step(1f / 120) }
            world.turnBack(7)
            var frames = 0
            while (world.here[7] > 0.5f && frames++ < 600) world.step(1f / 120)
            return numbers(world, laid).let { it.slabs.row(7) to it.fades }
        }
        val (calm, fades) = gone(calm = true)
        assertTrue(fades && calm[23] in 0.1f..0.9f && calm[2] < 0.05f && calm[12] == 1f, calm.toList().toString())
        val (lifts, fades2) = gone(calm = false)
        assertTrue(!fades2 && lifts[23] == 1f && lifts[2] > 0.3f)
    }

    @Test
    fun `an animal with no picture yet is not drawn`() {
        val (world, laid) = world(25)
        assertEquals(1, numbers(world, laid, kinds = laid.standing().take(1).map { it.kind }).let { it.figures.count + it.inFront.count })
    }

    /** A slab says which squares are its own among everybody's, by the order they are given in. */
    @Test
    fun `each slab reads its own squares`() {
        val (world, laid) = world(10)
        val now = numbers(world, laid)
        var first = 0
        for ((i, puzzle) in laid.puzzles.withIndex()) {
            val row = now.slabs.row(i)
            assertEquals(i.toFloat(), row[10], "its layer")
            assertEquals(first.toFloat(), row[20])
            assertEquals(puzzle!!.stone.cols.toFloat(), row[21])
            assertEquals(puzzle.order.size.toFloat(), row[15])
            first += puzzle.squares.size
        }
    }

    /** A chip has room for so many puzzles' colours, and some have it for no more than 256. */
    @Test
    fun `where there are more than the chip has room for, the first solved are white`() {
        val (world, laid) = world(25)
        val now = FloorNumbers().apply { fill(world, look, laid.puzzles, FloorFixture.chairs, emptyMap(), hasWords = false, layers = 20) }
        assertEquals(List(5) { -1f } + List(20) { it.toFloat() }, List(25) { now.slabs.row(it)[10] })
    }

    /** The chairs are seen round the crystal, so they stand clear of the table as it is now. */
    @Test
    fun `the chairs go out with the table as it comes up`() {
        val (world, laid) = world(200)
        val small = numbers(world, laid).solids.row(1)
        world.raiseTable(true)
        repeat(600) { world.step(1f / 120) }
        val large = numbers(world, laid).solids.row(1)
        assertTrue(V2(large[0], large[1]).long > V2(small[0], small[1]).long * 1.03f)
        assertEquals(1.12f, V2(large[0], large[1]).long * 1f / world.table.radius, 0.01f)
    }

    @Test
    fun `nothing is asked of the chip that is not a number`() {
        for (count in FloorFixture.COUNTS) {
            val (world, laid) = world(count)
            val now = numbers(world, laid)
            for (part in listOf(now.shades, now.slabs, now.solids, now.thrown, now.figures, now.inFront)) {
                for (i in 0 until part.count) assertTrue(part.row(i).all { it.isFinite() }, "$count")
            }
            assertTrue(now.page.all { it.isFinite() && abs(it) < 1e6f })
        }
    }

    @Test
    fun `the view the board in the crystal is drawn by is square on to it`() {
        val m = FloorNumbers.BOARD_VIEW
        fun at(p: V3) = V3(
            m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
        ) / (m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15])
        assertTrue(at(V3(0.5f, 0.5f, 0f)).x in 0.9f..1.1f)
        assertEquals(0f, at(V3.ZERO).y, 1e-6f)
        assertTrue(at(V3(0f, 0f, 0.1f)).z < at(V3.ZERO).z, "what is nearer has less depth")
        for (z in listOf(-0.1f, 0f, 0.2f)) assertTrue(at(V3(0f, 0f, z)).z in -1f..1f)
    }
}
