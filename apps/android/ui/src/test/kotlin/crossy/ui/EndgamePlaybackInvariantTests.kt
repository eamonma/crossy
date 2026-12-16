package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FinishedRow
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import crossy.store.endgame.ClockNumbers
import crossy.store.endgame.GridWord
import crossy.store.endgame.LogRow
import crossy.store.endgame.PlayLog
import crossy.store.endgame.logRows
import crossy.store.endgame.renderPicks
import crossy.store.endgame.wordKey
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class EndgamePlaybackInvariantTests {
    private val across = ClueRef(1, Direction.ACROSS)
    private val down = ClueRef(1, Direction.DOWN)
    private val response = KeystrokesResponse(
        durationSeconds = 30.0,
        events = listOf(
            EndgameKeystroke(0, "ada", "X", 0.0, correct = false, first = false),
            EndgameKeystroke(0, "ada", "A", 1.0, correct = true, first = true),
            EndgameKeystroke(1, "ada", "B", 3.0, correct = true, first = true),
            EndgameKeystroke(2, "ada", "C", 30.0, correct = true, first = true),
        ),
        rows = listOf(FinishedRow(2, listOf(across)), FinishedRow(3, listOf(down))),
    )
    private val opening = WirePick(
        "opening", "opening", 0.0, 0.0, listOf(0),
        listOf(
            WireSentence("opening.square", mapOf("user" to WireValue.User("ada"), "clue" to WireValue.Clue(down))),
            WireSentence("opening.word", mapOf("clue" to WireValue.Clue(across), "time" to WireValue.Time(3.0))),
        ),
    )
    private val followUp = WirePick(
        "check", "vote", 1.0, 1.0, listOf(1),
        listOf(WireSentence("vote.failed", emptyMap())),
    )

    @BeforeEach
    fun installCopy() = EnglishCopy.install()

    private fun controller(): PlayController {
        val log = PlayLog(response)
        val words = listOf(GridWord(across, listOf(0, 1)), GridWord(down, listOf(0, 2)))
        val picks = renderPicks(listOf(opening, followUp), { "Ada" }, EndgameSentenceCatalog)
        val rows = logRows(log, response.rows, picks, words.associateBy { wordKey(it.clue) })
        return PlayController(log, rows, StageState(log), ClockNumbers.ANDROID, 44.0).also { controller ->
            rows.indices.forEach { controller.place(it, (it * 48.0) + 24.0) }
        }
    }

    @Test
    fun `ENDGAME-SURFACE 2_4 tapping a moment opens the first clue it names and closing resumes play`() {
        val controller = controller()
        controller.toggle()
        assertTrue(controller.playing)
        controller.tapMoment(0)
        assertEquals(down, controller.detail?.clue)
        assertFalse(controller.playing)
        controller.closeDetail()
        assertTrue(controller.playing)
    }

    @Test
    fun `ENDGAME-SURFACE 2_4 a moment with no word and the finish stay in the log`() {
        val controller = controller()
        for (target in listOf(1, controller.endRow)) {
            controller.tapMoment(target)
            controller.tick(System.nanoTime() + 1_000_000_000)
            assertNull(controller.detail)
            assertEquals(target, controller.frame.ink)
        }
    }

    @Test
    fun `ENDGAME-SURFACE 5_1 every grid clue can open even when its finished row is missing`() {
        val controller = controller()
        val word = GridWord(ClueRef(2, Direction.DOWN), listOf(0, 2))
        controller.openClue(word)
        assertEquals(word.clue, controller.detail?.clue)
        assertEquals(word.cells, controller.detail?.cells)
    }

    @Test
    fun `ENDGAME-SURFACE 3 the named TalkBack action speaks the clue and opens its detail`() {
        val controller = controller()
        val word = requireNotNull(controller.momentWord(0))
        val action = momentWordAction(word, controller::openDetail)
        assertEquals("Open 1 Down", action.label)
        assertTrue(action.action())
        assertEquals(down, controller.detail?.clue)
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 a board tap opens the word under the line through the square`() {
        val controller = controller()
        // Rows: the opening (0), the vote (1), 1 Across (2), 1 Down (3), the end (4).
        controller.land(3)
        controller.openAt(0)
        assertEquals(down, controller.detail?.clue)
        controller.closeDetail()
        controller.land(2)
        controller.openAt(0)
        assertEquals(across, controller.detail?.clue)
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 a board tap under a moment opens the first word its sentences name there`() {
        val controller = controller()
        // The opening names 1 Down first, then 1 Across; its lit square is 0.
        controller.land(0)
        controller.openAt(0)
        assertEquals(down, controller.detail?.clue)
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 the same square again crosses and the tapped square goes when the word closes`() {
        val controller = controller()
        controller.land(controller.endRow)
        controller.openAt(0)
        assertEquals(across, controller.detail?.clue)
        controller.openAt(0)
        assertEquals(down, controller.detail?.clue)
        controller.openAt(0)
        assertEquals(across, controller.detail?.clue)
        controller.closeDetail()
        controller.openAt(0)
        assertEquals(across, controller.detail?.clue)
    }

    @Test
    fun `ENDGAME-SURFACE 3 the board's label reads the moment and the squares in place`() {
        val controller = controller()
        controller.playable = 3
        controller.land(2)
        // 1 Across finishes with B at 0:03: A and B stand, C is still to come.
        assertEquals("The board at 0:03, with 2 of 3 squares in place.", controller.boardLabel)
    }

    @Test
    fun `ENDGAME-SURFACE 3 a word in a word row is a button named for its clue and nobody`() {
        val controller = controller()
        val row = controller.rows[3] as LogRow.Word
        assertEquals("1 Down. Open word detail", wordButtonLabel(row.words.single()))
    }

    @Test
    fun `ENDGAME-SURFACE 2_1 a legacy opening stays one row at its first keystroke`() {
        val controller = controller()
        assertEquals(listOf(opening, followUp), controller.rows.filterIsInstance<LogRow.Pick>().map { it.pick.pick })
        controller.land(0)
        assertEquals(1, controller.log.indexAt(controller.stage.pos))
        assertEquals(setOf(0), controller.stage.lit)
        assertEquals("X", controller.log.standing(0, 1)?.value)
    }

    @Test
    fun `ENDGAME-SURFACE 2_5 two captions stay in distinct halves and both sets of squares light`() {
        val controller = controller()
        controller.player.play(0.0)
        val next = controller.player.timeline.captions[1]
        controller.tick(((next.at + 0.25) * 1e9).toLong())
        val first = controller.frame.partner
        val second = controller.frame.caption
        assertNotNull(first)
        assertNotNull(second)
        assertEquals(setOf(0, 1), setOf(first!!.slot, second!!.slot))
        assertEquals(setOf(0, 1), controller.stage.lit)
    }

    @Test
    fun `ENDGAME-SURFACE 6 the line bisects the visible page measured from the board`() {
        assertEquals(132.0, PlayFeel.logLine(height = 320.0, above = 56.0, captionFloor = 100.0, rowTail = 48.0))
    }

    @Test
    fun `ENDGAME-SURFACE 6 the line leaves room for captions and can rise for a tall row`() {
        assertEquals(100.0, PlayFeel.logLine(height = 220.0, above = 56.0, captionFloor = 100.0, rowTail = 48.0))
        assertEquals(116.0, PlayFeel.logLine(height = 320.0, above = 56.0, captionFloor = 100.0, rowTail = 204.0))
    }

    @Test
    fun `ENDGAME-SURFACE 6 the caption room never pushes the row on the line under the bar`() {
        // The room's captions ask for 200 of a 220 page; the row on the line still shows whole.
        assertEquals(172.0, PlayFeel.logLine(height = 220.0, above = 56.0, captionFloor = 200.0, rowTail = 48.0))
    }

    @Test
    fun `ENDGAME-SURFACE 2_5 each half of the caption room holds two lines or the room's tallest caption`() {
        // Top 6, clear 30, gap 10; a line 19 tall.
        assertEquals(6.0 + 30 + 10 + 2 * 38 + 2, PlayFeel.captionFloor(top = 6.0, clear = 30.0, gap = 10.0, line = 19.0, tallest = 19.0))
        assertEquals(6.0 + 30 + 10 + 2 * 57 + 2, PlayFeel.captionFloor(top = 6.0, clear = 30.0, gap = 10.0, line = 19.0, tallest = 57.0))
    }
}
