package crossy.studio.ui

import crossy.studio.desk.DeskDirection
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import crossy.studio.desk.EngineTrouble
import crossy.studio.desk.NoEngine
import crossy.studio.desk.NodeHost
import crossy.studio.desk.ScriptHost
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File

/** From the list to a letter and a clue, and back again, over the real storage and the real desk. */
class StudioHomeTests {
    @TempDir
    lateinit var folder: File

    @Test
    fun aNewPuzzleOpensOnTheme_andIsInTheList() = onHome(folder) {
        val home = start()
        assertTrue(home.until("the list is read") { it.isRead }.kept.isEmpty())
        val id = home.create(TestHome.MINI)
        assertEquals(id, home.until("it is listed") { it.kept.isNotEmpty() }.kept.single().id)
        assertEquals(DeskStep.THEME, home.openNow(id).step.value)
    }

    @Test
    fun aLetterAndAClueAreThereWhenTheAppStartsAgain() = onHome(folder) {
        val home = start()
        val id = home.create(TestHome.MINI)
        val puzzle = home.openNow(id)
        puzzle.go(DeskStep.FILL)
        puzzle.type("TRAIN")
        puzzle.go(DeskStep.CLUES)
        puzzle.pressed(DeskPress.writeClue("It runs "))
        // The app is killed here: nothing is closed, and what comes next has only the phone's storage.

        val again = start().openNow(id)
        assertEquals(DeskStep.CLUES, again.step.value)
        val state = again.until("the clues") { it.clues != null }
        assertEquals("TRAIN", state.row)
        assertEquals("It runs ", state.puzzle?.entries?.first()?.clue?.text)
    }

    @Test
    fun itOpensWhereItWasLeft() = onHome(folder) {
        val home = start()
        val id = home.create(TestHome.MINI)
        val puzzle = home.openNow(id)
        puzzle.go(DeskStep.FILL)
        puzzle.press(DeskPress.square(12))
        puzzle.pressed(DeskPress.command("select.switch"))
        home.close()
        val again = home.openNow(id)
        assertFalse(again === puzzle)
        assertEquals(DeskStep.FILL, again.step.value)
        assertEquals(12 to DeskDirection.DOWN, again.state.value.place?.run { cursor to direction })
    }

    @Test
    fun aClueLeftWithBackIsTidied_andItsStepsAreKept() = onHome(folder) {
        val home = start()
        val id = home.create(TestHome.MINI)
        val puzzle = home.openNow(id)
        puzzle.go(DeskStep.FILL)
        puzzle.type("TRAIN")
        puzzle.go(DeskStep.CLUES)
        puzzle.press(DeskPress.writeClue("It runs "))
        home.close()
        val again = home.openNow(id)
        assertEquals("It runs", again.state.value.puzzle?.entries?.first()?.clue?.text)
        again.pressed(DeskPress.command("history.undo"))
        assertEquals(null, again.state.value.puzzle?.entries?.first()?.clue)
        assertEquals("TRAIN", again.state.value.row)
    }

    @Test
    fun oneClosesBeforeTheNextOpens_andNeitherHasTheOthersLetters() = onHome(folder) {
        val home = start()
        val (first, second) = home.create(TestHome.MINI) to home.create(TestHome.MINI)
        home.openNow(first).run { go(DeskStep.FILL); press(DeskPress.key("A")) }
        home.openNow(second).run { go(DeskStep.FILL); type("B") }
        assertEquals("A....", home.openNow(first).state.value.row)
        assertEquals("B....", home.openNow(second).state.value.row)
    }

    /** The keyboard's Next. It goes away when there is no other clue to write. */
    @Test
    fun nextGoesToTheNextEntryWithNoClue_andStopsAtTheLast() = onHome(folder) {
        val home = start()
        val puzzle = home.openNow(home.create(TestHome.MINI))
        puzzle.go(DeskStep.FILL)
        puzzle.type("TRAIN")
        puzzle.press(DeskPress.square(5))
        puzzle.type("HOUSE")
        puzzle.go(DeskStep.CLUES)
        puzzle.press(DeskPress.square(0))
        puzzle.write(true)
        puzzle.press(DeskPress.writeClue("It runs"))
        puzzle.writeNext()
        assertEquals("HOUSE", puzzle.state.value.entry?.letters)
        assertTrue(puzzle.isWriting.value)
        puzzle.press(DeskPress.writeClue("It stands"))
        puzzle.writeNext()
        assertFalse(puzzle.isWriting.value)
    }

    /** Back was pressed before the puzzle was there. It is not left open with no screen over it. */
    @Test
    fun oneThatIsLeftWhileItOpensIsClosed() = onHome(folder) {
        val home = start()
        val id = home.create(TestHome.MINI)
        val first = coroutineScope {
            val opening = async { home.openNow(id) }
            yield()
            home.close()
            opening.await()
        }
        assertFalse(home.openNow(id) === first)
    }

    /** Nothing of a maker's work depends on the sandbox: the list is there, and a puzzle says why it cannot be opened. */
    @Test
    fun withAnOldWebViewTheListIsThere_andAPuzzleSaysWhatToDo() = onHome(folder) {
        val id = start().create(TestHome.MINI)
        host = ScriptHost { throw NoEngine(EngineTrouble.OLD_WEBVIEW) }
        val home = start()
        assertEquals(id, home.until("the list") { it.kept.isNotEmpty() }.kept.single().id)
        assertEquals(OpenedStudio.NoDesk(EngineTrouble.OLD_WEBVIEW), home.open(id))
        assertEquals(null, home.remove(id))
        assertEquals(id, home.until("it is deleted") { it.deleted.isNotEmpty() }.deleted.single().id)
        host = NodeHost()
        assertEquals(null, home.restore(id))
        assertEquals(id, home.openNow(id).id)
    }

    @Test
    fun aPuzzleNobodyHasIsSaidToBe() = onHome(folder) {
        val home = start()
        assertEquals(OpenedStudio.NotFound, home.open("none"))
        val id = home.create(TestHome.MINI)
        home.remove(id)
        assertEquals(OpenedStudio.Deleted, home.open(id))
    }
}
