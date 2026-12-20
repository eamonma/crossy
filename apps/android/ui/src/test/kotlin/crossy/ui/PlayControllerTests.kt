// The play's controller over the stage (ENDGAME-SURFACE.md sections 2.4 and 5): a word opened by a
// board tap during play takes the board, so the play's frames, a pause's glide running out among
// them, never write the stage under the word; closing the word gives the board back to the play.
// A synthetic room only.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FinishedRow
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePick
import crossy.store.endgame.ClockNumbers
import crossy.store.endgame.GridWord
import crossy.store.endgame.PlayLog
import crossy.store.endgame.PlayState
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.Touch
import crossy.store.endgame.logRows
import crossy.store.endgame.wordKey
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class PlayControllerTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun controller(): PlayController {
        val events = (0 until 60).map { EndgameKeystroke(it, if (it % 2 == 0) "a" else "b", "A", 2.0 + 3 * it, correct = true, first = true) }
        val words = HashMap<String, GridWord>()
        val finished = (4 until 60 step 5).map { w ->
            val clue = ClueRef(w / 5 + 1, Direction.ACROSS)
            words[wordKey(clue)] = GridWord(clue, ((w - 4)..w).toList())
            FinishedRow(w, listOf(clue))
        }
        val log = PlayLog(KeystrokesResponse(events.last().atSeconds, events, finished))
        val picks = listOf(
            RenderedPick(WirePick("opening", "first-letter", 2.0, 0.0, listOf(0), emptyList()), emptyList(), "Ana put the first letter in.", emptyList()),
            RenderedPick(WirePick("finish", "last-square", events.last().atSeconds, 0.0, listOf(59), emptyList()), emptyList(), "Bo finished it.", emptyList()),
        )
        val rows = logRows(log, finished, picks, words)
        return PlayController(log, rows, StageState(log), ClockNumbers.ANDROID, 44.0).also { c ->
            rows.indices.forEach { c.place(it, 22.0 + 44.0 * it) }
        }
    }

    /** The speed control reads the controller's state (ENDGAME-SURFACE.md section 2.6): a choice at
     *  rest, where the frame does not change, still reads at once, and a hold reads the doubled
     *  speed while it lasts. A rebuilt controller keeps both. */
    @Test
    fun theSpeedControlReadsTheChoiceAndTheHold_atRestToo() {
        val c = controller()
        assertEquals(1.0, c.chosenSpeed)
        c.choose(1.5)
        assertEquals(1.5, c.chosenSpeed)
        assertEquals(1.5, c.player.rate)
        c.play()
        c.boost(true)
        assertTrue(c.held)
        assertEquals(3.0, c.player.rate)
        c.boost(false)
        assertFalse(c.held)
        val next = controller()
        next.takeOver(c)
        assertEquals(1.5, next.chosenSpeed)
    }

    @Test
    fun aWordOpenedDuringPlayOwnsTheBoard_untilItCloses() {
        val c = controller()
        c.play()
        val t0 = System.nanoTime()
        for (k in 1..30) c.tick(t0 + k * 16_000_000L)
        assertTrue(c.playing)
        c.openDetail(c.openable[3])
        assertFalse(c.playing)
        // The word's view draws the board now: what it sets stays through the frames that follow,
        // the pause's glide running out among them.
        c.stage.light(listOf(999), heavy = true)
        val pos = c.stage.pos
        for (k in 31..200) c.tick(t0 + k * 16_000_000L)
        assertEquals(setOf(999), c.stage.lit)
        assertEquals(pos, c.stage.pos)
        // Closing it gives the board back, and play goes on.
        c.closeDetail()
        assertTrue(c.playing)
        assertFalse(999 in c.stage.lit)
    }

    /** A word up on the TV (WORD-ON-TV.md): the fold's play key closes the word and presses play as
     *  a person would, so the room hears a playing press, even where closing the word resumed this
     *  phone's own play (PROTOCOL.md 9a). */
    @Test
    fun theFoldsPlayKeyClosesTheWordAndPressesPlay_PROTOCOL9a() {
        val c = controller()
        val touches = ArrayList<Touch>()
        c.handle.subscribe { if (it is Touch) touches += it }
        c.play()
        val t0 = System.nanoTime()
        for (k in 1..30) c.tick(t0 + k * 16_000_000L)
        c.openDetail(c.openable[3])
        assertFalse(c.playing)
        c.playOnFromFold()
        assertEquals(null, c.detail)
        assertTrue(c.player.isPlaying)
        assertEquals(PlayState.PLAYING, (touches.last() as Touch.Press).state)
    }
}
