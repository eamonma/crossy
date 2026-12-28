package crossy.floor

import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** How the crystal moves: after the finger, on when it is let go, never off the floor, and down on the table. The
 *  twin of iOS FloorCrystalTests. */
class FloorCrystalTests {
    private fun still(plan: FloorPlan = Floors.few) = Floors.world(plan).also { it.runOut() }
    private inline fun <reified T : FloorTold> List<FloorTold>.many() = count { it is T }

    @Test
    fun `it starts on the table, and is still and lit`() {
        val world = Floors.world()
        assertTrue(world.crystal.isOnTable)
        assertTrue(world.runOut())
        assertTrue(world.lamp > 0.9f)
    }

    @Test
    fun `a floor of any size opens with all of it in view, and stays whole when the screen changes`() {
        val long = FloorPlan(List(12) { FloorStone(it + 1, x = -7, y = 12 + it * 16, cols = 15, rows = 15) })
        for (plan in listOf(Floors.few, long)) {
            val world = FloorWorld(plan, emptyList(), Floors.inHand)
            world.frame = Floors.phone
            assertEquals(FloorCamera.whole(plan.edges, Floors.phone), world.camera)
            assertFalse(world.isNear)
            world.frame = FloorFrame(V2(956f, 440f))
            assertEquals(world.whole, world.camera)
        }
    }

    @Test
    fun `it comes after the finger, and gets there`() {
        val world = still()
        world.drawTo(V2(1.3f, 0f), over = 0.15f)
        assertTrue(world.crystal.at.x < 1.25f, "it is heavy, so it is behind")
        assertTrue(world.crystal.at.x > 0.3f)
        world.run(1f)
        assertNear(1.3f, world.crystal.at.x, 0.01f)
        assertFalse(world.crystal.isOnTable)
    }

    @Test
    fun `held still, nothing moves and nothing is drawn`() {
        val world = still()
        world.drawTo(V2(1.3f, 0f), over = 0.3f)
        assertTrue(world.runOut(), "a finger that keeps still asks for no frame")
    }

    @Test
    fun `thrown, it goes on slower and slower, and stops square on a puzzle`() {
        val world = still()
        world.drawTo(V2(0f, 0.95f), over = 0.5f)
        world.letGo(V2(0f, 420f))
        val from = world.crystal.at.y
        world.run(0.2f)
        assertTrue(world.crystal.at.y > from + 0.1f)
        assertTrue(world.runOut())
        val under = world.plan.slab(world.crystal.at)
        assertNotNull(under)
        assertTrue(world.crystal.at.far(world.plan.slabs[under!!].middle) < 0.02f)
    }

    @Test
    fun `a throw goes as far in the hand at every count`() {
        // The same throw on a floor drawn half as large goes twice as many squares.
        fun far(scale: Float): Float {
            val crystal = FloorCrystal()
            crystal.slide(V2(900f, 0f), scale)
            repeat(900) { crystal.glide(1f / 120, scale) }
            return crystal.at.x * scale
        }
        assertNear(far(60f), far(120f), 1f)
        assertTrue(far(120f) > 200)
    }

    @Test
    fun `the floor's edge stops it, and is felt`() {
        val world = still()
        world.drawTo(V2(1.3f, 0f), over = 0.4f)
        world.letGo(V2(2600f, 0f))
        var most = 0f
        val hits = ArrayList<Float>()
        repeat(600) {
            world.step(1f / 120)
            most = maxOf(most, world.crystal.at.x)
            world.takeTold().filterIsInstance<FloorTold.Edge>().forEach { hits += it.force }
        }
        assertTrue(most <= 26.5f / 15 + FloorPlan.MARGIN + 1e-4f)
        assertTrue(hits.isNotEmpty())
        assertTrue(hits[0] > 0.4f)
    }

    @Test
    fun `a finger cannot draw it off the floor`() {
        val world = still()
        val told = world.drawTo(V2(9f, 0f), over = 0.6f)
        world.run(1f)
        assertTrue(world.crystal.at.x <= 26.5f / 15 + FloorPlan.MARGIN + 0.02f)
        assertEquals(1, told.many<FloorTold.Edge>(), "met once, felt once")
    }

    @Test
    fun `one tick for each stone it comes over, and none on bare ground`() {
        val world = still()
        assertEquals(1, world.drawTo(V2(0f, 1.4f), over = 0.6f).many<FloorTold.Joint>())
        world.run(1f)
        world.letGo(V2.ZERO)
        world.runOut()
        assertEquals(1, world.drawTo(V2(0f, 2f), over = 0.6f).many<FloorTold.Joint>())
    }

    @Test
    fun `a slab dips on the side the crystal comes from`() {
        val world = still()
        // Down from the table on to the stone toward the reader, by its far side.
        world.press()
        var lowest = 0f
        for (i in 1..60) {
            world.drag(V2(0f, minOf(1f, i / 36f)))
            world.step(1f / 120)
            // Away from the reader is up in what is drawn.
            lowest = minOf(lowest, world.turnOf(2).act(V3(0f, 0.5f, 0f)).z)
        }
        assertTrue(lowest < -0.009f)
    }

    @Test
    fun `set down on the table, it knocks once, and lights the whole floor until a touch`() {
        val world = still()
        world.drawTo(V2(1.3f, 0f), over = 0.4f)
        world.run(0.5f)
        assertTrue(world.reach < 0.05f)
        world.letGo(V2.ZERO)
        world.runOut()
        world.drawTo(V2(0.1f, 0.1f), over = 0.5f)
        world.run(0.4f)
        assertTrue(world.crystal.high > world.table.top, "over the table it is held above that")
        world.letGo(V2.ZERO)
        assertEquals(1, world.run(3f).many<FloorTold.Table>())
        assertTrue(world.crystal.isOnTable)
        assertNear(world.table.top, world.crystal.high, 0.01f)
        assertTrue(world.reach > 0.95f)
        assertTrue(world.runOut(), "a lit floor at rest draws nothing")
        world.touch()
        world.run(2f)
        assertTrue(world.reach < 0.05f)
    }

    @Test
    fun `touched on its way down, it still sits down`() {
        val world = still()
        world.send(0)
        world.runOut()
        world.sitDown()
        world.run(0.15f)
        world.press()
        world.run(0.2f)
        world.letGo(V2.ZERO)
        assertTrue(world.runOut())
        assertEquals(V2.ZERO, world.crystal.at)
        assertNear(world.table.top, world.crystal.high, 0.01f)
    }

    /** With two hundred puzzles in view the table is smaller than the crystal, so it comes up to hold it. */
    @Test
    fun `the table is seen round the crystal at every scale`() {
        for (scale in listOf(20f, 26f, 40f, 80f, 160f)) {
            val world = Floors.world()
            world.camera = FloorCamera(V2.ZERO, scale)
            world.runOut()
            assertTrue(world.crystalSize < world.table.radius * 0.66f, "$scale")
            assertTrue(world.crystalSize * scale > 24, "$scale: large enough to take hold of")
        }
    }

    @Test
    fun `a fast throw over the table turns back from it`() {
        val world = still()
        world.drawTo(V2(-1.3f, 0f), over = 0.4f)
        world.run(0.6f)
        world.letGo(V2(1500f, 0f))
        val told = world.run(3f)
        assertTrue(world.crystal.at.x < 0)
        assertTrue(told.any { it is FloorTold.Edge })
    }

    @Test
    fun `sent to a puzzle, it goes there by itself`() {
        val world = still()
        world.send(2)
        assertTrue(world.runOut())
        assertTrue(world.crystal.at.far(world.plan.slabs[2].middle) < 0.02f)
    }

    @Test
    fun `with less motion a throw does not glide, and nothing rocks`() {
        val world = Floors.world()
        world.isCalm = true
        world.runOut()
        world.drawTo(V2(1.3f, 0f), over = 0.4f)
        world.run(0.5f)
        world.letGo(V2(-1500f, 0f))
        world.run(0.5f)
        assertTrue(world.crystal.at.x > 1)
        assertTrue(world.rocking.maxOf { maxOf(abs(it.tilt.x), abs(it.tilt.y)) } < 0.02f)
    }
}
