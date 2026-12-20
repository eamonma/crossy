// The Solving page's clue hop (design/settings/UX.md, "Solving", Between clues): truth by
// construction, like the CROSS trace. The steps come from the real BoardNavigation.tabTarget and
// backspaceTarget over a 4 by 3 grid with HOPS full on the middle row, never from an authored path.
// These cases pin all four combinations of the two Between clues switches, case for case with
// apps/web/src/ui/settings/clueHop.test.ts.

package crossy.ui

import crossy.store.BoardNavigation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ClueHopTraceTests {
    private fun hop(skipFinished: Boolean, backspace: Boolean) = ClueHopTrace(
        BoardNavigation.NavigationPrefs.DEFAULT.copy(
            skipFinishedClues = skipFinished,
            backspaceIntoPreviousWord = backspace,
        ),
    )

    private fun tab(from: Int, to: Int) = ClueHopTrace.Step(from, to, ClueHopTrace.Kind.TAB, clears = null)
    private fun back(from: Int, to: Int, clears: Int?) = ClueHopTrace.Step(from, to, ClueHopTrace.Kind.BACKSPACE, clears)

    @Test
    fun theGrid_isFourByThree_withHopsFullInTheMiddle_andTheCursorOnTheFirstSquare_settingsUX() {
        assertEquals(4, ClueHopTrace.COLS)
        assertEquals(3, ClueHopTrace.ROWS)
        assertEquals(listOf("H", "O", "P", "S"), ClueHopTrace.word)
        assertEquals(listOf(4, 5, 6, 7), ClueHopTrace.full)
        assertEquals(0, ClueHopTrace.START)
    }

    @Test
    fun skipOn_backspaceOn_passesOverHops_thenBackspaceClearsTheS_skipFinishedClues() {
        assertEquals(listOf(tab(0, 8), back(8, 7, clears = 7)), hop(skipFinished = true, backspace = true).steps)
    }

    @Test
    fun skipOff_backspaceOn_stopsOnHops_thenMovesOn_skipFinishedClues() {
        assertEquals(
            listOf(tab(0, 4), tab(4, 8), back(8, 7, clears = 7)),
            hop(skipFinished = false, backspace = true).steps,
        )
    }

    @Test
    fun skipOn_backspaceOff_backspaceStaysPut_skipFinishedClues() {
        assertEquals(listOf(tab(0, 8), back(8, 8, clears = null)), hop(skipFinished = true, backspace = false).steps)
    }

    @Test
    fun skipOff_backspaceOff_skipFinishedClues() {
        assertEquals(
            listOf(tab(0, 4), tab(4, 8), back(8, 8, clears = null)),
            hop(skipFinished = false, backspace = false).steps,
        )
    }

    @Test
    fun theWithinWordPrefs_neverMoveIt_settingsUX() {
        val base = hop(skipFinished = false, backspace = true).steps
        val other = ClueHopTrace(
            BoardNavigation.NavigationPrefs(
                skipFilledInWord = false,
                endOfWord = BoardNavigation.EndOfWord.NEXT_CLUE,
                backspaceIntoPreviousWord = true,
                space = BoardNavigation.Space.SWITCH_DIRECTION,
                skipFinishedClues = false,
            ),
        ).steps
        assertEquals(base, other)
    }

    @Test
    fun frames_restOnTheFinishedDiagram_andStartOnTheFirstSquare_settingsUX() {
        val trace = hop(skipFinished = false, backspace = true)
        assertEquals(ClueHopTrace.Frame(moves = 3, cursor = 7, cleared = setOf(7)), trace.finished)
        assertEquals(ClueHopTrace.Frame(moves = 0, cursor = 0, cleared = emptySet()), trace.frame(after = 0))
        assertEquals(ClueHopTrace.Frame(moves = 1, cursor = 4, cleared = emptySet()), trace.frame(after = 1))
    }
}
