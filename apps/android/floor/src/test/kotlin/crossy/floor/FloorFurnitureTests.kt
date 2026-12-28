package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Up to be turned, the table and its chairs stand over the puzzles round them, and nothing goes through them. */
class FloorFurnitureTests {
    /** Crews of one to twelve, evenly round. */
    private val crews = (1..12).map { crew -> List(crew) { HALF + it.toFloat() / crew * TAU } }
    private val counts = listOf(1, 2, 3, 5, 8, 12, 13, 25, 60, 200)

    /** How far the highest of nine points of a puzzle is over the lowest thing that stands over that point. */
    private fun FloorWorld.over(index: Int, rooms: List<FloorFurniture>, high: Float = highOf(index), turn: Quat = turnOf(index)): Float {
        val slab = plan.slabs[index]
        var worst = Float.NEGATIVE_INFINITY
        for (across in ENDS) for (up in ENDS) {
            val on = turn.act(V3(across * slab.size.x, up * slab.size.y, 0f)) * largeOf(index)
            val p = slab.middle + V2(on.x, -on.y)
            for (room in rooms) room.cover(p)?.let { worst = maxOf(worst, high + on.z - it) }
        }
        return worst
    }

    /** All the way round and home again, and home with the table on its way down. */
    @Test
    fun `a puzzle that goes or comes never meets a chair or the table`() {
        for (count in counts) {
            val world = Floors.world(Floors.crew(count))
            world.runOut()
            world.raiseTable(true)
            world.runOut()
            world.turnBack(maxOf(0, count - 12))
            var moving = 0
            var worst = Float.NEGATIVE_INFINITY
            var isHome = false
            for (frame in 0 until 2400) {
                if (!world.step(1f / 120)) {
                    if (isHome) break
                    isHome = true
                    world.raiseTable(false)
                    world.turnForward()
                }
                val going = world.here.indices.filter { world.here[it] > 0 && world.here[it] < 1 }
                if (going.isEmpty()) continue
                moving += going.size
                val rooms = crews.map { FloorFurniture(world.table.radius, it) }
                for (index in going) worst = maxOf(worst, world.over(index, rooms))
            }
            assertTrue(isHome)
            assertTrue(moving > 0, "$count: some went, and came")
            assertTrue(worst < 0, "$count: a puzzle was $worst up through what stands over it")
        }
    }

    /** It is seen to go: smaller, further down and fainter, and each of those one way all along. */
    @Test
    fun `a puzzle is seen to go, and with less motion it only fades`() {
        for (isCalm in listOf(false, true)) {
            val world = Floors.world(Floors.crew(3))
            world.isCalm = isCalm
            world.runOut()
            world.turnBack(2)
            var high = world.highOf(2)
            var large = world.largeOf(2)
            var there = world.here[2]
            var frames = 0
            while (world.here[2] > 0) {
                world.step(1f / 120)
                assertTrue(world.highOf(2) <= high && world.largeOf(2) <= large && world.here[2] <= there)
                high = world.highOf(2)
                large = world.largeOf(2)
                there = world.here[2]
                if (there in 0.1f..0.9f) frames++
                if (isCalm) assertEquals(0f to 1f, high to large)
            }
            if (!isCalm) assertEquals(-0.3f to 0.9f, high to large)
            assertTrue(frames > 12, "$frames")
        }
    }

    /** 0.24 seconds to go and 0.26 to come, as on the iPhone. */
    @Test
    fun `it takes a quarter of a second to go, and to come`() {
        val world = Floors.world(Floors.crew(3))
        world.runOut()
        fun seconds(until: Float): Float {
            var frames = 0
            while (world.here[2] == 1 - until) world.step(1f / 120)
            while (world.here[2] != until) {
                world.step(1f / 120)
                frames++
            }
            return (frames + 1) / 120f
        }
        world.turnBack(2)
        assertNear(0.24f, seconds(until = 0f), 0.012f)
        world.turnForward()
        assertNear(0.26f, seconds(until = 1f), 0.012f)
    }

    private fun FloorWorld.areFlat() = plan.slabs.indices.all { i -> plays(i)?.let { it.up == 0f && it.turn == 0f } ?: true }

    /** Set down from a table that is up, the crystal has the floor play once that is down. Whoever presses the table
     *  again has every puzzle flat before it is over them. */
    @Test
    fun `the floor plays only with the table down, and lies flat when it comes up`() {
        val world = Floors.world(Floors.crew(25))
        world.runOut()
        world.raiseTable(true)
        world.runOut()
        val up = world.table.radius
        world.send(3)
        world.raiseTable(true)
        world.run(2f)
        world.sitDown()
        while (world.playing == null) world.step(1f / 120)
        repeat(120) {
            world.step(1f / 120)
            if (world.raised.at > 0.2f) assertTrue(world.areFlat())
        }
        assertTrue(world.plan.slabs.indices.maxOf { world.plays(it)?.up ?: 0f } > 0.2f, "they turn over")
        world.touch()
        world.raiseTable(true)
        repeat(60) {
            world.step(1f / 120)
            if (world.raised.at > 0.2f) assertTrue(world.areFlat())
        }
        assertTrue(world.table.radius > up * 0.9f)
    }

    /** Never half through a chair: over all of it, or under all of it. */
    @Test
    fun `an animal beyond a chair is behind it, and one nearer the reader is before it`() {
        val room = FloorFurniture(1f, crews[3])
        val chair = room.chairs[0]
        assertEquals(V2(0f, 1.12f).y, chair.at.y, 1e-4f)
        assertEquals(0.84f, chair.size)
        assertEquals(0.62f, FloorFurniture(1f, crews[7]).chairs[0].size)
        assertTrue(room.isBehind(chair.at - V2(0f, 0.2f), wide = 0.86f))
        assertTrue(room.isBehind(chair.at + V2(0.5f, 0f), wide = 0.86f), "beside it, and seen against it")
        assertFalse(room.isBehind(chair.at + V2(0f, 0.5f), wide = 0.86f))
        assertFalse(room.isBehind(V2(4f, 0f), wide = 0.86f))
    }

    private companion object {
        const val HALF = TAU / 4
        val ENDS = floatArrayOf(-0.5f, 0f, 0.5f)
    }
}
