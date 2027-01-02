package crossy.studio.ui

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.account.MemoryAccount
import crossy.studio.account.NoAnswer
import crossy.studio.account.PublishStep
import crossy.studio.account.PublishStop
import crossy.studio.account.RoomState
import crossy.studio.account.SyncStatus
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskReview
import crossy.studio.desk.DeskStep
import crossy.studio.openDocument
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import kotlin.time.Duration.Companion.seconds

/** From what there is to do, to the puzzle people solve, with the real desk and an account that is made up. */
class PublishTests {
    @TempDir
    lateinit var folder: File

    private suspend fun wait(what: String, holds: suspend () -> Boolean) = try {
        withTimeout(20.seconds) { while (!holds()) delay(5) }
    } catch (e: TimeoutCancellationException) {
        throw AssertionError("never: $what", e)
    }

    /** A 3 by 3 with every letter, clue and a title, at Review and in the account. */
    private suspend fun TestHome.ready(): StudioPuzzle {
        signIn("me")
        val home = door.enter()
        val puzzle = home.openNow(home.create(TestHome.MINI.copy(rows = 3, cols = 3)))
        puzzle.go(DeskStep.FILL)
        puzzle.type("CAT")
        "OREWET".forEachIndexed { i, letter ->
            puzzle.press(DeskPress.square(3 + i))
            puzzle.press(DeskPress.key("$letter"))
        }
        puzzle.go(DeskStep.CLUES)
        puzzle.settle()
        for (i in puzzle.state.value.puzzle!!.entries.indices) {
            puzzle.press(DeskPress.entry(i))
            puzzle.press(DeskPress.writeClue("Clue $i"))
            puzzle.press(DeskPress.leaveClue())
        }
        puzzle.press(DeskPress.title("Pets"))
        puzzle.go(DeskStep.REVIEW)
        puzzle.until("it is ready") { it.review?.ready == true }
        withTimeout(20.seconds) { puzzle.kept.first { it.account?.status == SyncStatus.Saved } }
        return puzzle
    }
    private fun TestHome.editions(puzzle: StudioPuzzle) = online.editionsOf(puzzle.id)
    private suspend fun StudioPuzzle.isAnswered() = withTimeout(20.seconds) { publishing.first { it.publishing == null && (it.stop != null || !it.editions.isNullOrEmpty()) } }

    @Test
    fun aPuzzleIsPublished_andARoomStartsOnIt_andAnotherPressMakesNoSecondEdition() = onHome(folder) {
        val puzzle = ready()
        puzzle.publish()
        puzzle.publish()
        assertNull(puzzle.isAnswered().stop)
        puzzle.publish()
        puzzle.settle()
        puzzle.isAnswered()
        assertEquals(1, editions(puzzle).size)
        assertNull(puzzle.notice.value, "Review says so itself")
        val room = puzzle.startRoom()
        assertEquals(room, (puzzle.publishing.value.room as RoomState.Open).room)
        assertEquals(1, online.rooms.size)
        door.home!!.close()
        val listing = door.home!!.until("the list says so") { it.kept.single().isPublished }
        assertEquals("Pets", listing.kept.single().title)
    }

    /** A letter typed a moment before the press is in what people solve. */
    @Test
    fun whatWasJustWrittenIsPublished_andNoOlderPuzzle() = onHome(folder) {
        val puzzle = ready()
        puzzle.press(DeskPress.title("Pets at home"))
        puzzle.publish()
        assertNull(puzzle.isAnswered().stop)
        assertEquals("Pets at home", online.documentOf(puzzle.id, editions(puzzle).single()).title)
    }

    @Test
    fun withNoNetworkAPressWaits_outlivesTheApp_goesOutOnce_andTheMakerIsTold_INVS6() = onHome(folder) {
        val puzzle = ready()
        unanswered = NoAnswer.Offline()
        puzzle.publish()
        withTimeout(20.seconds) { puzzle.publishing.first { it.publishing == PublishStep.SENT && it.trouble is NoAnswer.Offline } }
        // The app ends, and starts with a network. The maker is at their clues.
        val again = start().openNow(puzzle.id)
        again.go(DeskStep.CLUES)
        unanswered = null
        door.home!!.isInFront(true)
        wait("it is published") { editions(puzzle).size == 1 }
        assertEquals(AccountSays.Published, withTimeout(20.seconds) { again.notice.first { it != null } }?.says)
        again.publish()
        again.settle()
        again.isAnswered()
        assertEquals(1, editions(puzzle).size)
    }

    @Test
    fun aPressThatComesToNothingIsSaidWhereverTheMakerIs() = onHome(folder) {
        val puzzle = ready()
        held = CompletableDeferred()
        puzzle.press(DeskPress.title("Two"))
        puzzle.publish()
        withTimeout(20.seconds) { puzzle.publishing.first { it.publishing == PublishStep.SAVING } }
        puzzle.go(DeskStep.FILL)
        puzzle.press(DeskPress.title("Three"))
        puzzle.settle()
        held!!.complete(Unit)
        held = null
        assertEquals(AccountSays.NotPublished(PublishStop.MovedOn), withTimeout(20.seconds) { puzzle.notice.first { it != null } }?.says)
        assertEquals(0, editions(puzzle).size)
    }

    // MARK: What there is to do first

    private suspend fun StudioPuzzle.row(about: DeskStep): DeskReview.Row =
        until("$about has something to do") { now -> now.review?.list?.any { it.about == about && it.kind == DeskReview.Kind.TO_FINISH } == true }
            .review!!.list.first { it.about == about && it.kind == DeskReview.Kind.TO_FINISH }

    @Test
    fun eachThingToDoLeadsToItsSquareOrField_andToTheNextOneAfter() = onHome(folder) {
        val puzzle = ready()
        puzzle.go(DeskStep.FILL)
        for (square in listOf(4, 8)) {
            puzzle.press(DeskPress.square(square))
            puzzle.press(DeskPress.key("Backspace"))
        }
        puzzle.go(DeskStep.REVIEW)
        puzzle.settle()
        val empty = puzzle.row(DeskStep.FILL)
        for (square in listOf(4, 8, 4)) {
            puzzle.goTo(empty)
            puzzle.settle()
            assertEquals(DeskStep.FILL to square, puzzle.step.value to puzzle.state.value.place?.cursor)
        }
    }

    /** `NAME_FROM_FILE`: somebody else's puzzle can be edited, and is not published until the maker says that it is theirs. */
    @Test
    fun aNameFromAFileStandsInTheWay_untilTheMakerSaysItIsTheirs_orWritesAnother() {
        for (says in listOf(DeskPress.ownNames(), DeskPress.byline("Mara"))) onHome(File(folder, "$says".hashCode().toString())) {
            val made = ready()
            val file = "another"
            server.puzzles[file] = MemoryAccount.Kept("me", 1, server.puzzles.getValue(made.id).document.fromFile("Ada Vale"), 0, 0)
            val home = door.home!!
            home.refresh()
            val puzzle = home.openNow(file)
            puzzle.go(DeskStep.REVIEW)
            val stuck = puzzle.until("it is not ready") { it.review?.ready == false }
            assertTrue(stuck.review!!.list.single { it.kind != DeskReview.Kind.WARNING }.id.startsWith("NAME_FROM_FILE"))
            assertTrue(puzzle.kept.value.document.hasNameFromFile)
            puzzle.press(says)
            puzzle.until("it is ready") { it.review?.ready == true }
            assertFalse(puzzle.kept.value.document.hasNameFromFile)
            puzzle.publish()
            assertNull(puzzle.isAnswered().stop)
            assertNotNull(online.editionsOf(file).singleOrNull())
        }
    }
    private fun StudioDocument.fromFile(byline: String): StudioDocument {
        val meta = JsonObject(json.getValue("meta").jsonObject + mapOf("byline" to JsonPrimitive(byline), "bylineFrom" to JsonPrimitive("file")))
        return (openDocument(JsonObject(json + ("meta" to meta))) as Opened.Document).document
    }

    // MARK: Taking it back

    @Test
    fun aPublishedPuzzleCanBeWithdrawnBeforeItIsDeleted_andStaysWhenThatCannotBeAsked() = onHome(folder) {
        val puzzle = ready()
        puzzle.publish()
        puzzle.isAnswered()
        val home = door.home!!
        home.close()
        unanswered = NoAnswer.Offline()
        assertEquals(ListTrouble.UNREACHABLE, home.withdraw(puzzle.id))
        unanswered = null
        assertNull(home.withdraw(puzzle.id))
        assertNotNull(editions(puzzle).single().withdrawnAt)
        assertNull(home.remove(puzzle.id))
    }
}
