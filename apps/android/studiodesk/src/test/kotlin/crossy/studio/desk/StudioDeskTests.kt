package crossy.studio.desk

import crossy.studio.draw
import crossy.studio.opened
import crossy.studio.readJson
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What the host adds to the program: what is told when, and what this phone remembers. */
class StudioDeskTests {
    private val undo = DeskPress.command("history.undo")

    @Test
    fun aPressIsDrawnAndItsDocumentGivenBeforeItIsAnswered() = onDesk {
        open("...", "...")
        assertEquals(DeskPressed(changed = true, refused = null), press(DeskPress.key("a")))
        assertEquals("A", state.puzzle?.letters?.first())
        assertEquals(1, state.place?.cursor)
        assertEquals(listOf("A..", "..."), document.grid)
        press(DeskPress.square(5))
        assertEquals(5, state.place?.cursor)
        assertEquals(2, changes.size, "the cursor is not part of the puzzle")
    }

    @Test
    fun pressesAreTakenInTheirOrder_howeverFastTheyCome() = onDesk {
        open(".".repeat(20))
        "ABCDEFGHIJKLMNOPQRST".forEach { desk.press(DeskPress.key("$it")) }
        desk.settle()
        assertEquals("ABCDEFGHIJKLMNOPQRST", document.grid.single())
    }

    /** So the app can be killed between two letters and the first of them is there. */
    @Test
    fun aLetterIsDrawnAtOnce_andWrittenDownBeforeTheNextOneIsTaken() = onDesk {
        open("...")
        val isWritten = CompletableDeferred<Unit>()
        write = { isWritten.await() }
        desk.press(DeskPress.key("A"))
        desk.press(DeskPress.key("B"))
        until("the first is drawn") { it.puzzle?.letters?.first() == "A" }
        while (host.running.get() > 0) delay(5)
        assertEquals(listOf("A.."), document.grid)
        assertEquals("A", state.puzzle?.letters?.joinToString(""))
        isWritten.complete(Unit)
        desk.settle()
        assertEquals(listOf("AB."), document.grid)
    }

    /** From wherever they ask: what was being done, what waited behind it, and what is asked after. */
    @Test
    fun whoeverWaitsIsLetGoWhenTheDeskCloses() = onDesk {
        open("...")
        val isWriting = CompletableDeferred<Unit>()
        write = {
            isWriting.complete(Unit)
            awaitCancellation()
        }
        supervisorScope {
            val asked = listOf<suspend () -> Any?>(
                { desk.pressed(DeskPress.key("A")) }, { desk.pressed(DeskPress.key("B")) }, { desk.commands(listOf("history.undo")) },
                { desk.settle() }, { desk.create(DeskNewPuzzle(3, 3, "custom", "none", emptyList())) },
            ).map { ask -> async { ask() } }
            isWriting.await()
            desk.close()
            for (one in asked + async { desk.pressed(DeskPress.key("C")) }) assertTrue(one.ends() is CancellationException)
        }
    }

    private suspend fun Deferred<*>.ends(): Throwable? = withTimeout(5_000) {
        join()
        runCatching { await() }.exceptionOrNull()
    }

    @Test
    fun aPartThatIsNotOnScreenIsNotRead() = onDesk {
        open("...", "...")
        assertNull(state.review)
        desk.shows += DeskPart.REVIEW
        val first = until("review") { it.review != null }.review
        assertEquals(false, first?.ready)
        desk.shows -= DeskPart.REVIEW
        press(DeskPress.key("A"))
        assertEquals(first, state.review)
        desk.shows += DeskPart.REVIEW
        until("the new one") { it.review != first }
    }

    @Test
    fun aPuzzleComesBackWhereItWasWithItsStepsAndWhatWasIgnored() = onDesk {
        open("...", "...", more = ""","rules":{"uncheckedAllowed":false}""")
        press(DeskPress.key("A"))
        press(DeskPress.draw(adding = true, squares = listOf(1)))
        desk.shows += DeskPart.REVIEW
        val warning = until("a warning") { it.review != null }.review!!.list.first { it.kind == DeskReview.Kind.WARNING }
        press(DeskPress.ignore(warning.id, isIgnored = true))
        desk.settle()
        val steps = desk.steps
        assertNotNull(steps)

        desk.open(PuzzleToOpen("p", document.json, steps, PuzzleToOpen.At(4, DeskDirection.DOWN)))
        assertEquals(4, state.place?.cursor)
        assertEquals(DeskDirection.DOWN, state.place?.direction)
        assertEquals(true, state.review?.list?.first { it.id == warning.id }?.ignored)
        press(undo)
        assertEquals(emptySet<Int>(), state.puzzle?.blocks)
        assertEquals("A", state.puzzle?.letters?.first())
    }

    /** Each puzzle counts its changes from the first, so the same count is not the same puzzle. */
    @Test
    fun theNextPuzzleIsDrawn() = onDesk {
        open("CAT")
        open("DOG")
        assertEquals("DOG", state.puzzle?.letters?.joinToString(""))
    }

    @Test
    fun aPuzzleThatCannotBeOpenedLeavesTheOneThatIs_INVS9() = onDesk {
        open("...")
        press(DeskPress.key("A"))
        assertEquals(OpenedPuzzle.DAMAGED, desk.open(PuzzleToOpen("q", readJson("{}"))))
        assertEquals(OpenedPuzzle.MADE_BY_NEWER, desk.open(PuzzleToOpen("q", readJson("""{"schemaVersion":99}"""))))
        press(DeskPress.key("B"))
        assertEquals(listOf("AB."), document.grid)
    }

    @Test
    fun anotherDevicesChangeEndsTheUndoSteps() = onDesk {
        desk.watches = setOf("history.undo")
        open("...")
        val empty = document
        press(DeskPress.key("A"))
        assertNull(state.commands["history.undo"]?.reason)
        desk.settle()
        desk.take(empty)
        until("their grid") { it.puzzle?.letters?.first() == "" }
        assertEquals("Nothing to undo", state.commands["history.undo"]?.reason)
        desk.settle()
        assertFalse("sq/0/0/letter" in desk.steps!!)

        press(DeskPress.key("B"))
        desk.settle()
        desk.take(document)
        desk.settle()
        assertFalse("sq/0/0/letter" in desk.steps!!, "nor when it is the same grid")
    }

    @Test
    fun undoStepsAreReadInAPause_andAreOfTheDocumentThereIs() = onDesk {
        open("...")
        press(DeskPress.key("A"))
        assertNull(desk.steps)
        while (desk.steps == null) delay(20)
        assertTrue("sq/0/0/letter" in desk.steps!!)
        press(DeskPress.key("B"))
        assertNull(desk.steps)
        desk.settle()
        assertTrue("sq/0/1/letter" in desk.steps!!)
    }

    @Test
    fun aWordNobodyHasAMeaningForIsAskedForOnce() = onDesk {
        open("TEMPO")
        desk.shows += DeskPart.CLUES
        until("clues") { it.clues?.field != null }
        desk.settle()
        val before = host.scripts
        repeat(20) { desk.settle() }
        assertEquals(before, host.scripts, "asked about again and again, it would stand in this line")
    }

    @Test
    fun aCommandCanAskForAScreen() = onDesk {
        open(".....", ".....")
        press(DeskPress.command("fill.words"))
        type("TEMPO")
        press(DeskPress.square(0))
        press(DeskPress.command("clues.write"))
        assertEquals(listOf("fill false", "clues true"), shown)
    }

    @Test
    fun theTitleIsOneStepForAsLongAsItIsTyped() = onDesk {
        open("...")
        for (title in listOf("B", "Bo", "Bod")) desk.pressed(DeskPress.title(title))
        assertEquals("Bod", state.puzzle?.title)
        press(undo)
        assertEquals("", state.puzzle?.title)
    }

    @Test
    fun aNewPuzzleIsASoundOne() = onDesk {
        val made = desk.create(DeskNewPuzzle(5, 5, "mini", "rotational", listOf("ice cream")))
        assertEquals(setOf("ICECREAM"), opened(made).answers.keys)
        assertEquals(DeskWritten(letters = 3, can = true, says = ""), run {
            open(opened(made))
            desk.written("cat")
        })
        assertEquals(listOf("history.undo"), desk.commands(listOf("history.undo", "no.such")).map { it.id })
    }

    /** INV-S11: nothing of the puzzle is in what the host prints. */
    @Test
    fun nothingOfThePuzzleIsPrinted_INVS11() = onDesk {
        open("SECRET", more = ""","meta":{"title":"SECRET"}""")
        desk.shows = DeskPart.entries.toSet()
        until("everything") { it.clues != null }
        val printed = "$state ${state.puzzle} ${state.puzzle?.entries} ${state.clues} ${DeskPress.title("SECRET")} " +
            "${PuzzleToOpen("p", document.json)} ${state.says} ${ScriptFailed("SECRET")}"
        assertFalse("SECRET" in printed, printed)
    }

    /** What is tidied as a puzzle closes is that puzzle's. Said of the next one, it would be saved over the first. */
    @Test
    fun theLastOfOnePuzzleIsNotTakenForTheNext() = onDesk {
        open("CAT")
        press(DeskPress.writeClue("Pet "))
        val dog = opened(draw("""{"grid":["DOG"]}"""))
        val before = changes.size
        desk.open(PuzzleToOpen("q", dog.json))
        assertEquals(before, changes.size)

        press(DeskPress.writeClue("Friend "))
        desk.finish()
        assertEquals("Friend", state.puzzle?.entries?.first()?.clue?.text)
        assertEquals("DOG", document.grid.single())
        assertNotNull(desk.steps)
    }
}
