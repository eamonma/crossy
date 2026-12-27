package crossy.floor

import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The floor's sound: none until it is asked for, thinned so that a run is heard as a run, and quiet. The twin of
 *  iOS FloorSoundTests. */
class FloorSoundTests {
    @Test
    fun `with the bell down, nothing is heard`() {
        val sounds = FloorSounds(isOn = false)
        for (told in listOf(FloorTold.Joint(1f), FloorTold.Table(1f), FloorTold.Lands(1f), FloorTold.Night, FloorTold.Plays)) {
            assertNull(sounds.hear(told, note = 3, at = 10.0))
        }
        assertNull(sounds.square(1, at = 11.0))
    }

    @Test
    fun `each thing has its own sound, louder for more force`() {
        fun heard(told: FloorTold) = FloorSounds(isOn = true).hear(told, note = 2, at = 10.0)!!
        assertEquals(FloorSounds.Kind.SLAB, heard(FloorTold.Joint(0.5f)).kind)
        assertEquals(FloorSounds.Kind.HEAVY, heard(FloorTold.Table(1f)).kind)
        assertEquals(FloorSounds.Kind.HEAVY, heard(FloorTold.Lands(1f)).kind)
        assertEquals(FloorSounds.Kind.SMALL, heard(FloorTold.Bump(1f)).kind)
        assertEquals(FloorSounds.Kind.TICK, heard(FloorTold.Plays).kind)
        assertTrue(heard(FloorTold.Joint(1f)).loud > heard(FloorTold.Joint(0.2f)).loud)
    }

    @Test
    fun `a run is thinned`() {
        val sounds = FloorSounds(isOn = true)
        val heard = (0 until 100).count { sounds.hear(FloorTold.Joint(1f), note = it, at = 10 + it * 0.004) != null }
        assertTrue(heard in 6..19)
    }

    @Test
    fun `a struck plate is short, starts and ends at nothing, and does not clip`() {
        for (kind in FloorSounds.Kind.entries) for (note in 0 until kind.notes) {
            val wave = kind.wave(note, 44_100.0)
            assertTrue(wave.size / 44_100.0 < 1)
            assertNear(0f, wave.first(), 0.01f)
            assertNear(0f, wave.last(), 0.01f)
            assertTrue(wave.maxOf { abs(it) } in 0.05f..1.2f, "$kind")
        }
    }
}
