package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The animals: one gets up on a crystal that comes gently, the others are shoved aside. The twin of iOS
 *  FloorHerdTests. */
class FloorHerdTests {
    private fun world() = Floors.world(animals = listOf(FloorWorld.Standing("closer", 0, V2(1.3f, 0f)))).also { it.runOut() }

    @Test
    fun `come upon gently, it gets up, and rides`() {
        val world = world()
        assertTrue(FloorTold.Climbs in world.drawTo(V2(1.2f, 0f), over = 1.2f))
        assertEquals(0, world.rider)
        world.run(1f)
        val foot = world.footOf(0)
        assertNear(world.crystal.at.x, foot.x, 0.02f)
        assertTrue(foot.z > world.crystalSize * 0.9f)
    }

    @Test
    fun `come upon fast, it is shoved over the glaze, and stops on the floor`() {
        val world = world()
        val told = world.drawTo(V2(1.2f, 0f), over = 0.1f) + world.run(3f)
        assertNull(world.rider, "one that was shoved does not get up on what shoved it")
        assertTrue(told.any { it is FloorTold.Bump })
        val at = world.herd[0].at
        assertTrue(at.far(world.plan.nearest(at)) < 1e-3f)
        assertTrue(at.far(world.crystal.at) > 0.3f)
    }

    @Test
    fun `a hard throw leaves the rider behind`() {
        val world = world()
        world.drawTo(V2(1.2f, 0f), over = 1.2f)
        world.run(0.5f)
        world.letGo(V2(-1400f, 0f))
        assertNull(world.rider)
    }

    @Test
    fun `when the crystal is on the table, its rider walks home`() {
        val world = world()
        world.drawTo(V2(1.2f, 0f), over = 1.2f)
        world.run(0.5f)
        world.drawTo(V2(0.05f, 0f), over = 1f)
        world.letGo(V2.ZERO)
        world.run(6f)
        assertNull(world.rider)
        assertTrue(world.herd[0].at.far(V2(1.3f, 0f)) < 0.02f)
        assertTrue(world.runOut())
    }

    @Test
    fun `they are never too small to make out`() {
        assertNear(36f, FloorWorld.width(26f) * 26, 0.01f)
        assertNear(0.86f, FloorWorld.width(200f), 0.01f)
    }
}
