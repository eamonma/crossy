package crossy.studio.account

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * A maker's puzzles, on this phone and in their account: who sees which, and that everything reaches the account by itself.
 * The cases of apps/web/src/studio/account/makerPuzzles.test.ts.
 */
class MakerPuzzlesTests {
    private val nobody = MakerSession.NOBODY

    private fun TestWorld.wait() = pass(1000)
    private fun TestWorld.isInTrash(id: String) = account.puzzles[id]?.deletedAt != null

    private suspend inline fun <reified E : Exception> fails(work: suspend () -> Unit) {
        val failure = try {
            work()
            null
        } catch (e: Exception) {
            e
        }
        assertTrue(failure is E, "it was $failure")
    }

    // MARK: a maker's puzzles

    @Test
    fun savesANewPuzzleToTheAccountByItself_andWhatIsTypedInItLater() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        arrives(id, "CAT")
        phone.write(id, "DOG")
        arrives(id, "DOG")
        assertEquals(2, account.puzzles[id]?.revision)
    }

    @Test
    fun listsAPuzzleMadeOnAnotherDevice_andOpensItHere() = inWorld {
        val laptop = phone()
        val phone = phone()
        val id = laptop.create("CAT")
        arrives(id, "CAT")
        phone.puzzles.moment(Moment.LOOK)
        wait()
        assertEquals(listOf(id), phone.ids())
        assertEquals("CAT", phone.row(id))
        // It is on this phone from now on, and nothing about it is waiting to be sent.
        phone.isOnline = false
        assertEquals("CAT", phone.row(id))
        assertEquals(1, phone.database.rows().single().account?.saved)
    }

    @Test
    fun saysTheAccountCannotBeReached_andNotThatThereIsNoSuchPuzzle() = inWorld {
        val phone = phone()
        assertEquals(OpenResult.NotFound, phone.puzzles.open("nowhere"))
        phone.isOnline = false
        assertEquals(OpenResult.Unreachable, phone.puzzles.open("nowhere"))
    }

    @Test
    fun keepsWorkingOffline_andSendsEverythingOnceBack_INVS6() = inWorld {
        val phone = phone()
        phone.isOnline = false
        val id = phone.create("CAT")
        phone.write(id, "DOG")
        wait()
        assertTrue(account.puzzles.isEmpty())
        phone.isOnline = true
        phone.puzzles.moment(Moment.ONLINE)
        arrives(id, "DOG")
    }

    /** A browser has a lock for this. Here the page waits for the send to end. */
    @Test
    fun openingAPuzzleWhileTheListSendsIt_waitsForThatSend_INVS6() = inWorld {
        val phone = phone()
        phone.hold()
        val id = phone.create("...")
        until("a call") { phone.held!!.isNotEmpty() }
        repeat(3) {
            phone.letGo()
            wait()
        }
        assertEquals("...", row(id))
        phone.write(id, "C..")
        until("a save") { phone.held!!.isNotEmpty() }
        val page = coroutineScope {
            val opening = async { phone.page(id) }
            wait()
            phone.letGo()
            opening.await()
        }
        page.run(letter(1, "A"))
        repeat(8) {
            pass(3000)
            phone.letGo()
        }
        assertEquals("CA.", row(id))
        assertEquals(0, account.puzzles[id]?.versions?.size)
    }

    // MARK: whose puzzle it is

    @Test
    fun keepsAPuzzleMadeSignedOutOnThePhone_untilItsMakerSaysOtherwise_INVS10() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("CAT")
        assertFalse(phone.listed().single().canSaveToAccount)
        phone.signIn(ME)
        wait()
        assertTrue(account.puzzles.isEmpty())
        assertEquals(id, phone.listed().single().id)
        assertTrue(phone.listed().single().canSaveToAccount)
        phone.puzzles.saveToAccount(id)
        arrives(id, "CAT")
        assertFalse(phone.listed().single().canSaveToAccount)
    }

    @Test
    fun doesNotShowOneMakersPuzzlesToAnother_orToNobody_andDropsNone_INVS10() = inWorld {
        val phone = phone()
        phone.isOnline = false
        val mine = phone.create("CAT")
        for (someone in listOf(nobody, OTHER)) {
            phone.signIn(someone)
            assertEquals(emptyList<String>(), phone.ids() + phone.ids(Shelf.DELETED))
            assertEquals(OpenResult.NotFound, phone.puzzles.open(mine))
        }
        phone.isOnline = true
        wait()
        assertTrue(account.puzzles.isEmpty())
        assertEquals(1, phone.database.rows().size)
        phone.signIn(ME)
        assertEquals(listOf(mine), phone.ids())
        arrives(mine, "CAT")
        assertEquals("me", account.puzzles[mine]?.owner)
    }

    @Test
    fun changesNothingForAMakerWithoutTheFeature_untilItIsOnForThem() = inWorld {
        val phone = phone(WITHOUT_FEATURE)
        val id = phone.create("CAT")
        wait()
        assertTrue(account.puzzles.isEmpty())
        for (someone in listOf(WITHOUT_FEATURE, nobody)) {
            phone.signIn(someone)
            assertEquals(id, phone.listed().single().id)
            assertFalse(phone.listed().single().canSaveToAccount)
        }
        phone.signIn(ME)
        assertTrue(phone.listed().single().canSaveToAccount)
        wait()
        assertTrue(account.puzzles.isEmpty())
    }

    @Test
    fun aCopyOfAPuzzleBelongsToWhoeverThePuzzleDoes_INVS10() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        for (someone in listOf(WITHOUT_FEATURE, OTHER)) {
            phone.signIn(someone)
            val copy = phone.create("CAT", copyOf = id)
            assertEquals("me", phone.database.rows().single { it.id == copy }.account?.owner)
        }
        assertEquals(emptyList<String>(), phone.ids())
    }

    @Test
    fun whenTheFeatureGoes_newPuzzlesStayHere_andTheOnesThereStillSave() = inWorld {
        val phone = phone()
        val old = phone.create("CAT")
        arrives(old, "CAT")
        phone.signIn(WITHOUT_FEATURE)
        val fresh = phone.create("CAT")
        phone.write(old, "DOG")
        arrives(old, "DOG")
        assertNull(row(fresh))
        assertEquals(setOf(old, fresh), phone.ids().toSet())
        assertFalse(phone.listed().any { it.canSaveToAccount })
    }

    // MARK: deleting a puzzle that is in the account

    @Test
    fun deletesItThereAndOnTheOtherDevices_andBringsItBackEverywhere() = inWorld {
        val laptop = phone()
        val phone = phone()
        val id = laptop.create("CAT")
        arrives(id, "CAT")
        phone.row(id)
        laptop.isOnline = false
        laptop.puzzles.remove(id)
        assertEquals(emptyList<String>(), laptop.ids())
        laptop.isOnline = true
        laptop.puzzles.moment(Moment.ONLINE)
        until("deleted") { isInTrash(id) }
        phone.puzzles.moment(Moment.LOOK)
        wait()
        assertEquals(emptyList<String>(), phone.ids())
        assertEquals(listOf(id), phone.ids(Shelf.DELETED))

        phone.puzzles.restore(id)
        until("restored") { !isInTrash(id) }
        laptop.puzzles.moment(Moment.LOOK)
        wait()
        assertEquals(listOf(id), laptop.ids())
    }

    @Test
    fun deletesAndRestoresOneThatIsOnlyInTheAccount() = inWorld {
        val phone = phone()
        val id = phone().create("CAT")
        arrives(id, "CAT")
        phone.puzzles.moment(Moment.LOOK)
        wait()
        phone.puzzles.remove(id)
        assertEquals(emptyList<String>(), phone.ids())
        assertEquals(listOf(id), phone.ids(Shelf.DELETED))
        phone.puzzles.restore(id)
        assertEquals(listOf(id), phone.ids())
        phone.isOnline = false
        fails<AccountUnreachable> { phone.puzzles.remove(id) }
    }

    @Test
    fun aPuzzleWithWorkTheAccountLacksIsNotDeletedHereWithIt_INVS6() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        arrives(id, "CAT")
        phone.isOnline = false
        phone.write(id, "DOG")
        account.change(id) { it.copy(deletedAt = now) }
        phone.isOnline = true
        phone.puzzles.moment(Moment.ONLINE)
        wait()
        assertEquals(listOf(id), phone.ids())
        assertEquals("DOG", phone.row(id))
    }

    @Test
    fun aFullAccountThatTakesOnePuzzleNoMore_stillGetsTheOthers_INVS6() = inWorld {
        val phone = phone()
        val typedIn = phone.create("CAT")
        val trashed = phone.create("CAT")
        arrives(typedIn, "CAT")
        arrives(trashed, "CAT")
        phone.puzzles.remove(trashed)
        until("deleted") { isInTrash(trashed) }
        account.refusal = Refusal.TOO_MANY
        phone.isOnline = false
        phone.puzzles.restore(trashed)
        phone.write(typedIn, "DOG")
        wait()
        // The last saved goes first, and it is the one that is refused.
        phone.write(trashed, "PIG")
        phone.isOnline = true
        phone.puzzles.moment(Moment.ONLINE)
        arrives(typedIn, "DOG")
        assertTrue(isInTrash(trashed))
        account.refusal = null
        phone.puzzles.moment(Moment.ONLINE)
        until("restored") { !isInTrash(trashed) }
        phone.puzzles.moment(Moment.TICK)
        arrives(trashed, "PIG")
    }

    @Test
    fun saysTheAccountIsFull_whenThatIsWhyAPuzzleThereCannotBeRestored() = inWorld {
        val phone = phone()
        val id = phone().create("CAT")
        arrives(id, "CAT")
        phone.puzzles.remove(id)
        account.refusal = Refusal.TOO_MANY
        fails<AccountFull> { phone.puzzles.restore(id) }
    }

    @Test
    fun tellsADeletedPuzzleFromOneThereIsNot_whereverItIs_andToItsMakerAlone_INVS10() = inWorld {
        val laptop = phone()
        val phone = phone()
        val id = laptop.create("CAT")
        arrives(id, "CAT")
        for (device in listOf(laptop, phone)) assertFalse(device.puzzles.isDeleted(id))
        laptop.puzzles.remove(id)
        until("deleted") { isInTrash(id) }
        // The phone has never had it, and has not read the list.
        for (device in listOf(laptop, phone)) {
            assertEquals(OpenResult.NotFound, device.puzzles.open(id))
            assertTrue(device.puzzles.isDeleted(id))
            assertFalse(device.puzzles.isDeleted("nowhere"))
        }
        phone.isOnline = false
        fails<AccountUnreachable> { phone.puzzles.isDeleted(id) }
        for (someone in listOf(nobody, OTHER)) {
            laptop.signIn(someone)
            assertFalse(laptop.puzzles.isDeleted(id))
        }
    }

    // MARK: a puzzle the account refuses

    @Test
    fun isSentOnce_andAgainOnlyWhenItHasChanged() = inWorld {
        account.refusal = Refusal.TOO_LARGE
        val phone = phone()
        val id = phone.create("CAT")
        for (moment in Moment.entries) {
            wait()
            phone.puzzles.moment(moment)
        }
        wait()
        assertEquals(listOf(id), account.offered)
        phone.write(id, "DOG")
        wait()
        assertEquals(listOf(id, id), account.offered)
    }

    @Test
    fun goesToAnAccountThatWasFull_onceAPuzzleThereIsDeleted_hereOrElsewhere_INVS6() = inWorld {
        val phone = phone()
        val kept = listOf(phone.create("CAT"), phone.create("CAT"))
        until("two") { account.puzzles.size == 2 }
        // Reads the account's list, so that a shorter one is news.
        phone.puzzles.moment(Moment.LOOK)
        wait()
        account.refusal = Refusal.TOO_MANY
        val id = phone.create("CAT")
        fun offers() = account.offered.count { it == id }
        wait()
        assertEquals(1, offers())
        phone.puzzles.remove(kept[0])
        wait()
        assertEquals(2, offers())
        phone.puzzles.moment(Moment.LOOK)
        wait()
        account.change(kept[1]) { it.copy(deletedAt = now) }
        account.refusal = null
        phone.puzzles.moment(Moment.LOOK)
        arrives(id, "CAT")
    }

    @Test
    fun isSentWhenItsMakerAsksForItToBeSavedToTheirAccount() = inWorld {
        account.refusal = Refusal.TOO_LARGE
        val phone = phone(nobody)
        val id = phone.create("CAT")
        phone.signIn(ME)
        for (times in 1..2) {
            phone.puzzles.saveToAccount(id)
            wait()
            assertEquals(times, account.offered.size)
        }
    }

    // MARK: an account that is deleted

    @Test
    fun anAccountThatIsDeletedIsNotGivenItsPuzzlesBack() = inWorld {
        val phone = phone()
        val edited = phone.create("CAT")
        val trashed = phone.create("CAT")
        val still = phone.create("CAT")
        until("three") { account.puzzles.size == 3 }
        phone.puzzles.remove(trashed)
        until("deleted") { isInTrash(trashed) }
        account.puzzles.clear() // on another device
        phone.write(edited, "DOG")
        phone.puzzles.restore(trashed)
        for (moment in listOf(Moment.LOOK, Moment.ONLINE)) {
            phone.puzzles.moment(moment)
            wait()
        }
        assertTrue(account.puzzles.isEmpty())
        // They are all still here, and those that asked are in no account.
        assertEquals("DOG", phone.row(edited))
        val listed = phone.listed()
        assertEquals(setOf(edited, trashed, still), listed.map { it.id }.toSet())
        for (puzzle in listed.filter { it.id != still }) {
            assertTrue(puzzle.canSaveToAccount)
            assertTrue(puzzle.isGoneFromAccount)
        }
        phone.puzzles.saveToAccount(edited)
        arrives(edited, "DOG")
        assertEquals(1, account.puzzles.size)
    }

    @Test
    fun hearsNothingMoreFromThisPhone_fromTheMomentItSignsOut_INVS10() = inWorld {
        val phone = phone()
        val ids = listOf(phone.create("CAT"), phone.create("CAT"))
        until("two") { account.puzzles.size == 2 }
        wait()
        // A round is at its first puzzle, with another to go, when it happens.
        phone.hold()
        for (id in ids) phone.write(id, "DOG")
        until("a call") { phone.held!!.isNotEmpty() }
        phone.signIn(nobody)
        phone.letGo()
        phone.puzzles.moment(Moment.ONLINE)
        wait()
        assertEquals(0, phone.held?.size)
    }

    /** Deleting is asked for by the round itself, and not by a puzzle's own syncing. */
    @Test
    fun hearsOfNoMoreDeletions_fromTheMomentItSignsOut_INVS10() = inWorld {
        val phone = phone()
        val ids = listOf(phone.create("CAT"), phone.create("CAT"))
        until("two") { account.puzzles.size == 2 }
        phone.isOnline = false
        for (id in ids) phone.puzzles.remove(id)
        wait()
        phone.isOnline = true
        // A round is at the first of them, with another to go, when it happens.
        phone.hold()
        phone.puzzles.moment(Moment.TICK)
        until("a call") { phone.held!!.isNotEmpty() }
        phone.signIn(nobody)
        phone.letGo()
        wait()
        assertEquals(0, phone.held?.size)
        assertEquals(1, ids.count { isInTrash(it) }, "the one that was on its way")
    }

    @Test
    fun hearsNothingMoreWhenTheSignOutComesWhileItsListIsBeingRead_INVS10() = inWorld {
        val phone = phone()
        phone.isOnline = false
        phone.create("CAT")
        wait()
        phone.isOnline = true
        phone.hold()
        phone.puzzles.moment(Moment.LOOK)
        until("both lists") { phone.held?.size == 2 }
        phone.signIn(nobody)
        phone.letGo()
        wait()
        assertEquals(0, phone.held?.size)
        assertTrue(account.puzzles.isEmpty())
    }

    @Test
    fun aPuzzleIsNotOpenedTwice_theFirstPageCloses() = inWorld {
        val phone = phone()
        val id = phone.create("...")
        val first = phone.page(id)
        first.run(letter(0, "C"))
        val second = phone.page(id)
        assertEquals("C..", second.row)
        assertTrue(first.isClosed)
        assertNotNull(second.sync)
    }
}
