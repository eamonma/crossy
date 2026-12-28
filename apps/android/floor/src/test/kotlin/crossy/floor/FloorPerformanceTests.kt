package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Every puzzle played, one after another in the order they were solved, and at the end one picture of them all.
 *  The twin of iOS FloorPerformanceTests. */
class FloorPerformanceTests {
    private inline fun FloorPerformance.each(body: () -> Unit) {
        while (step(1f / 60)) body()
    }

    @Test
    fun `each plays in its turn, and ends whole`() {
        val playing = FloorPerformance(80, isCalm = false)
        var first = 0
        var last = 0
        var seconds = 0f
        var most = 0f
        playing.each {
            seconds += 1f / 60
            val a = playing.slab(0)
            val z = playing.slab(79)
            if (a.along > 0.5f && a.settled < 1) first++
            if (a.along == 1f && z.along < 0.5f) last++
            most = maxOf(most, playing.picture)
            for (one in listOf(a, z)) {
                assertTrue(one.along in 0f..1f && one.settled in 0f..1f)
                assertTrue(one.up >= 0)
            }
        }
        assertTrue(first > 10)
        assertTrue(last > 60, "the last one is still to come when the first is done")
        assertTrue(most > 0.99f)
        assertTrue(seconds < 20)
        assertEquals(80, playing.begun)
        assertEquals(1f, playing.slab(79).along)
        assertNear(1f, playing.slab(79).settled, 0.01f)
    }

    /** Fewer than sixty leave gaps the picture is lost in. */
    @Test
    fun `few puzzles make no picture`() {
        for (count in listOf(6, 25, 59)) {
            val playing = FloorPerformance(count, isCalm = false)
            playing.each { assertEquals(0f, playing.picture) }
        }
    }

    @Test
    fun `stopped, everything is back in a third of a second`() {
        val playing = FloorPerformance(80, isCalm = false)
        repeat(150) { playing.step(1f / 60) }
        playing.stop()
        var frames = 0
        playing.each { frames++ }
        assertTrue(frames < 20)
        for (i in 0 until 80) {
            assertNear(1f, playing.slab(i).along, 0.01f)
            assertNear(0f, playing.slab(i).up, 0.01f)
        }
    }

    @Test
    fun `with less motion nothing turns or rises, and only the picture comes and goes`() {
        val playing = FloorPerformance(80, isCalm = true)
        var most = 0f
        playing.each {
            for (i in listOf(0, 40, 79)) {
                assertEquals(FloorPerformance.Slab(along = 1f, settled = 1f, up = 0f, turn = 0f), playing.slab(i))
            }
            most = maxOf(most, playing.picture)
        }
        assertTrue(most > 0.99f)
    }

    // On the floor

    @Test
    fun `set back on the table it all plays, and any touch stops it`() {
        val world = Floors.world()
        world.runOut()
        world.send(0)
        world.runOut()
        assertNull(world.playing)
        world.sitDown()
        world.run(1.5f)
        assertNotNull(world.playing)
        world.touch()
        world.run(0.5f)
        assertNull(world.playing)
        assertTrue(world.runOut())
        world.sitDown()
        assertTrue(world.runOut(40f), "it ends by itself, and then nothing is drawn")
        assertNull(world.playing)
    }

    /** Opening the floor is not setting the crystal down. */
    @Test
    fun `coming in, nothing plays by itself`() {
        val world = Floors.world()
        repeat(600) {
            world.step(1f / 120)
            assertNull(world.playing)
        }
    }
}
