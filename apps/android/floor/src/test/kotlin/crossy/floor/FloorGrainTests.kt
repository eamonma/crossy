package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The drag as Android plays it. The iPhone has one long note whose strength follows the crystal; an Android phone
 *  has only single small ticks, so the drag is a grain of them, by how far the crystal has gone and never too many a
 *  second. Each is as strong as the iPhone's note is at that speed. */
class FloorGrainTests {
    private fun ticks(grain: FloorGrain, speed: Float, seconds: Double, from: Double = 0.0, glaze: Boolean = true) =
        (0 until (seconds * 120).toInt()).mapNotNull { grain.drag(speed, glaze, 1.0 / 120, at = from + it / 120.0) }

    @Test
    fun `at rest there is none, and going there is one for so many points`() {
        assertEquals(0, ticks(FloorGrain(), 0f, 1.0).size)
        val slow = ticks(FloorGrain(), 60f, 1.0).size
        val some = ticks(FloorGrain(), 200f, 1.0).size
        assertTrue(slow in 3..12, "$slow")
        assertTrue(some > slow * 2, "$some")
    }

    @Test
    fun `a fast one is no buzz`() {
        assertTrue(ticks(FloorGrain(), 2600f, 1.0).size <= 34)
    }

    @Test
    fun `each is as strong as the approved drag at that speed`() {
        for (speed in listOf(100f, 420f, 1500f)) {
            assertEquals(FloorFeel.drag(speed, true).intensity, ticks(FloorGrain(), speed, 1.0).last())
        }
        assertEquals(FloorFeel.drag(420f, false).intensity, ticks(FloorGrain(), 420f, 1.0, glaze = false).last())
    }

    /** On Android whatever is asked for next cuts off what is playing, so a knock has the motor to itself. */
    @Test
    fun `a knock is left to finish`() {
        val grain = FloorGrain()
        grain.knock(FloorFeel.taps(FloorTold.Climbs), at = 1.0)
        assertNull((0..20).firstNotNullOfOrNull { grain.drag(800f, true, 1.0 / 120, at = 1.0 + it / 120.0) })
        assertTrue(ticks(grain, 800f, 0.5, from = 1.3).isNotEmpty())
    }

    /** The table turned fast goes past more puzzles than a hand can count. */
    @Test
    fun `a run of puzzles is thinned, and every one of a slow turn is felt`() {
        val fast = FloorGrain()
        assertTrue((0 until 100).count { fast.mayKnock(FloorTold.Night, at = 1 + it * 0.01) } in 15..30)
        val slow = FloorGrain()
        assertEquals(10, (0 until 10).count { slow.mayKnock(FloorTold.Night, at = 1 + it * 0.12) })
        assertTrue((0 until 3).all { fast.mayKnock(FloorTold.Table(1f), at = 5.0) }, "and nothing else is")
    }

    @Test
    fun `sharper is a tick, duller a thud, and what goes on is low`() {
        val joint = FloorFeel.taps(FloorTold.Joint(1f)).map { FloorGrain.beat(it) }
        val table = FloorFeel.taps(FloorTold.Table(1f)).map { FloorGrain.beat(it) }
        assertEquals(listOf(FloorGrain.Beat.TICK), joint)
        assertEquals(listOf(FloorGrain.Beat.THUD, FloorGrain.Beat.LOW), table)
        assertEquals(listOf(FloorGrain.Beat.CLICK), FloorFeel.taps(FloorTold.Edge(1f)).map { FloorGrain.beat(it) })
    }
}
