package crossy.studio.ui

import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File

/** How autofill's letters arrive, from a real search by the program the app ships with. */
class GridMotionTests {
    @TempDir
    lateinit var folder: File
    private val three = listOf("CAT", "ORE", "WET", "COW", "ARE", "TET")

    /** A 3 by 3 with its words read, and the grid that moves. */
    private fun onGrid(hasLessMotion: Boolean = false, test: suspend TestHome.(StudioPuzzle, GridMotion) -> Unit) = onHome(folder, words = three) {
        val home = start()
        val puzzle = home.openNow(home.create(TestHome.MINI.copy(rows = 3, cols = 3)))
        puzzle.go(DeskStep.FILL)
        puzzle.until("the words are read") { it.autofill?.words?.status == DeskAutofill.Words.Status.READY }
        test(puzzle, GridMotion(puzzle::story, puzzle::placed).apply { this.hasLessMotion = hasLessMotion })
    }

    private fun GridMotion.shown() = scene!!.letter.joinToString("") { it.ifEmpty { "." } }
    private val StudioPuzzle.letters get() = state.value.puzzle!!.letters.joinToString("") { it.ifEmpty { "." } }

    /** Until the search has ended and been heard. */
    private suspend fun GridMotion.search(puzzle: StudioPuzzle) {
        hear(puzzle.state.value)
        puzzle.run("autofill.grid")
        hear(puzzle.until("it has begun") { it.autofill?.run != null })
        hear(puzzle.until("it has ended") { it.autofill?.run?.status == DeskAutofill.Run.Status.ENDED })
    }

    @Test
    fun theLettersAreThePuzzlesOnceTheLastOfThemIsIn() = onGrid { puzzle, motion ->
        motion.search(puzzle)
        assertEquals(".........", puzzle.letters, "none is, until it is seen to be")
        var frames = 0
        while (puzzle.state.value.autofill?.run?.placed == false && frames++ < 1_000) {
            motion.step(16f)
            puzzle.settle()
        }
        val letters = puzzle.letters
        assertFalse('.' in letters, letters)
        assertTrue(frames in 20..400, "$frames frames")
        motion.hear(puzzle.state.value)
        repeat(300) { motion.step(16f) }
        assertEquals(letters, motion.shown())
        assertFalse(motion.isAwake)
    }

    @Test
    fun withLessMotionTheyComeTogether() = onGrid(hasLessMotion = true) { puzzle, motion ->
        motion.search(puzzle)
        assertEquals(setOf(0f), motion.scene!!.ink.toSet(), "none is seen while the search goes on")
        motion.step(16f)
        puzzle.settle()
        assertFalse('.' in puzzle.letters, "the first frame has all of them")
        assertEquals(puzzle.letters, motion.shown())
        assertEquals(1, motion.scene!!.ink.toSet().size, "and as far in as each other")
    }

    /** Back, another app, or a phone that is turned: nobody sees the rest, and nothing of it is lost. */
    @Test
    fun whoeverLeavesHalfwayFindsThemAllThere() = onGrid { puzzle, motion ->
        motion.search(puzzle)
        repeat(3) { motion.step(16f) }
        puzzle.isInFront(false)
        puzzle.settle()
        val letters = puzzle.letters
        assertFalse('.' in letters, letters)
        // A screen made anew has them where they are, and plays nothing.
        val again = GridMotion(puzzle::story, puzzle::placed)
        again.hear(puzzle.state.value)
        assertEquals(letters to false, again.shown() to again.isAwake)
    }

    @Test
    fun aGridThatIsMadeWhenTheyAreWaitingPutsThemIn() = onGrid { puzzle, motion ->
        motion.search(puzzle)
        GridMotion(puzzle::story, puzzle::placed).hear(puzzle.state.value)
        puzzle.settle()
        assertFalse('.' in puzzle.letters)
    }

    /** The letters go into the puzzle ahead of what was pressed, which is done to them, and the grid stops playing. */
    private fun whileTheyArrive(press: DeskPress, holds: (before: String, after: String) -> Unit) = onGrid { puzzle, motion ->
        puzzle.type("C")
        motion.search(puzzle)
        val found = "C" + puzzle.story(0)!!.let { story ->
            FillPlay(3, emptySet()).run {
                tell(story)
                GridScene(9).also(::jump).letter.drop(1).joinToString("")
            }
        }
        repeat(3) { motion.step(16f) }
        assertEquals("C........", puzzle.letters, "they are still on their way")
        puzzle.pressed(press)
        motion.hear(puzzle.state.value)
        repeat(300) { motion.step(16f) }
        holds(found, puzzle.letters)
        assertEquals(puzzle.letters, motion.shown())
        assertFalse(motion.isAwake)
    }

    @Test
    fun aLetterTypedWhileTheyArriveIsInTheGridWithAllOfThem() = whileTheyArrive(DeskPress.key("Z")) { found, letters ->
        assertEquals(found.replaceRange(1, 2, "Z"), letters)
    }

    @Test
    fun undoWhileTheyArriveTakesAllOfThemBack() = whileTheyArrive(DeskPress.command("history.undo")) { _, letters ->
        assertEquals("C........", letters)
    }

    @Test
    fun backspaceWhileTheyArriveTakesOutTheLetterInHandAndNoOther() = whileTheyArrive(DeskPress.key("Backspace")) { found, letters ->
        assertEquals(found.replaceRange(1, 2, "."), letters)
    }

    @Test
    fun stopWhileTheyArrivePutsThemAllIn() = whileTheyArrive(DeskPress.command("autofill.stop")) { found, letters -> assertEquals(found, letters) }

    /** To look at another entry changes nothing, and they go on arriving. */
    @Test
    fun anotherEntryInHandLeavesThemOnTheirWay() = onGrid { puzzle, motion ->
        motion.search(puzzle)
        repeat(3) { motion.step(16f) }
        puzzle.pressed(DeskPress.nextEntry())
        motion.hear(puzzle.state.value)
        assertEquals("........." to true, puzzle.letters to motion.isAwake)
        var frames = 0
        while (motion.isAwake && frames++ < 1_000) {
            motion.step(16f)
            puzzle.settle()
            motion.hear(puzzle.state.value)
        }
        assertFalse('.' in puzzle.letters)
        assertEquals(puzzle.letters, motion.shown())
    }

    /** A letter typed by hand is there at the press. One that is accepted only darkens. */
    @Test
    fun whatAMakerTypesIsThereAtOnce() = onGrid { puzzle, motion ->
        motion.hear(puzzle.state.value)
        puzzle.pressed(DeskPress.key("C"))
        motion.hear(puzzle.state.value)
        assertEquals("C........", motion.shown())
        assertTrue(motion.scene!!.ink[0] > 0.7f)
        assertTrue(motion.isAwake)
        repeat(300) { motion.step(16f) }
        assertFalse(motion.isAwake)
    }
}
