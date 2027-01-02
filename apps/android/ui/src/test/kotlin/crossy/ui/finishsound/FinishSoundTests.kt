package crossy.ui.finishsound

import crossy.finishsound.FinishGrid
import crossy.stage.StageEvent
import crossy.stage.StageShow
import crossy.stage.StageSound
import crossy.ui.reactionNow
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** When a room's finish is heard (design/post-game/ENDGAME.md section 5.11): once, for a finish seen live with the app
 *  in front of somebody, and never with a TV in the room. The Kotlin of iOS FinishSoundTests. */
class FinishSoundTests {
    private val player = ToldPlayer()
    private val told get() = player.told
    private val grid get() = player.grid
    private val plays get() = player.plays
    private val sound = FinishSound(player)
    private val puzzle = FinishGrid(5, 5, setOf(0, 24))
    private val noon = Instant.parse("2026-12-31T12:00:00Z")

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

    // A show.

    /** Its first sound is a second in, and it comes home after four. */
    private val show = StageShow(props = emptyList(), events = listOf(StageEvent(at = 1.0, sound = StageSound.BELL)), home = 3.1, still = 1.0)
    private val whole = show.lengthMs / 1000.0 + 0.01

    private fun show(seconds: Double, again: Boolean = false, finishedAt: Long = 60, screens: Int = 0) {
        sound.showComes(show, screens)
        sound.showBegins(show, startedAt = 100.0, again, noon.plusSeconds(finishedAt), screens)
        sound.showEnds(100.0 + seconds)
    }

    @Test
    fun `a show that is heard takes the finish's place, and its chord rings on`() {
        solving()
        show(whole)
        finish()
        assertEquals(listOf("ready", "make", "show", "rings", "rest"), told)
    }

    @Test
    fun `a show that is skipped is gone in a breath, and still the finish has no piece`() {
        solving()
        show(2.0)
        finish()
        assertEquals(listOf("ready", "make", "show", "hushed", "rest"), told)
    }

    @Test
    fun `a show skipped before its first sound leaves the finish its piece`() {
        solving()
        show(0.5)
        finish()
        assertEquals(listOf("hushed", "play"), told.takeLast(2))
    }

    @Test
    fun `a show that could not be heard leaves the finish its piece`() {
        player.sounds = false
        solving()
        show(whole)
        finish()
        assertEquals(listOf("hushed", "play"), told.takeLast(2))
    }

    @Test
    fun `a show is silent with the switch off`() {
        solving(on = false)
        show(2.0)
        assertEquals(emptyList<String>(), told)
    }

    @Test
    fun `a show is silent with a TV in the room, again too`() {
        solving()
        show(2.0, screens = 1)
        show(2.0, again = true, screens = 1)
        assertEquals(listOf("ready"), told)
    }

    @Test
    fun `a show is silent for whoever came back after the finish`() {
        solving()
        sound.goes()
        sound.comes(noon.plusSeconds(90))
        show(2.0)
        assertEquals(0, told.count { it == "show" })
    }

    /** As on the website. */
    @Test
    fun `a show asked for again is heard again, and everything is let go after it`() {
        sound.stands(isOn = true, isSolving = false)
        sound.comes(noon)
        show(whole, again = true)
        show(2.0, again = true)
        assertEquals(listOf("make", "show", "rings", "rest", "make", "show", "hushed", "rest"), told)
    }

    @Test
    fun `leaving ends a show`() {
        solving()
        sound.showBegins(show, startedAt = reactionNow(), again = false, finishedAt = null, screens = 0)
        sound.goes()
        assertEquals(listOf("ready", "show", "hushed", "stop"), told)
    }
}
