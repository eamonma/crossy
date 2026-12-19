// Held Backspace (design/solve/UX.md, 17.6), twin of apps/ios KeyRepeatTests: the repeat's timing as
// a pure state machine over an injected clock. Idle, armed (held, waiting out the delay), repeating
// (one step per interval); down arms, tick(now) reports a due step, up and cancel return to idle.
package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KeyRepeatTests {
    @Test
    fun `idle never steps until a key goes down, heldBackspace`() {
        val model = KeyRepeat()
        assertEquals(KeyRepeat.Phase.Idle, model.phase)
        assertNull(model.nextDeadline)
        assertFalse(model.tick(0.0))
        assertFalse(model.tick(100.0))
    }

    @Test
    fun `down arms for the delay, then the first repeat is due, heldBackspace`() {
        val model = KeyRepeat()
        model.down(10.0)
        assertEquals(KeyRepeat.Phase.Armed(10.0 + KeyRepeat.DELAY), model.phase)
        assertFalse(model.tick(10.1), "a tap's hold never repeats")
        assertFalse(model.tick(10.349))
        assertTrue(model.tick(10.0 + KeyRepeat.DELAY))
        assertEquals(KeyRepeat.Phase.Repeating(10.0 + KeyRepeat.DELAY + KeyRepeat.INTERVAL), model.phase)
    }

    @Test
    fun `the constants are the contract's 350 ms and 12 a second, heldBackspace`() {
        assertEquals(0.35, KeyRepeat.DELAY)
        assertEquals(0.083, KeyRepeat.INTERVAL)
        assertEquals(12.0, 1 / KeyRepeat.INTERVAL, 0.1)
    }

    @Test
    fun `held for a second it steps about twelve times a second after the delay, heldBackspace`() {
        val model = KeyRepeat()
        model.down(0.0)
        val steps = mutableListOf<Double>()
        for (ms in 0..1350) {
            val now = ms / 1000.0
            if (model.tick(now)) steps.add(now)
        }
        assertEquals(0.35, steps.first(), 0.0011)
        assertEquals(13, steps.size)
        for ((a, b) in steps.zipWithNext()) assertEquals(KeyRepeat.INTERVAL, b - a, 0.0011)
    }

    @Test
    fun `a late tick fires one step and reschedules from now, heldBackspace`() {
        val model = KeyRepeat()
        model.down(0.0)
        assertTrue(model.tick(2.0))
        assertFalse(model.tick(2.0))
        assertEquals(KeyRepeat.Phase.Repeating(2.0 + KeyRepeat.INTERVAL), model.phase)
    }

    @Test
    fun `up and cancel stop it from either held phase, heldBackspace`() {
        val model = KeyRepeat()
        model.down(0.0)
        model.up()
        assertFalse(model.tick(1.0))
        model.down(1.0)
        assertTrue(model.tick(1.4))
        model.cancel()
        assertEquals(KeyRepeat.Phase.Idle, model.phase)
        assertFalse(model.tick(9.0))
    }

    @Test
    fun `a fresh press re-arms from its own time, heldBackspace`() {
        val model = KeyRepeat()
        model.down(0.0)
        assertTrue(model.tick(0.5))
        model.up()
        model.down(0.6)
        assertFalse(model.tick(0.7))
        assertFalse(model.tick(0.6 + KeyRepeat.DELAY - 0.001))
        assertTrue(model.tick(0.6 + KeyRepeat.DELAY))
    }
}
