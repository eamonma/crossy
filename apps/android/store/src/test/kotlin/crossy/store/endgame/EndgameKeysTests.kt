// A hardware keyboard on the play (ENDGAME-SURFACE.md section 2.4): Space plays and pauses, Right
// and Left step between picks and land at once, Down and Up (or J and K) move one row, Enter opens
// the word under the line or the first clue a pick there names, Escape closes the word. Twin of the
// shortcuts in apps/ios Sources/CrossyUI/EndgamePaper.swift.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.WirePick
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class EndgameKeysTests {
    @Test
    fun onTheLog_eachKeyHasItsCommand() {
        assertEquals(KeyCommand.Toggle, keyCommand(EndgameKey.SPACE, wordOpen = false))
        assertEquals(KeyCommand.Step(1), keyCommand(EndgameKey.RIGHT, wordOpen = false))
        assertEquals(KeyCommand.Step(-1), keyCommand(EndgameKey.LEFT, wordOpen = false))
        assertEquals(KeyCommand.Move(1), keyCommand(EndgameKey.DOWN, wordOpen = false))
        assertEquals(KeyCommand.Move(-1), keyCommand(EndgameKey.UP, wordOpen = false))
        assertEquals(KeyCommand.Move(1), keyCommand(EndgameKey.J, wordOpen = false))
        assertEquals(KeyCommand.Move(-1), keyCommand(EndgameKey.K, wordOpen = false))
        assertEquals(KeyCommand.OpenUnderLine, keyCommand(EndgameKey.ENTER, wordOpen = false))
        assertNull(keyCommand(EndgameKey.ESCAPE, wordOpen = false))
    }

    @Test
    fun withAWordOpen_onlyEscapeActs_closingIt() {
        assertEquals(KeyCommand.Close, keyCommand(EndgameKey.ESCAPE, wordOpen = true))
        for (key in listOf(EndgameKey.SPACE, EndgameKey.RIGHT, EndgameKey.LEFT, EndgameKey.DOWN, EndgameKey.UP, EndgameKey.J, EndgameKey.K, EndgameKey.ENTER)) {
            assertNull(keyCommand(key, wordOpen = true), key.name)
        }
    }

    @Test
    fun enterOpensTheWordUnderTheLine_orTheFirstClueAPickThereNames() {
        val a = ClueRef(1, Direction.ACROSS)
        val d = ClueRef(2, Direction.DOWN)
        val wordA = RowWord(a, listOf(0, 1), emptyList())
        val wordD = RowWord(d, listOf(1, 4), emptyList())
        val pick = RenderedPick(WirePick("run", "run", 5.0, 3.0, listOf(4), emptyList()), emptyList(), "", listOf(d, a))
        val rows = listOf(LogRow.Word(1.0, 0, listOf(wordA, wordD)), LogRow.Pick(5.0, pick), LogRow.End(9.0))
        val openable = listOf(wordA, wordD)
        assertEquals(wordA, wordUnderLine(rows, 0, openable))
        assertEquals(wordD, wordUnderLine(rows, 1, openable))
        assertNull(wordUnderLine(rows, 2, openable))
        val silent = pick.copy(clues = emptyList())
        assertNull(wordUnderLine(listOf(LogRow.Pick(5.0, silent)), 0, openable))
    }
}
