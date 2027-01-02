package crossy.studio.ui

import crossy.studio.StudioDocument
import crossy.studio.account.NoAnswer
import crossy.studio.account.SyncStatus
import crossy.studio.account.Waits
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import kotlin.random.Random
import kotlin.time.Duration.Companion.seconds

/** Who sees the Studio, what there is of it before and after a visit, and that a maker's work outlives all of it. */
class StudioDoorTests {
    @TempDir
    lateinit var folder: File

    private suspend fun wait(what: String, holds: suspend () -> Boolean) = try {
        withTimeout(20.seconds) { while (!holds()) delay(5) }
    } catch (e: TimeoutCancellationException) {
        throw AssertionError("never: $what", e)
    }

    /** The first row of the one puzzle the account has. */
    private val TestHome.inAccount: String? get() = server.puzzles.values.singleOrNull()?.document?.squares?.take(5)?.joinToString("") { it.fill ?: "." }
    private val StudioDocument.letters: String get() = squares.joinToString("") { it.fill ?: "." }
    private val StudioDocument.blocks get() = squares.filter { !it.isOpen }
    private suspend fun TestHome.sent(row: String) = wait("$row in the account") { inAccount == row }
    private suspend fun TestHome.isOver() = wait("the visit is over") { door.home == null }

    /** A new puzzle, open at Fill, with one word. */
    private suspend fun TestHome.begin(word: String = "CAT"): Pair<StudioHome, StudioPuzzle> {
        val home = door.enter()
        val puzzle = home.openNow(home.create(TestHome.MINI))
        puzzle.go(DeskStep.FILL)
        puzzle.type(word)
        return home to puzzle
    }
    private suspend fun StudioPuzzle.until(status: SyncStatus) = withTimeout(20.seconds) { kept.first { it.account?.status == status } }

    // MARK: Who sees it

    @Test
    fun isShownToAFullAccountWithTheFeature_asTheWebsiteLinksToIt() = onHome(folder) {
        assertFalse(door.isShown.value, "nothing is known yet")
        signIn("me", "crews", "studio")
        assertTrue(door.isShown.value)
        signIn("me", "crews")
        assertFalse(door.isShown.value)
        signIn("me", "studio", isGuest = true)
        assertFalse(door.isShown.value)
    }

    @Test
    fun whatWasSaidOfAnAccountStandsForAStartWithNoNetwork_andForNoOtherAccount() = onHome(folder) {
        signIn("me")
        wait("it is kept") {
            restart()
            door.isShown.value
        }
        signOut()
        assertFalse(door.isShown.value)
        signedIn = "you"
        door.expect("you")
        assertFalse(door.isShown.value)
    }

    @Test
    fun nothingIsMadeOrReadForSomebodyWhoNeverOpensIt() = onHome(File(folder, "none")) {
        signIn("me")
        assertNull(door.home)
        assertFalse(File(folder, "none").exists())
    }

    // MARK: Leaving

    @Test
    fun whoeverComesBackWhileTheLastIsBeingSentIsInTheSameVisit_soNothingIsSentTwice() = onHome(folder) {
        signIn("me")
        val (home, puzzle) = begin()
        sent("CAT..")
        puzzle.until(SyncStatus.Saved)
        val before = server.puzzles.values.single().revision
        held = CompletableDeferred()
        puzzle.type("S")
        door.leave()
        assertSame(home, door.enter())
        held!!.complete(Unit)
        sent("CATS.")
        assertSame(home, door.home, "somebody is in it")
        assertEquals(before + 1, server.puzzles.values.single().revision)
        door.leave()
        isOver()
    }

    @Test
    fun aVisitWithNoNetworkEnds_andTheNextOneSends() = onHome(folder) {
        signIn("me")
        val (_, puzzle) = begin()
        puzzle.until(SyncStatus.Saved)
        unanswered = NoAnswer.Offline()
        puzzle.type("S")
        door.leave()
        isOver()
        assertEquals("CAT..", inAccount)
        unanswered = null
        door.enter()
        sent("CATS.")
    }

    // MARK: Whose it is

    @Test
    fun signingOutInTheMiddleKeepsTheWork_showsItToNobodyElse_andItsMakerFindsIt_INVS10() = onHome(folder) {
        signIn("me")
        val (_, puzzle) = begin()
        puzzle.until(SyncStatus.Saved)
        unanswered = NoAnswer.Offline()
        puzzle.type("S")
        signOut()
        isOver()
        unanswered = null

        signIn("you")
        val theirs = door.enter().until("theirs is read") { it.isRead }
        assertEquals(emptyList<Any>(), theirs.kept)
        assertEquals("CAT..", inAccount, "nothing is sent for another")
        signOut()
        isOver()

        signIn("me")
        val mine = door.enter().until("mine is read") { it.isRead && it.kept.size == 1 }
        assertEquals(4, mine.kept.single().summary.filled.size)
        sent("CATS.")
    }

    /** INV-11: a sign-in that is not taken is no sign-out. The puzzle stays open, letters are kept, and the maker is told. */
    @Test
    fun aSignInThatExpiresMidWordLosesNoLetter_andIsSaid_INV11() = onHome(folder) {
        signIn("me")
        val (home, puzzle) = begin()
        puzzle.until(SyncStatus.Saved)
        unanswered = NoAnswer.NotSignedIn
        puzzle.type("S")
        puzzle.until(SyncStatus.NotSignedIn)
        assertEquals(AccountSays.SignIn, puzzle.notice.first { it != null }?.says)
        puzzle.type("O")
        home.close()
        val listing = home.until("the list says so") { it.unanswered == NoAnswer.NotSignedIn && it.kept.single().waits == Waits.SIGN_IN }
        assertEquals(5, listing.kept.single().summary.filled.size)
        unanswered = null
        home.isInFront(true)
        sent("CATSO")
        home.until("nothing is said once it is there") { it.unanswered == null && it.kept.single().waits == null }
    }

    /** The app ends with a save on its way, and nothing was heard of it: it may have landed, or not. */
    @Test
    fun theAppEndsInTheMiddleOfASave_andTheNextStartHasItAll_hereAndThere_INVS6() {
        for (landed in listOf(false, true)) onHome(File(folder, "$landed")) {
            signIn("me")
            val (_, puzzle) = begin()
            puzzle.until(SyncStatus.Saved)
            held = CompletableDeferred()
            puzzle.type("S")
            puzzle.until(SyncStatus.Saving)
            // Another app over the same storage: the first never hears another word.
            val lost = held!!
            held = null
            val home = start()
            if (landed) lost.complete(Unit)
            val again = home.openNow(puzzle.id)
            assertEquals("CATS.", again.state.value.row)
            sent("CATS.")
        }
    }

    /** The undo steps are written down as a puzzle closes, which is no change to the puzzle, and the list says nothing of that. */
    @Test
    fun aPuzzleTheAccountHasIsNotOnItsWayAgainAsItCloses() = onHome(folder) {
        signIn("me")
        val (home, puzzle) = begin()
        sent("CAT..")
        puzzle.until(SyncStatus.Saved)
        home.close()
        home.until("it is closed and well") { it.kept.singleOrNull()?.run { summary.filled.size == 3 && waits == null } == true }
    }

    // MARK: Two devices

    @Test
    fun whatIsMadeAndTypedOnOnePhoneIsOnTheOther_andWhatIsDeletedAndRestoredToo() = onHome(File(folder, "one")) {
        val one = this
        signIn("me")
        val (home, puzzle) = begin()
        sent("CAT..")
        home.close()
        beside(File(folder, "two")) {
            server = one.server
            signIn("me")
            val there = door.enter()
            there.until("it is listed") { it.kept.size == 1 }
            val open = there.openNow(puzzle.id)
            assertEquals("CAT..", open.state.value.row)
            open.go(DeskStep.FILL)
            open.press(DeskPress.square(3))
            open.type("S")
            sent("CATS.")
            there.close()
            there.remove(puzzle.id)
            wait("the account has it in the trash") { server.puzzles.values.single().deletedAt != null }
            home.refresh()
            home.until("it is deleted here") { it.kept.isEmpty() && it.deleted.size == 1 }
            assertNull(home.restore(puzzle.id))
            wait("the account has it back") { server.puzzles.values.single().deletedAt == null }
            there.refresh()
            there.until("it is back there") { it.kept.size == 1 && it.deleted.isEmpty() }
        }
        assertEquals("CATS.", home.openNow(puzzle.id).apply { until("the other's letter") { it.row == "CATS." } }.state.value.row)
    }

    /**
     * Both type at once and hear of each other all the while, so that what one typed arrives in the middle of a press on the
     * other. A black row keeps their words apart, and everything both typed is on both phones and in the account.
     */
    @Test
    fun whatTwoPhonesTypeAtTheSameTimeIsAllThere_onBothAndInTheAccount_INVS6() = onHome(File(folder, "one")) {
        val one = this
        signIn("me")
        val home = door.enter()
        val puzzle = home.openNow(home.create(TestHome.MINI.copy(rows = 7, cols = 7)))
        puzzle.go(DeskStep.FILL)
        puzzle.pressed(DeskPress.draw(adding = true, (21..27).toList()))
        wait("the black row is in the account") { server.puzzles.values.singleOrNull()?.document?.blocks?.size == 7 }
        suspend fun StudioPuzzle.typeFrom(first: Int, letter: Char, mine: TestHome) {
            for (i in 0 until 21) {
                press(DeskPress.square(first + i))
                press(DeskPress.key("$letter"))
                if (i % 2 == 0) mine.door.home!!.isOnline()
                delay(Random.nextLong(0, 12))
            }
        }
        beside(File(folder, "two")) {
            val two = this
            server = one.server
            signIn("me")
            val there = door.enter()
            there.until("it is listed") { it.kept.size == 1 }
            val open = there.openNow(puzzle.id)
            open.go(DeskStep.FILL)
            coroutineScope {
                launch { puzzle.typeFrom(0, 'A', one) }
                launch { open.typeFrom(28, 'B', two) }
            }
            val all = "A".repeat(21) + ".".repeat(7) + "B".repeat(21)
            fun StudioPuzzle.shown() = state.value.puzzle!!.letters.joinToString("") { it.ifEmpty { "." } }
            try {
                wait("all of it, everywhere") {
                    home.isInFront(true)
                    there.isInFront(true)
                    delay(50)
                    puzzle.shown() == all && open.shown() == all && server.puzzles.values.single().document.letters == all
                }
            } catch (e: AssertionError) {
                throw AssertionError("one: ${puzzle.shown()}\ntwo: ${open.shown()}\naccount: ${server.puzzles.values.single().document.letters}", e)
            }
        }
    }

    @Test
    fun twoPhonesThatChangeTheSameWordBothKeepTheirs_andThisOneSaysWhichIsOpen_INVS6() = onHome(File(folder, "one")) {
        val one = this
        signIn("me")
        val (_, puzzle) = begin()
        puzzle.until(SyncStatus.Saved)
        unanswered = NoAnswer.Offline()
        puzzle.type("S")
        beside(File(folder, "two")) {
            server = one.server
            signIn("me")
            val there = door.enter()
            there.until("it is listed") { it.kept.size == 1 }
            val open = there.openNow(puzzle.id)
            open.go(DeskStep.FILL)
            open.press(DeskPress.square(3))
            open.type("O")
            sent("CATO.")
        }
        unanswered = null
        door.home!!.isOnline()
        sent("CATS.")
        assertEquals("CATS.", puzzle.state.value.row)
        assertEquals(AccountSays.Clash, puzzle.notice.first { it != null }?.says)
        assertEquals("O", server.puzzles.values.single().versions.single().squares[3].fill, "the other copy is a version")
    }

    // MARK: An account being deleted

    @Test
    fun nothingIsSentBesideTheRequestThatDeletesTheAccount_evenWithTheStudioClosed() = onHome(folder) {
        signIn("me")
        door.isDeleting("me")
        val (home, _) = begin()
        home.refresh()
        assertEquals(0, server.puzzles.size)
        // The server never accepted it.
        door.isNotDeleting("me")
        sent("CAT..")
        assertNotNull(door.home)
    }

    @Test
    fun aPuzzleMadeSignedOutIsNobodys_untilAMakerSavesItToTheirAccount_INVS10() = onHome(folder) {
        val home = door.enter()
        val id = home.create(TestHome.MINI)
        signIn("me")
        val shown = home.until("it can be saved") { it.isKeeping && it.kept.singleOrNull()?.canSaveToAccount == true }
        assertEquals(0, server.puzzles.size)
        assertNull(home.saveToAccount(shown.kept.single().id))
        wait("the account has it") { id in server.puzzles }
        home.until("nothing more to say") { it.kept.single().run { !canSaveToAccount && waits == null } }
    }
}
