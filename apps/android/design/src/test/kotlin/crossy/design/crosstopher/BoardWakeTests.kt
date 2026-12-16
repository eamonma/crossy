package crossy.design.crosstopher

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class BoardWakeTests {
    private val finish = FinishWake(block = 4, cell = 3, gaze = Vec2(-0.7, 0.0))

    @Test
    fun `one active wake - a finish interrupts a glance and holds for its own duration`() {
        val glance = BoardWakeRun(finish.block, finish.gaze, WakeKind.MILESTONE, 0.0)
        val full = BoardWakeRun(finish.block, finish.gaze, WakeKind.FINISH, 0.5)
        assertEquals(full, glance.admit(full))
        assertTrue(full.activeAt(8.0))
        assertFalse(full.activeAt(8.5))
    }

    @Test
    fun `one active wake - later glances and finishes are dropped while a finish plays`() {
        val full = BoardWakeRun(finish.block, finish.gaze, WakeKind.FINISH, 0.0)
        assertEquals(full, full.admit(full.copy(startedAt = 4.0)))
        assertEquals(full, full.admit(full.copy(kind = WakeKind.MILESTONE, startedAt = 4.0)))
        assertEquals(full.copy(startedAt = 8.0), full.admit(full.copy(startedAt = 8.0)))
    }

    @Test
    fun `one active wake - a glance drops another glance while it is playing`() {
        val glance = BoardWakeRun(finish.block, finish.gaze, WakeKind.MILESTONE, 2.0)
        assertEquals(glance, glance.admit(glance.copy(startedAt = 2.5)))
        assertEquals(glance.copy(startedAt = 3.0), glance.admit(glance.copy(startedAt = 3.0)))
    }

    @Test
    fun `replay arrival wakes every time play lands the last square`() {
        repeat(2) {
            assertTrue(replayArrivedAtFinish(playing = true, before = 11.9, after = 12.0, count = 12))
            assertFalse(replayArrivedAtFinish(playing = true, before = 12.0, after = 12.0, count = 12))
        }
    }

    @Test
    fun `replay arrival excludes a scrub glide step or empty replay`() {
        assertFalse(replayArrivedAtFinish(playing = false, before = 11.9, after = 12.0, count = 12))
        assertFalse(replayArrivedAtFinish(playing = true, before = 0.0, after = 0.0, count = 0))
    }

    @Test
    fun `replay arrival chooses the finishing block and stays asleep under Reduce Motion`() {
        assertEquals(finish.block, FinishWakeChooser.wake(true, 3, false, 5, setOf(4))?.block)
        assertNull(FinishWakeChooser.wake(true, 3, true, 5, setOf(4)))
    }
}
