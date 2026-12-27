package crossy.floor

import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The desk bell: a thing to press, in a place of its own near a thumb, that never goes round with the table and never
 *  stands over a puzzle, the card or the way back. */
class FloorBellTests {
    private val screens = listOf(
        FloorFrame(V2(411f, 914f), top = 96f, left = 12f, bottom = 136f, right = 12f),
        // The smallest phone, and one on its side.
        FloorFrame(V2(320f, 568f), top = 96f, left = 12f, bottom = 124f, right = 12f),
        FloorFrame(V2(914f, 411f), top = 80f, left = 40f, bottom = 124f, right = 40f),
    )

    /** A block of dailies as wide and as high as this, the table's own place left out: the worst there is for a corner. */
    private fun block(wide: Int, high: Int) = FloorPlan(
        (-high..high).flatMap { y -> (-wide..wide).map { x -> x to y } }.filter { it != 0 to 0 }
            .mapIndexed { i, (x, y) -> FloorStone(i + 1, x * 16 - 7 + (if (x > 0) 3 else if (x < 0) -3 else 0), y * 16 - 7 + (if (y > 0) 3 else if (y < 0) -3 else 0), 15, 15) },
    )
    private val plans = listOf(Floors.few, FloorPlan(listOf(FloorStone(1, 12, -7, 15, 15))), FloorPlan(emptyList()), block(1, 1), block(3, 6), block(6, 2), block(7, 7))

    private fun world(plan: FloorPlan, frame: FloorFrame) = FloorWorld(plan, emptyList()).also {
        it.frame = frame
        it.runOut()
    }

    @Test
    fun `it is large enough for a finger on every screen, however many puzzles there are`() {
        for (frame in screens) for (plan in plans) {
            val bell = world(plan, frame).bellSeen
            assertTrue(bell.radius >= 22, "${plan.slabs.size} on ${frame.size}: ${bell.radius}")
        }
    }

    @Test
    fun `it is on the screen, over no puzzle, and clear of the card and the way back`() {
        for (frame in screens) for (plan in plans) {
            val world = world(plan, frame)
            val bell = world.bellSeen
            val what = "${plan.slabs.size} on ${frame.size}"
            assertTrue(bell.middle.x - bell.radius > 0 && bell.middle.x + bell.radius < frame.size.x, what)
            assertTrue(bell.middle.y - bell.radius >= frame.top, what)
            assertTrue(bell.middle.y + bell.radius <= frame.size.y - frame.bottom, what)
            for (slab in plan.slabs) {
                val low = world.onScreen(slab.middle - slab.size / 2f)
                val high = world.onScreen(slab.middle + slab.size / 2f)
                val near = V2(bell.middle.x.coerceIn(low.x, high.x), bell.middle.y.coerceIn(low.y, high.y))
                assertTrue(near.far(bell.middle) > bell.radius, "$what: over puzzle ${slab.number}")
            }
        }
    }

    @Test
    fun `it stays clear of the table and its chairs when that is up`() {
        for (frame in screens.take(2)) for (plan in plans) {
            val world = world(plan, frame)
            world.raiseTable(true)
            world.runOut()
            val table = world.tableSeen
            assertTrue(world.bellSeen.middle.far(table.middle) > table.radius * 1.05f + world.bellSeen.radius, "${plan.slabs.size} on ${frame.size}")
        }
    }

    @Test
    fun `it is near a thumb, in the lower half and to the side`() {
        for (plan in plans) {
            val bell = world(plan, screens[0]).bellSeen
            assertTrue(bell.middle.y > 457 && abs(bell.middle.x - 205) > 80, "$bell")
        }
    }

    @Test
    fun `the table turns and it does not`() {
        val world = world(Floors.few, screens[0])
        val was = world.bellPose
        world.turnBack(1)
        world.run(2f)
        assertEquals(was, world.bellPose)
    }

    /** The card is larger then, and there is nothing to press but the puzzle. */
    @Test
    fun `while a puzzle is in the hand it is not there`() {
        val world = world(Floors.few, screens[0])
        val was = world.bellPose
        world.takeUp(2)
        world.run(2f)
        assertTrue(world.bellPose.size < was.size * 0.01f)
        world.putBack()
        world.runOut()
        assertEquals(was, world.bellPose)
    }

    @Test
    fun `its button goes down under the finger with a knock, and comes up`() {
        val world = world(Floors.few, screens[0])
        assertEquals(TablePart.BELL, world.tableAt(world.bellSeen.middle))
        world.pressBell(true)
        assertEquals(listOf<FloorTold>(FloorTold.Button), world.run(0.12f))
        assertTrue(world.bell.down > 0.8f)
        world.pressBell(false)
        world.run(0.5f)
        assertEquals(0f, world.bell.down)
        assertTrue(world.runOut())
        assertTrue(FloorFeel.taps(FloorTold.Button).single().intensity > 0.3f)
    }

    @Test
    fun `it says whether there is sound, and shivers when it rings`() {
        val world = world(Floors.few, screens[0])
        assertFalse(world.bell.isOn)
        world.setSound(true)
        assertTrue(world.bell.isOn)
        val was = world.bellPose.turn
        world.run(0.05f)
        assertTrue(world.bellPose.turn != was)
        assertTrue(world.runOut())
        assertEquals(was, world.bellPose.turn)
        val calm = world(Floors.few, screens[0])
        calm.isCalm = true
        calm.setSound(true)
        assertFalse(calm.step(1f / 120))
    }
}
