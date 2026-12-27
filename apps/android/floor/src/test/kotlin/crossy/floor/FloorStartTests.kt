package crossy.floor

import crossy.floor.FloorStart.Action
import crossy.floor.FloorStart.Need
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** How the floor gets its first frame, whatever order what it needs comes in, and what happens when it does not get
 *  one: once more from nothing, and then the list. It is never left as bare ground. The twin of iOS
 *  FloorStartTests. */
class FloorStartTests {
    private fun <T> orders(all: List<T>): List<List<T>> {
        val first = all.firstOrNull() ?: return listOf(emptyList())
        return orders(all.drop(1)).flatMap { rest -> (0..rest.size).map { rest.take(it) + first + rest.drop(it) } }
    }
    private fun started(vararg without: Need) = FloorStart().apply {
        show(true)
        for (need in Need.entries) if (need !in without) set(need, true)
    }

    /** The puzzles may come before the surface or after, and the shaders before either or last. */
    @Test
    fun `in every order it draws once everything is there, and not before`() {
        val all = orders(Need.entries)
        assertEquals(24, all.size)
        for (order in all) {
            val start = FloorStart()
            for (need in order) {
                assertFalse(start.runs, "$order at $need")
                start.set(need, true)
            }
            assertTrue(start.runs, "$order")
        }
    }

    @Test
    fun `at rest it stops, and anything new draws again`() {
        val start = started()
        start.rests()
        assertFalse(start.runs)
        start.wake()
        assertTrue(start.runs)
    }

    @Test
    fun `off the screen and back it draws again, also when it was at rest`() {
        val start = started()
        start.drew(1.0)
        start.rests()
        start.set(Need.SURFACE, false)
        start.wake()
        assertFalse(start.runs)
        start.set(Need.SURFACE, true)
        assertTrue(start.runs)
    }

    /** While there is nothing to draw, or nobody to see it, nothing is late. */
    @Test
    fun `its time runs only while it is wanted on the screen`() {
        val start = FloorStart()
        start.show(true)
        start.set(Need.SURFACE, true)
        start.set(Need.LOOK, true)
        for (second in 0 until 60) assertNull(start.check(second.toDouble()))
        assertEquals(60.0, start.waited(60.0), "a wait for the puzzles is a wait")
        start.set(Need.PUZZLES, true)
        assertNull(start.check(60.0))
        start.show(false)
        assertNull(start.check(100.0))
        assertEquals(0.0, start.waited(100.0))
        start.show(true)
        assertNull(start.check(101.0))
        assertNull(start.check(104.0))
    }

    /** The page is up and the view that draws never got a surface: nothing there would ever say so. */
    @Test
    fun `the view that draws is not on the screen, and that is late too`() {
        val start = started(Need.SURFACE)
        assertNull(start.check(0.0))
        assertEquals(3.0, start.waited(3.0))
        assertEquals(Action.AGAIN, start.check(5.1))
        assertEquals(Action.GIVE_UP, start.check(10.3))
    }

    @Test
    fun `no frame in a few seconds is tried once more from nothing, and then given up`() {
        val start = started(Need.SHADERS)
        assertNull(start.check(0.0))
        assertNull(start.check(4.9))
        assertEquals(Action.AGAIN, start.check(5.1))
        assertNull(start.check(5.2))
        assertNull(start.check(10.0))
        assertEquals(Action.GIVE_UP, start.check(10.3))
        assertNull(start.check(30.0), "once")
        assertFalse(start.runs)
        assertTrue(start.hasGivenUp)
    }

    /** A phone that compiles slowly is getting there, and is not started over for that. There is an end to it. */
    @Test
    fun `a step done gives it more time, but not for ever`() {
        val start = started(Need.SHADERS)
        assertNull(start.check(0.0))
        for (second in 1..11) {
            start.stepped(second.toDouble())
            assertNull(start.check(second + 0.5))
        }
        start.stepped(12.0)
        assertEquals(Action.AGAIN, start.check(12.5))
    }

    @Test
    fun `what cannot be made is not waited for`() {
        val start = started(Need.SHADERS)
        assertNull(start.check(0.0))
        start.failed()
        assertEquals(Action.AGAIN, start.check(0.2))
        start.failed()
        assertEquals(Action.GIVE_UP, start.check(0.4))
    }

    @Test
    fun `frames that end in an error are not frames, and a run of them later starts over`() {
        val start = started()
        assertNull(start.check(0.0))
        repeat(3) { start.broke() }
        assertEquals(Action.AGAIN, start.check(0.1))
        start.set(Need.SHADERS, true)
        start.drew(1.0)
        start.broke()
        start.drew(2.0)
        start.broke()
        assertNull(start.check(3.0), "one bad frame among good ones is nothing")
        repeat(3) { start.broke() }
        assertEquals(Action.GIVE_UP, start.check(4.0))
    }

    /** Frames lost while the app was behind another are no reason to take a good floor away. */
    @Test
    fun `a floor that has drawn for long has both its tries again`() {
        val start = started()
        assertNull(start.check(0.0))
        repeat(3) { start.broke() }
        assertEquals(Action.AGAIN, start.check(0.1))
        start.set(Need.SHADERS, true)
        start.drew(1.0)
        start.drew(60.0)
        repeat(3) { start.broke() }
        assertEquals(Action.AGAIN, start.check(61.0))
    }

    /** The screen the app comes back to has nothing on it, whatever it had before. */
    @Test
    fun `in front again, a frame is waited for as the first was`() {
        val start = started()
        start.drew(1.0)
        start.show(false)
        assertEquals(0.0, start.waited(50.0))
        start.show(true)
        assertNull(start.check(50.0))
        assertEquals(2.0, start.waited(52.0))
        assertEquals(Action.AGAIN, start.check(55.1))
    }

    /** Android takes the chip away from an app behind another as a matter of course, and that is not a fault: what
     *  was there is made again, however often. */
    @Test
    fun `a chip that was taken away is asked for again, and that is no try`() {
        val start = started()
        start.drew(1.0)
        for (time in 2..9) {
            start.lost(time.toDouble())
            assertFalse(start.runs)
            assertNull(start.check(time + 0.1))
            start.set(Need.SHADERS, true)
            assertTrue(start.runs)
            start.drew(time + 0.5)
        }
        assertFalse(start.hasGivenUp)
        start.lost(20.0)
        assertEquals(1.0, start.waited(21.0), "and it is waited for as the first frame was")
        assertEquals(Action.AGAIN, start.check(25.2))
    }
}
