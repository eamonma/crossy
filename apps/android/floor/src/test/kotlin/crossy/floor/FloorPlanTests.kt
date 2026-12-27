package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Where the puzzles lie and what is under a point. The table's own square has its middle at 0, 0 (PROTOCOL.md
 *  section 12d), and one unit here is fifteen squares. The twin of iOS FloorPlanTests. */
class FloorPlanTests {
    @Test
    fun `a stone of true size lies from the middle of the table's own square`() {
        val slab = FloorPlan(listOf(FloorStone(1, x = -7, y = 12, cols = 15, rows = 21))).slabs[0]
        assertNear(1f, slab.size.x, 1e-5f)
        assertNear(1.4f, slab.size.y, 1e-5f)
        // Squares -7 to 7 are even about the middle.
        assertNear(0f, slab.middle.x, 1e-5f)
        // Squares 12 to 32.
        assertNear(22f / 15, slab.middle.y, 1e-5f)
    }

    @Test
    fun `a point is on the stone whose squares hold it, and on none in a joint`() {
        val plan = Floors.few
        assertEquals(0, plan.slab(V2(12f / 15, 0f)))
        assertEquals(1, plan.slab(V2(-1.2f, 0.2f)))
        assertEquals(3, plan.slab(V2(0f, 28f / 15)))
        // The empty square between the third stone, 12 to 26, and the fourth, from 28.
        assertNull(plan.slab(V2(0f, 27f / 15)))
        assertNull(plan.slab(V2.ZERO))
        assertNull(plan.slab(V2(9f, 9f)))
    }

    @Test
    fun `the closer stone is the one whose edge is nearest, and not whose middle is`() {
        val plan = FloorPlan(listOf(FloorStone(1, 12, 0, 21, 21), FloorStone(2, 0, 12, 5, 5)))
        assertEquals(0, plan.closest(V2(11f / 15, 5f / 15)))
    }

    @Test
    fun `the floor ends a little past its stones, and a point outside comes back to its edge`() {
        val plan = Floors.few
        val on = V2(1.2f, 0.1f)
        assertEquals(on, plan.nearest(on))
        val off = plan.nearest(V2(5f, 0.1f))
        assertNear(0.1f, off.y, 1e-5f)
        assertNear(26.5f / 15 + FloorPlan.MARGIN, off.x, 1e-4f)
    }

    @Test
    fun `the table is floor with no puzzle at all`() {
        val plan = FloorPlan(emptyList())
        assertEquals(V2(0.3f, 0.2f), plan.nearest(V2(0.3f, 0.2f)))
        assertTrue(plan.edges.right > 0.7f && plan.edges.right < 1)
    }

    @Test
    fun `stones one square apart are neighbours, and far ones are not`() {
        assertEquals(listOf(3), Floors.few.neighbours[2].toList())
        assertEquals(emptyList<Int>(), Floors.few.neighbours[0].toList())
    }

    @Test
    fun `the edges hold every stone`() {
        val edges = Floors.few.edges
        assertNear(-27.5f / 15, edges.left, 1e-4f)
        assertNear(26.5f / 15, edges.right, 1e-4f)
        assertNear(32.5f / 15, edges.bottom, 1e-4f)
    }
}
