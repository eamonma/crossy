package crossy.ui.finishsound

import crossy.finishsound.FinishGrid
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** When a room's finish is heard (design/post-game/ENDGAME.md section 5.11): once, for a finish seen live with the app
 *  in front of somebody, and never with a TV in the room. The Kotlin of iOS FinishSoundTests. */
class FinishSoundTests {
    private val told = mutableListOf<String>()
    private var grid: FinishGrid? = null
    private val sound = FinishSound(object : FinishPlaying {
        override fun ready() {
            told += "ready"
        }
        override fun play(puzzle: FinishGrid, loud: Float, withinMs: Long) {
            grid = puzzle
            told += "play"
        }
        override fun stop() {
            told += "stop"
        }
    })
    private val puzzle = FinishGrid(5, 5, setOf(0, 24))
    private val noon = Instant.parse("2026-12-31T12:00:00Z")
    private val plays get() = told.count { it == "play" }

    private fun solving(on: Boolean = true) {
        sound.stands(isOn = on, isSolving = true)
        sound.comes(noon)
    }
    private fun finish(heardLive: Boolean = true, at: Long = 60, screens: Int = 0) = sound.begin(puzzle, heardLive, noon.plusSeconds(at), screens)

    @Test
    fun `a finish seen live is heard once`() {
        solving()
        finish()
        finish()
        assertEquals(listOf("ready", "play"), told)
        assertEquals(puzzle, grid)
    }

    @Test
    fun `a finish that a reconnect found is silent`() {
        solving()
        finish(heardLive = false)
        finish()
        assertEquals(0, plays)
    }

    @Test
    fun `with the switch off nothing is loaded or played`() {
        solving(on = false)
        finish()
        assertEquals(listOf("stop"), told)
    }

    @Test
    fun `a room opened finished loads nothing`() {
        sound.stands(isOn = true, isSolving = false)
        sound.comes(noon)
        assertEquals(emptyList<String>(), told)
    }

    @Test
    fun `with a TV in the room the phone is silent`() {
        solving()
        finish(screens = 1)
        assertEquals(0, plays)
    }

    @Test
    fun `a finish while the app is away is silent, and stays so`() {
        solving()
        sound.goes()
        finish()
        sound.comes(noon.plusSeconds(90))
        finish()
        assertEquals(0, plays)
    }

    /** The room draws on the way back what the phone heard while the app was away. */
    @Test
    fun `a finish from before the app came back is silent`() {
        solving()
        sound.goes()
        sound.comes(noon.plusSeconds(90))
        finish(at = 60)
        assertEquals(0, plays)
    }

    @Test
    fun `a finish after the app came back is heard`() {
        solving()
        sound.goes()
        sound.comes(noon.plusSeconds(30))
        finish(at = 60)
        assertEquals(listOf("ready", "stop", "ready", "play"), told)
    }

    /** A phone whose clock is ahead has the finish before it came in. It was never away, so it was seen. */
    @Test
    fun `a phone that was never away goes by what it saw`() {
        solving()
        finish(at = -300)
        assertEquals(1, plays)
    }

    @Test
    fun `an ending with its own sound goes first`() {
        solving()
        sound.endingSounds()
        finish()
        assertEquals(0, plays)
    }

    @Test
    fun `leaving, or turning the switch off, ends the piece`() {
        solving()
        finish()
        sound.goes()
        assertEquals("stop", told.last())
        told.clear()
        sound.stands(isOn = false, isSolving = false)
        assertEquals(listOf("stop"), told)
    }

    /** The same for every puzzle, and however much of it is filled in. */
    @Test
    fun `nothing is said of the puzzle before it is finished, INV-6`() {
        solving()
        assertNull(grid)
        assertEquals(listOf("ready"), told)
    }
}
