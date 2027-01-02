package crossy.studio.account

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What the list says stands between a puzzle and its maker's account, and that it says nothing when nothing does. */
class WaitsTests {
    private suspend fun TestPhone.waits(id: String): Waits? = listed().single { it.id == id }.waits
    private fun TestWorld.wait() = pass(1000)

    @Test
    fun aPuzzleOnItsWaySaysSo_andNothingOnceTheAccountHasIt() = inWorld {
        val phone = phone()
        phone.hold()
        val id = phone.create("CAT")
        wait()
        assertEquals(Waits.SENDING, phone.waits(id))
        until("it is there") {
            phone.letGo()
            row(id) == "CAT"
        }
        phone.letGo()
        wait()
        assertNull(phone.waits(id))
    }

    /** The list asks when it is told, and not by itself: what it was last told has to be how things are. */
    @Test
    fun theListIsToldOnceTheAccountHasAPuzzle_openOrClosed() = inWorld {
        val phone = phone()
        var hasAll = false
        phone.puzzles.changed.add { hasAll = phone.database.rows().all { it.account?.saved == it.revision } }
        val id = phone.create("...")
        val page = phone.page(id)
        TestEditor(page)
        page.run(letter(0, "C"))
        arrives(id, "C..")
        pass(5_000)
        assertTrue(hasAll, "open")
        page.run(letter(1, "A"))
        page.close()
        arrives(id, "CA.")
        pass(5_000)
        assertTrue(hasAll, "closed")
        assertNull(phone.waits(id))
    }

    @Test
    fun withNoNetworkItWaits_andOnceBackItIsSent() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        arrives(id, "CAT")
        phone.isOnline = false
        phone.write(id, "DOG")
        wait()
        assertEquals(Waits.OFFLINE, phone.waits(id))
        assertEquals(NoAnswer.Offline(), phone.puzzles.unanswered)
        phone.isOnline = true
        phone.puzzles.moment(Moment.ONLINE)
        arrives(id, "DOG")
        wait()
        assertNull(phone.waits(id))
        assertNull(phone.puzzles.unanswered)
    }

    /** INV-11: the sign-in is not taken, and it is still the same maker's list, with their work in it. */
    @Test
    fun whenTheSignInIsNotTaken_thePuzzleWaitsForOne_andTheListStaysItsMakers_INV11() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        arrives(id, "CAT")
        phone.refusal = NoAnswer.NotSignedIn
        phone.write(id, "DOG")
        wait()
        assertEquals(Waits.SIGN_IN, phone.waits(id))
        phone.refusal = null
        phone.puzzles.moment(Moment.LOOK)
        arrives(id, "DOG")
        wait()
        assertNull(phone.waits(id))
    }

    @Test
    fun saysWhyAnAccountDoesNotTakeIt() = inWorld {
        val phone = phone()
        for ((why, waits) in listOf(Refusal.TOO_MANY to Waits.TOO_MANY, Refusal.TOO_LARGE to Waits.TOO_LARGE, Refusal.OTHER to Waits.REFUSED)) {
            account.refusal = why
            val id = phone.create("CAT")
            wait()
            assertEquals(waits, phone.waits(id))
        }
    }

    @Test
    fun aPuzzleAnotherDeviceDeleted_thatHasWorkHere_saysSo_INVS6() = inWorld {
        val phone = phone()
        val id = phone.create("CAT")
        arrives(id, "CAT")
        account.change(id) { it.copy(deletedAt = now) }
        phone.write(id, "DOG")
        wait()
        assertEquals(Waits.DELETED, phone.waits(id))
    }

    /** Nobody's puzzle has no account to wait for, and one that is gone from there is not on its way back. */
    @Test
    fun onlyAPuzzleThatGoesToTheAccountWaits() = inWorld {
        val phone = phone(MakerSession.NOBODY)
        val nobodys = phone.create("CAT")
        phone.signIn(ME)
        val mine = phone.create("DOG")
        arrives(mine, "DOG")
        account.puzzles.clear()
        phone.write(mine, "COW")
        wait()
        assertNull(phone.waits(nobodys))
        assertNull(phone.waits(mine))
    }

    /** What was said of one maker's account is not said of the next one's (INV-S10). */
    @Test
    fun anotherMakerStartsAfresh_INVS10() = inWorld {
        val phone = phone()
        phone.isOnline = false
        phone.create("CAT")
        wait()
        assertEquals(NoAnswer.Offline(), phone.puzzles.unanswered)
        phone.hold()
        phone.signIn(OTHER)
        breathe()
        assertNull(phone.puzzles.unanswered)
    }
}
