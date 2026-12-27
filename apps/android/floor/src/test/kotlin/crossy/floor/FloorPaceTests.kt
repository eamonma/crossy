package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** A phone that cannot keep up draws fewer points and never fewer frames, until fewer points would be seen. */
class FloorPaceTests {
    private val fast = 1.0 / 120
    private val plain = 1.0 / 60

    @Test
    fun `it draws every point of the screen, and never more than three for each of its own`() {
        assertEquals(2.625f, FloorPace(2.625f, plain).density)
        assertEquals(3f, FloorPace(4f, plain).density)
        assertEquals(1f, FloorPace(1f, plain).density)
    }

    @Test
    fun `a chip that keeps up is left alone`() {
        val pace = FloorPace(3f, fast)
        repeat(20) { assertFalse(pace.took(0.006)) }
        assertEquals(3f, pace.density)
    }

    @Test
    fun `one that does not draws fewer points a step at a time`() {
        val pace = FloorPace(3f, plain)
        assertTrue(pace.took(0.02))
        assertEquals(2.6f, pace.density, 1e-5f)
        assertTrue(pace.took(0.016))
        assertEquals(2.2f, pace.density, 1e-5f)
        assertFalse(pace.took(0.012))
    }

    /** Most phones with a fast screen have a middling chip behind it. It does not go soft for the fast screen's sake. */
    @Test
    fun `on a fast screen it gives up the fast frames before the picture is soft`() {
        val pace = FloorPace(2.6f, fast)
        while (pace.took(0.012)) Unit
        assertEquals(2f, pace.density, 1e-5f)
        assertEquals(plain, pace.every, 1e-9)
        assertFalse(pace.took(0.012), "which is quick enough for sixty a second")
    }

    @Test
    fun `there is an end to it`() {
        val pace = FloorPace(3f, fast)
        var steps = 0
        while (pace.took(0.5)) steps++
        assertEquals(1.5f, pace.density, 1e-5f)
        assertEquals(plain, pace.every, 1e-9)
        assertTrue(steps < 8)
        val coarse = FloorPace(1.3f, plain)
        assertFalse(coarse.took(0.5), "a coarse screen has no points to spare")
    }

    /** Some chips do not say how long they had a frame for. Then it goes by how many come late. */
    @Test
    fun `where the chip says nothing, it goes by the late ones`() {
        val pace = FloorPace(3f, plain)
        assertFalse(pace.late(0.1))
        assertTrue(pace.late(0.5))
        assertEquals(2.6f, pace.density, 1e-5f)
    }

    @Test
    fun `at sixty on a faster screen, every other frame is passed over`() {
        val pace = FloorPace(3f, fast)
        while (pace.took(0.5)) Unit
        assertFalse(pace.isDue(sinceLast = fast))
        assertTrue(pace.isDue(sinceLast = 2 * fast))
        assertTrue(FloorPace(3f, fast).isDue(sinceLast = fast))
    }
}
