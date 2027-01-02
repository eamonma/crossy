package crossy.studio.desk

import kotlinx.coroutines.delay
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.random.Random

/** The process with the desk in it can end at any moment. Nothing typed is lost with it, and nothing is typed twice. */
class ProcessEndsTests {
    private val small = wordsOf("CAT" to 60, "ORE" to 60, "WET" to 60, "COW" to 60, "ARE" to 60, "TET" to 60)
    private val undo = DeskPress.command("history.undo")
    private val isPress = Regex("""^desk\.call\(.*"press"""")

    /** Ends the process as a script begins that is the `nth` of its kind. */
    private fun WatchedHost.endAt(nth: Int, isIt: (String) -> Boolean) {
        var seen = 0
        before = { script -> if (isIt(script) && ++seen == nth) processes.last().end() }
    }

    @Test
    fun aLetterThatWasBeingTypedIsTypedOnce() = onDesk {
        open(".....")
        type("CA")
        host.endAt(1) { isPress.containsMatchIn(it) }
        type("TSY")
        assertEquals(listOf("CATSY"), document.grid)
        assertEquals("CATSY", state.puzzle?.letters?.joinToString(""))
        assertEquals(2, host.processes.size)
        assertNull(state.trouble)
    }

    /** The program did it, and nobody had heard so. */
    @Test
    fun aLetterWhoseAnswerWasLostIsTypedOnce() = onDesk {
        open(".....")
        type("CA")
        host.endAt(1) { it == "desk.take()" }
        type("TSY")
        assertEquals(listOf("CATSY"), document.grid)
        assertEquals(2, host.processes.size)
    }

    @Test
    fun whatWaitsInTheLineIsTypedInItsOrder() = onDesk {
        open(".".repeat(20))
        host.endAt(7) { isPress.containsMatchIn(it) }
        "ABCDEFGHIJKLMNOPQRST".forEach { desk.press(DeskPress.key("$it")) }
        desk.settle()
        assertEquals("ABCDEFGHIJKLMNOPQRST", document.grid.single())
    }

    /** At any script of a visit: as it opens, in a press, in a save, as the undo steps are read. */
    @Test
    fun whereverItEndsEveryLetterIsThere() {
        for (seed in 1..40) onDesk(small) {
            val chance = Random(seed)
            host.endAt(chance.nextInt(1, 60)) { true }
            open("....", "....", "....", "....")
            val typed = List(16) { 'A' + chance.nextInt(26) }
            typed.forEachIndexed { i, letter ->
                desk.press(DeskPress.square(i))
                desk.press(DeskPress.key("$letter"))
                if (chance.nextInt(6) == 0) desk.settle()
            }
            desk.settle()
            assertEquals(typed.joinToString(""), document.grid.joinToString(""), "seed $seed")
            assertEquals(typed.joinToString(""), state.puzzle?.letters?.joinToString(""), "seed $seed")
        }
    }

    @Test
    fun itIsBackWhereTheMakerWas_withTheUndoStepsThereWere() = onDesk {
        open(".....", ".....")
        type("CAT")
        press(DeskPress.square(7))
        desk.settle()
        host.processes.last().end()
        press(undo)
        assertEquals(listOf("CA...", "....."), document.grid)
        press(DeskPress.square(7))
        host.processes.last().end()
        press(DeskPress.key("X"))
        assertEquals(listOf("CA...", "..X.."), document.grid)
    }

    /** A person chose it once, and nobody tells the desk again. */
    @Test
    fun howTypingMovesIsAsItWasChosen() = onDesk {
        open("...", "...")
        val skips = DeskTyping(
            skipFilledInWord = false, endOfWord = DeskTyping.EndOfWord.NEXT_CLUE, backspaceIntoPreviousWord = false,
            space = DeskTyping.Space.CLEAR_AND_ADVANCE, skipFinishedClues = false,
        )
        desk.choose(skips)
        press(DeskPress.square(2))
        press(DeskPress.key("A"))
        assertEquals(3, state.place?.cursor)
        press(DeskPress.square(2))
        host.processes.last().end()
        press(DeskPress.key("B"))
        assertEquals(3, state.place?.cursor)
    }

    /** The letters a search found wait a while to be drawn, and the process goes meanwhile. The next one knows nothing of them. */
    @Test
    fun whatComesBackTooLateIsNotHeard() = onDesk(small) {
        hurry = 50
        open("...", "...", "...", draws = true)
        untilWordsAreRead()
        press(DeskPress.command("autofill.grid"))
        until("found") { it.autofill?.run?.status == DeskAutofill.Run.Status.ENDED }
        assertTrue(desk.timers.isNotEmpty())
        desk.rest()
        val scripts = host.scripts
        while (desk.timers.isNotEmpty()) delay(10)
        desk.settle()
        assertEquals(scripts, host.scripts)
        assertEquals(1, host.processes.size)
        assertNull(state.trouble)
    }

    /** Steps that were not read since the last letter are for another document, and are not used on this one. */
    @Test
    fun undoStepsOfAnEarlierMomentAreForgotten() = onDesk {
        desk.watches = setOf("history.undo")
        open(".....")
        type("CA")
        desk.settle()
        type("T")
        host.processes.last().end()
        press(DeskPress.square(0))
        assertEquals("Nothing to undo", state.commands["history.undo"]?.reason)
        assertEquals(listOf("CAT.."), document.grid)
    }

    @Test
    fun aSearchThatGoesWithItIsSaidToBeLost_andCanBeBegunAgain() = onDesk(small) {
        open("...", "...", "...")
        untilWordsAreRead()
        // Nobody is asking the desk anything when it happens.
        host.endAt(2) { it == "filler.turn()" }
        press(DeskPress.command("autofill.grid"))
        until("lost") { it.hasLostSearch }
        untilWordsAreRead()
        assertEquals(listOf("...", "...", "..."), document.grid)
        press(DeskPress.command("autofill.grid"))
        assertFalse(state.hasLostSearch)
        until("filled") { it.puzzle?.letters?.none(String::isEmpty) == true }
    }

    /** What ends it every time would do so for ever. It is given up, and what is typed next is not. */
    @Test
    fun aPressThatEndsItEveryTimeIsGivenUp() = onDesk {
        open(".....")
        host.before = { if (isPress.containsMatchIn(it) && "\\\"B\\\"" in it) host.processes.last().end() }
        type("A")
        val given = try {
            press(DeskPress.key("B"))
            null
        } catch (e: NoEngine) {
            e.why
        }
        assertEquals(EngineTrouble.BROKEN, given)
        assertEquals(EngineTrouble.BROKEN, state.trouble)
        type("C")
        assertEquals(listOf("AC..."), document.grid)
        assertNull(state.trouble)
    }

    @Test
    fun withNoEngineItSaysWhy_andGoesOnWhenThereIsOne() = onDesk {
        host.trouble = EngineTrouble.OLD_WEBVIEW
        assertEquals(OpenedPuzzle.NO_DESK, open("..."))
        assertEquals(EngineTrouble.OLD_WEBVIEW, state.trouble)
        host.trouble = null
        assertEquals(OpenedPuzzle.OPEN, open("..."))
        assertNull(state.trouble)
    }

    // MARK: letting go of the memory

    @Test
    fun nobodyFills_soTheWordsGoAfterAWhile_andThePuzzleIsAsItWas() = onDesk(small) {
        hurry = 500
        open("...", "...", "...")
        untilWordsAreRead()
        type("CA")
        press(DeskPress.square(4))
        assertEquals(2, host.processes.single().size)
        desk.fills = false
        while (!host.processes.last().hasEnded) delay(5)
        assertEquals("CA", state.puzzle?.letters?.joinToString(""), "what is on screen stays")
        while (waits > 0) delay(5)
        assertEquals(1, host.processes.size, "nothing but a press brings it back")

        press(DeskPress.key("X"))
        assertEquals(listOf("CA.", ".X.", "..."), document.grid)
        desk.settle()
        assertEquals(1, host.processes.last().size, "and no words with it")
        press(undo)
        press(undo)
        assertEquals(listOf("C..", "...", "..."), document.grid)

        desk.fills = true
        untilWordsAreRead()
        assertEquals(2, host.processes.last().size)
    }

    /** They were read once, and are not there: a press on a command that needs them would do nothing. */
    @Test
    fun whoComesBackToFillHasTheWordsReadAgain_andIsNotToldTheyAreThereBefore() = onDesk(small) {
        open("...", "...", "...")
        untilWordsAreRead()
        desk.rest()
        assertEquals(DeskAutofill.Words.Status.LOADING, state.autofill?.words?.status)
        desk.fills = false
        desk.fills = true
        untilWordsAreRead()
        press(DeskPress.command("autofill.grid"))
        until("filled") { it.puzzle?.letters?.none(String::isEmpty) == true }
    }

    @Test
    fun nothingIsLetGoOfWhileSomethingIsInHand() = onDesk(small) {
        open(".....", ".....", ".....", more = ""","answers":{"CAT":{"clues":[],"themeEntry":true}}""")
        untilWordsAreRead()
        press(DeskPress.lift("CAT"))
        desk.fills = false
        desk.settle()
        assertEquals("CAT", state.hand?.letters)
        assertFalse(desk.isAboutToRest)
        press(DeskPress.command("hand.cancel"))
        assertTrue(desk.isAboutToRest)
        desk.fills = true
        assertFalse(desk.isAboutToRest)
    }

    @Test
    fun aClueBeingWrittenGoesOnAfterARest() = onDesk {
        open("CAT")
        desk.shows += DeskPart.CLUES
        press(DeskPress.writeClue("Pet "))
        desk.rest()
        assertTrue(host.processes.last().hasEnded)
        press(DeskPress.writeClue("Pet shop"))
        press(DeskPress.leaveClue())
        assertEquals("Pet shop", state.puzzle?.entries?.first()?.clue?.text)
        assertEquals(1, Regex("\"id\":").findAll(document.json["answers"].toString()).count())
    }
}
