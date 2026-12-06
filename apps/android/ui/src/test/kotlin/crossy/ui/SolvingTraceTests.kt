// The Solving page's route trace (design/settings/UX.md, "Solving"): truth by construction. The
// trace types into the word CROSS with R and S prefilled, starting on the O, and draws whatever the
// real prefs-aware typing advance (BoardNavigation.typingAdvance, the one every room drives) returns.
// These cases pin the drawn steps for all four preference combinations, so a change to the navigation
// rule moves the diagram with it and a hand-authored diagram can never drift from it. Ported case for
// case from apps/ios SolvingTraceTests.swift.

package crossy.ui

import crossy.store.BoardNavigation
import crossy.store.BoardNavigation.EndOfWord
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class SolvingTraceTests {
    private fun trace(skip: Boolean, end: EndOfWord): SolvingTrace =
        SolvingTrace(BoardNavigation.NavigationPrefs(skipFilledInWord = skip, endOfWord = end))

    private fun step(typed: Int, landing: SolvingTrace.Landing, endOfWord: Boolean) =
        SolvingTrace.Step(typed = typed, landing = landing, isEndOfWord = endOfWord)

    private fun sq(i: Int) = SolvingTrace.Landing.Square(i)
    private val next = SolvingTrace.Landing.NextClue

    @Test
    fun skipOn_firstBlank_hopsTheFilledS_thenReturnsToTheBlankC_settingsUX() {
        assertEquals(
            listOf(step(2, sq(4), false), step(4, sq(0), true)),
            trace(skip = true, end = EndOfWord.FIRST_BLANK).steps,
        )
    }

    @Test
    fun skipOff_firstBlank_stepsOntoTheFilledS_thenReturnsToTheBlankC_settingsUX() {
        assertEquals(
            listOf(step(2, sq(3), false), step(3, sq(4), false), step(4, sq(0), true)),
            trace(skip = false, end = EndOfWord.FIRST_BLANK).steps,
        )
    }

    @Test
    fun skipOn_nextClue_hopsTheFilledS_thenLeavesForTheNextClue_settingsUX() {
        assertEquals(
            listOf(step(2, sq(4), false), step(4, next, true)),
            trace(skip = true, end = EndOfWord.NEXT_CLUE).steps,
        )
    }

    @Test
    fun skipOff_nextClue_stepsOntoTheFilledS_thenLeavesForTheNextClue_settingsUX() {
        assertEquals(
            listOf(step(2, sq(3), false), step(3, sq(4), false), step(4, next, true)),
            trace(skip = false, end = EndOfWord.NEXT_CLUE).steps,
        )
    }

    @Test
    fun theStageIsCROSS_withRAndSPrefilled_typingFromTheO_settingsUX() {
        assertEquals(listOf("C", "R", "O", "S", "S"), SolvingTrace.word)
        assertEquals(setOf(1, 3), SolvingTrace.prefilled)
        assertEquals(2, SolvingTrace.START)
    }

    @Test
    fun framesReplayTheKeystrokes_restingOnTheFinishedDiagram_settingsUX() {
        val t = trace(skip = true, end = EndOfWord.FIRST_BLANK)
        // Before any keystroke: only the prefilled squares, cursor on the O.
        assertEquals(SolvingTrace.Frame(setOf(1, 3), sq(2)), t.frame(after = 0))
        // After the O lands the cursor hops the S.
        assertEquals(SolvingTrace.Frame(setOf(1, 2, 3), sq(4)), t.frame(after = 1))
        // The finished diagram: every typed square filled, the C still blank and waiting.
        assertEquals(SolvingTrace.Frame(setOf(1, 2, 3, 4), sq(0)), t.finished)
        assertEquals(t.finished, t.frame(after = 99))

        val nextClue = trace(skip = false, end = EndOfWord.NEXT_CLUE)
        assertEquals(SolvingTrace.Frame(setOf(1, 2, 3, 4), next), nextClue.finished)
    }

    @Test
    fun theDefaultPrefsDrawTheDefaultRoute_settingsUX() {
        // An unset device (NavigationPrefs.DEFAULT) sees the skip-on, first-blank trace.
        assertEquals(
            trace(skip = true, end = EndOfWord.FIRST_BLANK).steps,
            SolvingTrace(BoardNavigation.NavigationPrefs.DEFAULT).steps,
        )
    }

    @Test
    fun theBackspacePrefDoesNotMoveTheTrace_soItsSwitchReplaysNothing_settingsUX() {
        // The trace only types, so the Backspace into previous word switch has nothing to draw: every
        // combination of the two typing prefs draws the same steps with Backspace on or off. This is
        // why the page keys the trace on the typing prefs alone and the switch never replays it.
        for (skip in listOf(true, false)) {
            for (end in EndOfWord.entries) {
                val prefs = BoardNavigation.NavigationPrefs(skipFilledInWord = skip, endOfWord = end)
                assertEquals(
                    SolvingTrace(prefs.copy(backspaceIntoPreviousWord = false)).steps,
                    SolvingTrace(prefs.copy(backspaceIntoPreviousWord = true)).steps,
                )
            }
        }
    }
}
