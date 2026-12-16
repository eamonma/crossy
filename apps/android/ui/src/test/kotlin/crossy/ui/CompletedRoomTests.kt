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
        val frame = EndgameFrame.of(390.dp, 650.dp, 15, 15)
        assertEquals(370.dp, frame.boardW)
        assertEquals(29.dp, frame.boardY)
        assertEquals(594.dp, frame.bayY + frame.bayH)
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
