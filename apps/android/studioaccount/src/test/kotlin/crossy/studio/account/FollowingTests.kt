package crossy.studio.account

import kotlinx.coroutines.CompletableDeferred
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * An open puzzle and the account: what its screen shows and sends. The cases of
 * apps/web/src/studio/account/following.test.ts, but the one about two tabs.
 */
class FollowingTests {
    private class Begun(val phone: TestPhone, val id: String, val page: OpenPuzzle)

    /** A puzzle in the account and open on a phone. */
    private suspend fun TestWorld.begin(merge: Merge = ALWAYS_CLASH, vararg rows: String = arrayOf("...")): Begun {
        val phone = phone(merge = merge)
        val id = phone.create(*rows)
        val page = phone.page(id)
        until("saved") { page.status == SyncStatus.Saved }
        return Begun(phone, id, page)
    }

    @Test
    fun sendsWhatIsTypedAfterAMomentOfQuiet_andSaysSo() = inWorld {
        val it = begin()
        it.page.run(letter(0, "C"))
        assertEquals(SyncStatus.Saving, it.page.status)
        it.page.run(letter(1, "A"))
        arrives(it.id, "CA.")
        until("saved") { it.page.status == SyncStatus.Saved }
        assertEquals(2, account.puzzles[it.id]?.revision)
    }

    @Test
    fun mergesAnotherDevicesChangesIntoThePage_andEndsItsUndoSteps_INVS6() = inWorld {
        val it = begin(REAL_MERGE, "...", "###", "...")
        val editor = TestEditor(it.page)
        val other = phone(merge = REAL_MERGE).page(it.id)
        it.page.run(letter(0, "C"))
        other.run(letter(8, "T"))
        val both = listOf("C..", "###", "..T")
        until("both") { account.puzzles.getValue(it.id).document.drawing == both }
        it.phone.puzzles.moment(Moment.LOOK)
        until("shown") { it.page.document.drawing == both }
        assertEquals(listOf(both), editor.took.map { took -> took.drawing })
        assertEquals(0, it.page.account?.clashes)
        // Opened again, it is what the page showed.
        it.page.close()
        val again = it.phone.page(it.id)
        assertEquals(both, again.document.drawing)
        assertEquals("", again.history)
    }

    /**
     * The screen's own copy can be a moment behind: a letter was pressed, and the document with that letter is not here yet. It
     * is the whole puzzle as it was, so another device's changes wait for it, and then both are there.
     */
    @Test
    fun anotherDevicesChangesWaitForTheLetterBeingPressed_INVS6() = inWorld {
        val it = begin(REAL_MERGE, "...", "###", "...")
        val editor = TestEditor(it.page)
        val other = phone(merge = REAL_MERGE).page(it.id)
        other.run(letter(8, "T"))
        until("there") { account.puzzles.getValue(it.id).document.drawing == listOf("...", "###", "..T") }
        editor.pressing = CompletableDeferred()
        val pressed = it.page.document.after(letter(0, "C"))
        it.phone.puzzles.moment(Moment.LOOK)
        pass(500)
        assertTrue(editor.took.isEmpty())
        it.page.changed(pressed)
        editor.pressing!!.complete(Unit)
        val both = listOf("C..", "###", "..T")
        until("both") { it.page.document.drawing == both && account.puzzles.getValue(it.id).document.drawing == both }
        assertEquals(both, editor.took.last().drawing)
    }

    @Test
    fun aClashKeepsWhatIsOnThisPage_theOtherAsAVersion_andSaysSoOnce_INVS6() = inWorld {
        val it = begin()
        val other = phone().page(it.id)
        other.run(letter(0, "D"))
        arrives(it.id, "D..")
        it.page.run(letter(0, "C"))
        arrives(it.id, "C..")
        until("said") { it.page.account?.clashes == 1 && it.page.status == SyncStatus.Saved }
        assertEquals(3, it.page.account?.held?.revision)
        assertEquals(listOf("D.."), account.puzzles[it.id]?.versions?.map { version -> version.row })
        it.phone.puzzles.moment(Moment.LOOK)
        pass(5000)
        assertEquals("C..", it.page.row)
        assertEquals(1, it.page.account?.clashes)
    }

    @Test
    fun sendsWhatAPageLeftBehind_fromTheList_INVS6() = inWorld {
        val it = begin()
        it.phone.isOnline = false
        it.page.run(letter(0, "C"))
        until("offline") { it.page.status == SyncStatus.Offline }
        it.page.run(letter(1, "A"))
        it.page.close()
        it.phone.isOnline = true
        it.phone.puzzles.moment(Moment.ONLINE)
        arrives(it.id, "CA.")
        assertEquals(0, account.puzzles[it.id]?.versions?.size)
    }

    /** The phone's own: the app can be stopped in the background, so it does not wait for the quiet. */
    @Test
    fun sendsAtOnceWhenTheAppIsLeft() = inWorld {
        val it = begin()
        it.page.run(letter(0, "C"))
        it.phone.puzzles.leaving()
        assertEquals("C..", it.phone.database.open(it.id)?.row)
        breathe()
        assertEquals("C..", row(it.id))
        it.phone.puzzles.rest()
        assertEquals(SyncStatus.Saved, it.page.status)
    }

    @Test
    fun keepsAPuzzleAnotherDeviceDeleted_andRestoresItWithWhatIsHere_INVS6() = inWorld {
        val it = begin()
        account.change(it.id) { kept -> kept.copy(deletedAt = now) }
        it.page.run(letter(0, "C"))
        until("deleted") { it.page.status == SyncStatus.Deleted }
        assertEquals("C..", it.page.row)
        it.page.restore()
        arrives(it.id, "C..")
        assertNull(account.puzzles[it.id]?.deletedAt)
        assertEquals(listOf(it.id), it.phone.ids())
    }

    /** The list hears of it first, and moves the phone's copy too. */
    @Test
    fun restoresAPuzzleTheListHasMovedToRecentlyDeleted_INVS6() = inWorld {
        val it = begin()
        account.change(it.id) { kept -> kept.copy(deletedAt = now) }
        it.phone.puzzles.moment(Moment.LOOK)
        until("deleted") { it.page.status == SyncStatus.Deleted }
        pass(1000)
        assertEquals(listOf(it.id), it.phone.ids(Shelf.DELETED))
        it.page.run(letter(0, "C"))
        breathe()
        assertEquals(SaveState.Failed(SaveFailure.GONE), it.page.saving)
        it.page.restore()
        arrives(it.id, "C..")
        assertEquals(SaveState.Saved, it.page.saving)
        assertEquals(listOf(it.id), it.phone.ids())
    }

    @Test
    fun stopsForGoodWhenTheAccountNoLongerHasIt_untilItsMakerSavesItThereAgain() = inWorld {
        val it = begin()
        account.puzzles.clear()
        it.page.run(letter(0, "C"))
        until("gone") { it.page.status == SyncStatus.Gone }
        it.page.run(letter(1, "A"))
        pass(20_000)
        it.phone.puzzles.moment(Moment.ONLINE)
        pass(20_000)
        assertTrue(account.puzzles.isEmpty())
        assertEquals(SyncStatus.Gone, it.page.status)
        it.phone.puzzles.saveToAccount(it.id)
        arrives(it.id, "CA.")
        until("saved") { it.page.status == SyncStatus.Saved }
    }

    @Test
    fun startsWhenItsMakerSignsInAndSavesItThere_andStopsAtASignOut_INVS10() = inWorld {
        val here = phone(MakerSession.NOBODY)
        val id = here.create("...")
        val page = here.page(id)
        here.signIn(ME)
        page.run(letter(0, "C"))
        pass(20_000)
        assertTrue(account.puzzles.isEmpty())
        here.puzzles.saveToAccount(id)
        arrives(id, "C..")
        here.signIn(MakerSession.NOBODY)
        page.run(letter(1, "A"))
        pass(20_000)
        assertEquals("C..", row(id))
        assertNull(page.account)
    }

    /** The answer to "is it in the account?" can be as old as the question. */
    @Test
    fun startsWhenItIsSavedThereWhileItWasBeingFoundNotToBe() = inWorld {
        val here = phone(MakerSession.NOBODY)
        val id = here.create("CAT")
        here.signIn(ME)
        val page = (here.puzzles.open(id) as OpenResult.Open).puzzle
        here.puzzles.saveToAccount(id)
        arrives(id, "CAT")
        until("saved") { page.status == SyncStatus.Saved }
    }

    @Test
    fun saysAPuzzleIsOnlyHere_toAMakerWhoseOthersGoToTheAccount() = inWorld {
        val here = phone(MakerSession.NOBODY)
        val id = here.create("...")
        here.signIn(ME)
        val page = here.page(id)
        assertEquals(SyncStatus.Here, page.status)
        page.run(letter(0, "C"))
        pass(5000)
        assertEquals(SyncStatus.Here, page.status)
    }

    // MARK: when a deletion of the account fails

    @Test
    fun neverSaysSavedWhileNothingIsSent_andSendsItAllAfterAFreshSignIn() = inWorld {
        val identity = TestIdentity("ada", hasFeature = true)
        val session = identity.session(time)
        breathe()
        val here = phone(session = session)
        val id = here.create("...")
        val page = here.page(id)
        until("saved") { page.status == SyncStatus.Saved }

        // The mark goes up, the request fails, and the maker types on.
        session.isDeleting("ada")
        until("said") { page.status == SyncStatus.NotSignedIn }
        val said = mutableListOf<SyncStatus?>()
        page.changed.add { said += page.status }
        page.run(letter(0, "C"))
        here.puzzles.moment(Moment.ONLINE)
        here.puzzles.moment(Moment.LOOK)
        pass(60_000)
        assertEquals(SyncStatus.NotSignedIn, page.status)
        assertFalse(SyncStatus.Saved in said)
        assertEquals("...", row(id))
        assertEquals(listOf(id), here.ids())

        identity.account = null
        session.look()
        identity.account = "ada"
        session.look()
        arrives(id, "C..")
        until("saved") { page.status == SyncStatus.Saved }
    }

    @Test
    fun doesNotStopAnotherAccountOnTheSamePhone() = inWorld {
        val session = TestIdentity("ada", hasFeature = true).session(time)
        breathe()
        session.isDeleting("someone-else")
        val id = phone(session = session).create("CAT")
        arrives(id, "CAT")
    }
}
