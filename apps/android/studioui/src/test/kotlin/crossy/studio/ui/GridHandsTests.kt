package crossy.studio.ui

import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File

/** What a finger on the grid does, by what the maker is at. */
class GridHandsTests {
    @TempDir
    lateinit var folder: File

    private fun onGrid(test: suspend (StudioPuzzle, GridHands) -> Unit) = onHome(folder) {
        val home = start()
        val puzzle = home.openNow(home.create(TestHome.MINI))
        puzzle.go(DeskStep.FILL)
        test(puzzle, GridHands({ puzzle.state.value }, puzzle::press))
    }

    private suspend fun StudioPuzzle.settled() = settle().let { state.value }
    private val DeskPuzzle.black: List<Int> get() = blocks.sorted()

    @Test
    fun aFingerMovesTheGrid_untilItHasHeldASquare() = onGrid { puzzle, hands ->
        hands.tap(7)
        assertEquals(7, puzzle.settled().place?.cursor)
        assertFalse(hands.begin(7))
        assertTrue(hands.hold(7))
        hands.move(13)
        assertEquals(listOf(7, 8, 12, 13), puzzle.settled().place?.area?.sorted())
        hands.end()
        assertEquals(listOf(7, 8, 12, 13), puzzle.settled().place?.area?.sorted())
    }

    /** One change of the puzzle for one stroke, and nothing of it before the finger lifts. */
    @Test
    fun aStrokeDrawsBlackSquares_andTheSameStrokeTakesThemOut() = onGrid { puzzle, hands ->
        puzzle.run("tool.blackSquares")
        puzzle.settled()
        assertTrue(hands.begin(0))
        // A quick finger is not heard of in every square.
        hands.move(4)
        assertEquals(listOf(0, 1, 2, 3, 4), hands.stroke?.squares)
        assertEquals(emptyList<Int>(), puzzle.settled().puzzle?.black)
        hands.end()
        assertNull(hands.stroke)
        assertEquals(listOf(0, 1, 2, 3, 4), puzzle.settled().puzzle?.black)
        puzzle.run("history.undo")
        assertEquals(emptyList<Int>(), puzzle.settled().puzzle?.black)

        puzzle.run("history.redo")
        puzzle.settled()
        hands.begin(1)
        hands.move(3)
        assertEquals(false, hands.stroke?.adding)
        hands.end()
        assertEquals(listOf(0, 4), puzzle.settled().puzzle?.black)
        hands.tap(2)
        assertEquals(listOf(0, 2, 4), puzzle.settled().puzzle?.black)
    }

    /** Both ends of the grid turn as the finger goes, and the puzzle has what was shown. */
    @Test
    fun theMatchingSquaresAreShownDuringTheStroke() = onGrid { puzzle, hands ->
        puzzle.press(DeskPress.symmetry("rotational"))
        puzzle.run("tool.blackSquares")
        puzzle.settled()
        hands.begin(0)
        hands.move(1)
        assertEquals(setOf(0, 1, 23, 24), hands.stroke?.shown)
        hands.end()
        assertEquals(listOf(0, 1, 23, 24), puzzle.settled().puzzle?.black)
        hands.begin(24)
        assertEquals(setOf(0, 24), hands.stroke?.shown)
        hands.end()
        assertEquals(listOf(1, 23), puzzle.settled().puzzle?.black)
    }

    /** A second finger came down: it was a pinch. */
    @Test
    fun aStrokeThatIsGivenUpDrawsNothing() = onGrid { puzzle, hands ->
        puzzle.run("tool.blackSquares")
        puzzle.settled()
        hands.begin(0)
        hands.move(3)
        hands.cancel()
        assertNull(hands.stroke)
        assertEquals(emptyList<Int>(), puzzle.settled().puzzle?.black)
    }

    @Test
    fun aThemeEntryInHandGoesWithTheFinger_andIsPutDownByItsButton() = onGrid { puzzle, hands ->
        puzzle.go(DeskStep.THEME)
        puzzle.press(DeskPress.addTheme("CAT"))
        puzzle.press(DeskPress.lift("CAT"))
        val from = puzzle.settled().hand!!.to
        assertTrue(hands.begin(12))
        // Two rows down and one across from wherever it was taken.
        hands.move(23)
        assertEquals(from.row + 2 to from.col + 1, puzzle.settled().hand?.to?.run { row to col })
        hands.end()
        puzzle.run("hand.place")
        val placed = puzzle.settled()
        assertNull(placed.hand)
        assertEquals("CAT", placed.puzzle?.entries?.first { it.themeEntry }?.letters)
    }

    /** As Shift is: a press for one square, two quick ones for every square pressed, and a press to stop. */
    @Test
    fun theBlackKeyIsPressedAsShiftIs() = onGrid { puzzle, _ ->
        puzzle.blackKey(at = 1_000)
        assertEquals(listOf(0), puzzle.settled().puzzle?.black)
        // The cursor has moved on, as it does after a letter.
        puzzle.blackKey(at = 9_000)
        assertEquals(listOf(0, 1), puzzle.settled().puzzle?.black)

        puzzle.blackKey(at = 20_000)
        puzzle.blackKey(at = 20_200)
        val on = puzzle.until("it is kept on") { it.place?.tool == DeskPlace.Tool.BLACK_SQUARES }
        assertEquals(listOf(0, 1), on.puzzle?.black, "two presses ask for the key, and not for a square")
        puzzle.blackKey(at = 30_000)
        assertEquals(DeskPlace.Tool.SELECT, puzzle.settled().place?.tool)
    }

    /** Back ends what is begun before it leaves the page, one thing at a time. */
    @Test
    fun backEndsWhatIsBegunFirst() = onGrid { puzzle, _ ->
        assertFalse(puzzle.settled().hasBegun)
        for (begin in listOf("fill.rebus", "tool.blackSquares", "select.squares")) {
            puzzle.run(begin)
            assertTrue(puzzle.settled().hasBegun, begin)
            puzzle.endWhatIsBegun()
            assertFalse(puzzle.settled().hasBegun, begin)
        }
    }
}
