package crossy.ui

import androidx.compose.ui.unit.dp
import crossy.protocol.Clue
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.store.endgame.LogRow
import crossy.store.endgame.renderPicks
import crossy.store.endgame.stepRow
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CompletedRoomTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun `endgame layout reserves a fixed bottom bar without moving the board`() {
        // The board stands where Home Row's solve screen put it (SolveLayout.boardFrame), so a live
        // finish hands the board over without a jump; the bay ends above the fixed bottom bar.
        val frame = EndgameFrame.of(390.dp, 650.dp, 15, 15, SlotTextSize.LARGE)
        val solve = SolveLayout.make(390f, 650f, SolveSafeArea(0f, 0f), SlotTextSize.LARGE).boardFrame(15, 15)
        assertEquals(solve.left, frame.boardX.value, 0.01f)
        assertEquals(solve.top, frame.boardY.value, 0.01f)
        assertEquals(solve.width, frame.boardW.value, 0.01f)
        assertEquals(solve.height, frame.boardH.value, 0.01f)
        assertEquals(frame.boardY.value + frame.boardH.value + 8f, frame.bayY.value, 0.01f)
        assertEquals(594.dp, frame.bayY + frame.bayH)
    }

    @Test
    fun `endgame board follows the solve board at a larger text size`() {
        val frame = EndgameFrame.of(412.dp, 760.dp, 15, 15, SlotTextSize.ACCESSIBILITY_1)
        val solve = SolveLayout.make(412f, 760f, SolveSafeArea(0f, 0f), SlotTextSize.ACCESSIBILITY_1).boardFrame(15, 15)
        assertEquals(solve.top, frame.boardY.value, 0.01f)
        assertEquals(solve.width, frame.boardW.value, 0.01f)
    }

    @Test
    fun `endgame board shows the whole grid where the solve board would pan`() {
        // A grid too big for the legibility floor fills the solve band and pans; the endgame fits it
        // whole inside the same band, on its floor.
        val layout = SolveLayout.make(360f, 600f, SolveSafeArea(0f, 0f), SlotTextSize.LARGE)
        val frame = EndgameFrame.of(360.dp, 600.dp, 41, 41, SlotTextSize.LARGE)
        assertEquals(frame.boardW.value, frame.boardH.value, 0.01f)
        assertEquals(layout.boardFrame(41, 41, minimumCell = 0f).bottom, frame.boardY.value + frame.boardH.value, 0.01f)
    }

    @Test
    fun `endgame section 3 stepped list omits routine rows and announces the selected moment`() {
        val pick = renderPicks(
            listOf(WirePick("vote", "vote", 75.0, 73.0, listOf(4), listOf(WireSentence("vote.failed", emptyMap())))),
            { null },
            EndgameSentenceCatalog,
        ).single()
        val rows = listOf(LogRow.Word(5.0, 0, emptyList()), LogRow.Pick(75.0, pick), LogRow.End(96.0))

        // At the finished board, previous lands on the last pick and next skips the word row.
        val previous = rows[stepRow(rows, from = 2, direction = -1)] as LogRow.Pick
        assertEquals(1, stepRow(rows, from = 2, direction = 1))
        assertEquals("1:15, ${pick.text}", momentLabel(previous.t, previous.pick))
        assertEquals(pick.text, spokenMoment(previous.t, previous.pick))
        val next = rows[stepRow(rows, from = 1, direction = 1)] as LogRow.End
        assertEquals("1:36, Finished board", momentLabel(next.t, null))
        assertEquals("Finished board", spokenMoment(next.t, null))
    }

    @Test
    fun `endgame section 5 completed clues keep full strength and indicate the open word`() {
        val clues = listOf(Clue(1, "First", listOf(0, 1)), Clue(2, "Second", listOf(2, 3)))
        val rows = ClueBrowser.completedRows(clues, isAcross = true, openNumber = 2)

        assertEquals(listOf(false, false), rows.map { it.isDimmed })
        assertEquals(listOf(false, true), rows.map { it.isCurrent })
        assertEquals("2 Across, Second", clueRowSpeech(rows.last()))
    }
}
