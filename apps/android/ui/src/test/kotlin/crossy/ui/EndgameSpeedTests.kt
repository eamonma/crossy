// The speed (design/post-game/ENDGAME-SURFACE.md section 2.6), ported from iOS EndgameSpeedTests:
// five steps a tap walks round, a hold that doubles the chosen speed and never passes 4x, the control's
// reading and spoken forms, and a choice remembered on the device.

package crossy.ui

import crossy.store.endgame.Player
import crossy.ui.copy.EnglishCopy
import java.util.Locale
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class EndgameSpeedTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun steps_aTapWalksUpOne_andRoundToTheSlowestAfterTheFastest() {
        assertEquals(listOf(0.5, 0.75, 1.0, 1.5, 2.0), EndgameSpeed.STEPS)
        assertEquals(1.0, EndgameSpeed.STANDARD)
        assertEquals(0.75, EndgameSpeed.next(after = 0.5))
        assertEquals(1.0, EndgameSpeed.next(after = 0.75))
        assertEquals(1.5, EndgameSpeed.next(after = 1.0))
        assertEquals(2.0, EndgameSpeed.next(after = 1.5))
        assertEquals(0.5, EndgameSpeed.next(after = 2.0))
        assertEquals(1.5, EndgameSpeed.next(after = 1.2), "a value off the steps moves to the next one up")
    }

    @Test
    fun hold_doublesTheChosenSpeed_neverPastFour() {
        assertEquals(4.0, EndgameSpeed.MOST)
        assertEquals(listOf(1.0, 1.5, 2.0, 3.0, 4.0, 4.0), listOf(0.5, 0.75, 1.0, 1.5, 2.0, 3.0).map(EndgameSpeed::boosted))
        // The player plays at the same rate the control reads.
        for (s in EndgameSpeed.STEPS) assertEquals(Player.boostedSpeed(s), EndgameSpeed.boosted(s))
    }

    @Test
    fun control_readsTheChosenOrTheHeldSpeed_quietOnlyAtAnUnheldOneX() {
        assertEquals(EndgameSpeed.Reading(1.0, quiet = true), EndgameSpeed.reading(chosen = 1.0, held = false))
        assertFalse(EndgameSpeed.reading(chosen = 1.5, held = false).quiet)
        assertEquals(EndgameSpeed.Reading(2.0, quiet = false), EndgameSpeed.reading(chosen = 1.0, held = true))
        assertEquals(EndgameSpeed.Reading(1.0, quiet = false), EndgameSpeed.reading(chosen = 0.5, held = true), "a hold is full ink at 1x too")
        assertEquals(4.0, EndgameSpeed.reading(chosen = 2.0, held = true).speed)
    }

    @Test
    fun labels_theVisibleAndTheSpokenForms() {
        val en = Locale.US
        assertEquals(
            listOf("0.5×", "0.75×", "1×", "1.5×", "2×", "3×", "4×"),
            listOf(0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0).map { EndgameSpeed.label(it, en) },
        )
        assertEquals("0,75×", EndgameSpeed.label(0.75, Locale.FRANCE))
        assertEquals("0.75×", EndgameSpeed.widest(en))
        for (s in EndgameSpeed.STEPS + listOf(3.0, 4.0)) {
            assertTrue(EndgameSpeed.label(s, en).length <= EndgameSpeed.widest(en).length)
        }
        // A screen reader says the label, then the value: "Playback speed, 1.5×".
        assertEquals("Playback speed", EndgameSpeed.spoken(chosen = 1.5, held = false, locale = en).label)
        assertEquals("1.5×", EndgameSpeed.spoken(chosen = 1.5, held = false, locale = en).value)
        assertEquals("1×", EndgameSpeed.spoken(chosen = 1.0, held = false, locale = en).value)
        assertEquals("Playing at 2×", EndgameSpeed.spoken(chosen = 1.0, held = true, locale = en).value)
    }

    /** A screen reader's adjust: one step up or down, stopping at either end, never round. */
    @Test
    fun adjust_stepsOneAndStopsAtTheEnds() {
        assertEquals(1.5, EndgameSpeed.adjusted(1.0, by = 1))
        assertEquals(2.0, EndgameSpeed.adjusted(2.0, by = 1))
        assertEquals(0.75, EndgameSpeed.adjusted(1.0, by = -1))
        assertEquals(0.5, EndgameSpeed.adjusted(0.5, by = -1))
        assertEquals(1.0, EndgameSpeed.adjusted(1.0, by = 0))
    }

    @Test
    fun memory_theChoiceIsRememberedOnTheDevice_oneXUntilChanged() {
        val memory = object : EndgameSpeedMemory {
            var value: Double? = null
            override fun read(): Double? = value
            override fun write(speed: Double) { value = speed }
        }
        assertEquals(1.0, EndgameSpeed.stored(memory))
        EndgameSpeed.store(1.5, memory)
        assertEquals(1.5, EndgameSpeed.stored(memory))
        EndgameSpeed.store(0.5, memory)
        assertEquals(0.5, EndgameSpeed.stored(memory))
        // Anything that is not a step reads as 1x: a hold is never remembered.
        memory.value = 4.0
        assertEquals(1.0, EndgameSpeed.stored(memory))
        EndgameSpeed.store(3.0, memory)
        assertEquals(1.0, EndgameSpeed.stored(memory))
        assertEquals(1.0, EndgameSpeed.stored(EndgameSpeedMemory.NONE))
    }
}
