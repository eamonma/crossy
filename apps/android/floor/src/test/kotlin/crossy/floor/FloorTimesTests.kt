package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** The twin of iOS FloorTimesTests. */
class FloorTimesTests {
    @Test
    fun `it says the rate, the late ones, and every frame drawn`() {
        val times = FloorTimes()
        times.frame(apart = null, due = 1.0 / 120, step = 0.001)
        for (i in 0 until 100) {
            times.frame(apart = if (i == 50) 2.0 / 120 else 1.0 / 120, due = 1.0 / 120, step = if (i == 7) 0.004 else 0.001)
        }
        val told = times.told
        assertEquals(100 / (101.0 / 120), told.rate, 0.1)
        assertEquals(1, told.late)
        assertEquals(1.0, told.step.mid, 1e-6)
        assertEquals(4.0, told.step.worst, 1e-6)
        assertEquals(101, told.drawn)
    }

    @Test
    fun `it answers for the chip only once there are enough frames, and then starts over`() {
        val times = FloorTimes()
        repeat(9) { times.drawn(0.009) }
        assertNull(times.takeDraw(over = 10))
        times.drawn(0.1)
        assertEquals(0.009, times.takeDraw(over = 10))
        assertNull(times.takeDraw(over = 10))
    }

    @Test
    fun `a frame that ends in an error is counted, and its error kept`() {
        val times = FloorTimes()
        times.asked()
        times.asked()
        times.seen()
        times.broke("the surface went")
        assertEquals(FloorTimes.Done(seen = 1, broken = 1), times.takeDone())
        assertEquals(FloorTimes.Counts(asked = 2, seen = 1, broken = 1, error = "the surface went"), times.counts)
        times.broke("the surface went")
        times.seen()
        assertEquals(FloorTimes.Done(seen = 1, broken = 0), times.takeDone(), "a whole one ends the run")
    }

    @Test
    fun `the last few notes are kept, and one said again is not added`() {
        val times = FloorTimes()
        repeat(3) { times.note("the same") }
        for (i in 0 until 12) times.note("$i")
        assertEquals((4..11).map { "$it" }, times.notes)
    }
}
