package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.PI
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The table turned back in time, twelve puzzles to a turn, and forward to today again by itself. The twin of iOS
 *  FloorTurningTests. */
class FloorTurningTests {
    private val whole = (2 * PI).toFloat()

    private fun FloorTurning.far(by: Float) {
        take(0f)
        for (i in 1..20) drag((by * i / 20).IEEErem(whole))
    }

    @Test
    fun `a whole turn to the left is twelve puzzles back`() {
        val turning = FloorTurning(30)
        turning.far(-whole)
        assertNear(18f, turning.shown, 0.05f)
    }

    @Test
    fun `past today and before the first, it leans and goes no further`() {
        val turning = FloorTurning(5)
        turning.far(4f)
        assertEquals(5f, turning.shown)
        assertTrue(turning.turn < 0.6f)
        turning.letGo(0f)
        turning.far(-9f)
        assertEquals(0f, turning.shown)
    }

    @Test
    fun `let go, it waits a moment, and winds forward to today`() {
        val turning = FloorTurning(30)
        turning.far(-3f)
        turning.letGo(0f)
        repeat(60) { turning.step(1f / 120, isCalm = false) }
        assertNear(30 - 3 / whole * 12, turning.shown, 0.1f)
        var left = 1200
        while (left-- > 0 && turning.step(1f / 120, isCalm = false)) Unit
        assertEquals(0f, turning.turn)
        assertEquals(30f, turning.shown)
    }

    @Test
    fun `held by an adjustment, it stays until it is let go`() {
        val turning = FloorTurning(30)
        turning.hold(12)
        var left = 600
        while (left-- > 0 && turning.step(1f / 120, isCalm = false)) Unit
        assertNear(12f, turning.shown, 0.05f)
        assertFalse(turning.step(1f / 120, isCalm = false))
    }

    // On the floor

    @Test
    fun `the floor is as it was then, and says each puzzle it goes past`() {
        val world = Floors.world()
        world.runOut()
        world.turnBack(2)
        val told = world.run(3f)
        assertEquals(2, world.shown)
        assertEquals(listOf(1f, 1f, 0f, 0f), world.here.toList())
        assertEquals(2, told.count { it == FloorTold.Night })
        world.turnForward()
        assertTrue(world.runOut())
        assertEquals(listOf(1f, 1f, 1f, 1f), world.here.toList())
        assertEquals(4, world.shown)
    }

    @Test
    fun `a puzzle that is not there yet is not under the crystal or a finger`() {
        val world = Floors.world()
        world.runOut()
        world.turnBack(2)
        world.run(3f)
        assertNull(world.slab(world.plan.slabs[3].middle))
        assertEquals(1, world.slab(world.plan.slabs[1].middle))
    }

    /** Pressed in its place, the table comes up large enough to turn by its rim, the crystal still in its seat. */
    @Test
    fun `the table comes up to be turned, and goes down again`() {
        for (scale in listOf(26f, 80f, 150f)) {
            val world = Floors.world()
            world.camera = FloorCamera(V2.ZERO, scale)
            world.runOut()
            val was = world.table.radius * scale
            world.raiseTable(true)
            assertTrue(world.runOut())
            val now = world.table.radius * scale
            assertTrue(now > was * 1.04f)
            assertTrue(now > 84)
            assertTrue(now - world.crystalSize * scale > 30, "a rim to turn it by")
            world.raiseTable(false)
            world.runOut()
            assertNear(was, world.table.radius * scale, 0.1f)
        }
    }

    @Test
    fun `coming in, the table is up for a moment, and goes down by itself`() {
        val world = Floors.world()
        world.arrive()
        world.run(1f)
        assertTrue(world.isRaised)
        assertTrue(world.runOut())
        assertFalse(world.isRaised)
        world.isCalm = true
        world.arrive()
        assertFalse(world.isRaised)
    }

    @Test
    fun `animals stand where they stood then`() {
        val world = Floors.world(animals = listOf(FloorWorld.Standing("closer", 3, V2(1.3f, 0f))))
        world.runOut()
        world.stand(listOf(FloorWorld.Standing("closer", 1, V2(-1.3f, 0f))))
        world.run(5f)
        assertEquals(1, world.herd.size)
        assertTrue(world.herd[0].at.far(V2(-1.3f, 0f)) < 0.02f, "it walks there")
        world.stand(emptyList())
        world.run(2f)
        assertEquals(0, world.herd.size)
    }

    @Test
    fun `the bell stands while there is sound`() {
        val world = Floors.world()
        world.runOut()
        assertEquals(0f, world.bell.stands)
        world.setSound(true)
        assertTrue(world.runOut())
        assertEquals(1f, world.bell.stands)
        world.setSound(false)
        assertTrue(world.runOut())
        assertEquals(0f, world.bell.stands)
    }
}
