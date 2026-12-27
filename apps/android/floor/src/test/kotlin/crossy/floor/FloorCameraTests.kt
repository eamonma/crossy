package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The one view over the floor, for fingers and for drawing. The twin of iOS FloorCameraTests. */
class FloorCameraTests {
    private val frame = Floors.phone

    @Test
    fun `a point of the floor is where a finger finds it`() {
        val camera = FloorCamera(V2(0.4f, -0.7f), 82f)
        for (point in listOf(V2(0f, 0f), V2(1.5f, -2f), V2(-0.3f, 3f))) {
            val back = camera.floor(camera.see(V3(point.x, -point.y, 0f), frame).at, frame)
            assertNear(point.x, back.x, 1e-3f)
            assertNear(point.y, back.y, 1e-3f)
        }
    }

    @Test
    fun `and so is a point of the table's top, which is higher`() {
        val camera = FloorCamera(V2(0.4f, -0.7f), 82f)
        for (high in listOf(0f, 0.3f, 0.9f)) for (point in listOf(V2(0f, 0f), V2(0.8f, -0.4f))) {
            assertTrue(camera.onLevel(camera.see(V3(point.x, -point.y, high), frame).at, high, frame).far(point) < 1e-3f)
        }
    }

    /** What the shaders multiply by puts a thing where `see` says it is. OpenGL's depth goes from -1 to 1. */
    @Test
    fun `the matrix and the finger agree`() {
        val camera = FloorCamera(V2(0.4f, -0.7f), 82f)
        val m = camera.matrix(frame)
        fun clip(p: V3) = FloatArray(4) { row -> m[row] * p.x + m[4 + row] * p.y + m[8 + row] * p.z + m[12 + row] }
        for (point in listOf(V3(0f, 0f, 0f), V3(1.5f, 2f, 0.6f), V3(-1f, -3f, -0.07f))) {
            val c = clip(point)
            val seen = camera.see(point, frame).at
            assertNear(seen.x, (c[0] / c[3] * 0.5f + 0.5f) * frame.size.x, 0.02f)
            assertNear(seen.y, (0.5f - c[1] / c[3] * 0.5f) * frame.size.y, 0.02f)
            assertTrue(c[2] / c[3] in -1f..1f)
        }
        val low = clip(V3(0f, 0f, 0f))
        val high = clip(V3(0f, 0f, 1f))
        assertTrue(low[2] / low[3] > high[2] / high[3], "what is nearer the reader has less depth")
    }

    @Test
    fun `the whole floor fits between what stands over it`() {
        for (plan in listOf(Floors.few, FloorPlan(listOf(FloorStone(1, 12, -7, 15, 15))))) {
            val camera = FloorCamera.whole(plan.edges, frame)
            val e = plan.edges
            for (corner in listOf(V2(e.left, e.top), V2(e.right, e.top), V2(e.left, e.bottom), V2(e.right, e.bottom))) {
                val at = camera.see(V3(corner.x, -corner.y, 0f), frame).at
                assertTrue(at.x > frame.left - 1 && at.x < frame.size.x - frame.right + 1)
                assertTrue(at.y > frame.top - 1 && at.y < frame.size.y - frame.bottom + 1)
            }
            assertTrue(camera.scale <= FloorCamera.LARGEST * 440 + 0.01f)
        }
    }

    @Test
    fun `coming closer, what is under the fingers stays there`() {
        val edges = FloorBox(-4f, -6f, 4f, 6f)
        val whole = FloorCamera.whole(edges, frame)
        val fingers = V2(250f, 500f)
        val held = whole.floor(fingers, frame)
        val near = whole.moved(whole.scale * 2, held, fingers, whole, edges, frame)
        assertNear(whole.scale * 2, near.scale, 0.01f)
        val now = near.floor(fingers, frame)
        assertNear(held.x, now.x, 0.02f)
        assertNear(held.y, now.y, 0.02f)
    }

    @Test
    fun `it goes no further out than the whole`() {
        val edges = FloorBox(-4f, -6f, 4f, 6f)
        val whole = FloorCamera.whole(edges, frame)
        assertEquals(whole, whole.moved(3f, V2.ZERO, V2(1f, 1f), whole, edges, frame))
    }
}
