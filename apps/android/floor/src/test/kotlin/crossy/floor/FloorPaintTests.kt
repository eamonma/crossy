package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Colours come up in slabs that are there already, and nothing else changes. */
class FloorPaintTests {
    @Test
    fun `the first colours are there, and later ones come up`() {
        val world = Floors.world()
        world.paint(listOf(true, false, false, false))
        assertEquals(1f, world.painted[0])
        assertEquals(0f, world.painted[1])
        assertTrue(world.runOut())
        val was = world.crystal.at
        world.paint(listOf(true, true, false, false))
        world.step(1f / 60)
        assertTrue(world.painted[1] > 0 && world.painted[1] < 0.5f)
        assertTrue(world.runOut())
        assertEquals(listOf(1f, 1f, 0f, 0f), world.painted.toList())
        assertEquals(was, world.crystal.at)
    }
}
