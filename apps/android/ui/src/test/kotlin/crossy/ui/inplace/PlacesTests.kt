// What is said where (Places.kt), the twin of iOS PlacesTests by name.

package crossy.ui.inplace

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PlacesTests {
    private val spoken = mutableListOf<String>()

    private fun TestScope.places(stands: (Long) -> Long = { it }) = Places(backgroundScope, stands) { spoken += it }

    private fun TestScope.pass(ms: Long) {
        advanceTimeBy(ms)
        runCurrent()
    }

    @Test
    fun threePressesAreThreeMessagesEachWithItsOwnUndo() = runTest {
        val places = places()
        val undone = mutableListOf<String>()
        for (room in listOf("a", "b", "c")) places.post("Dismissed $room", Place.Note(room), leavesRoom = true) { undone += room }
        assertEquals(3, places.said.size)
        places.press(Place.Note("b"))
        assertEquals(listOf("b"), undone)
        assertEquals(setOf(Place.Note("a"), Place.Note("c")), places.said.keys)
        assertFalse(places.isKept(Place.Note("b")), "what Undo brings back stands there again, so nothing keeps its room")
        assertEquals(3, spoken.size)
    }

    @Test
    fun aMessageEndsAtItsOwnTimeAndThenWhatItCouldUndoIsDone() = runTest {
        val places = places()
        val gone = mutableListOf<String>()
        places.post("One", Place.Note("a"), leavesRoom = true, gone = { gone += "a" }) {}
        places.post("Two", Place.Crew("b"), isFailure = true, gone = { gone += "b" })
        pass(5_000)
        assertEquals(listOf("b"), gone)
        assertNotNull(places.said[Place.Note("a")])
        pass(3_000)
        assertEquals(listOf("b", "a"), gone)
        assertTrue(places.said.isEmpty())
    }

    /** Nothing on the page moves for a message, or for its going. */
    @Test
    fun theRoomOfAThingThatIsGoneIsKeptUntilThePageMoves() = runTest {
        val places = places()
        places.post("Dismissed", Place.Note("a"), leavesRoom = true) {}
        places.post("Not joined", Place.Invitation("i"), isFailure = true)
        assertTrue(places.isKept(Place.Note("a")))
        pass(8_000)
        assertTrue(places.isKept(Place.Note("a")))
        assertFalse(places.isKept(Place.Invitation("i")), "the invitation itself is there again")
        places.pageMoved()
        assertFalse(places.isKept(Place.Note("a")))
    }

    @Test
    fun movingThePageTakesNoMessageAway() = runTest {
        val places = places()
        places.post("Dismissed", Place.Note("a"), leavesRoom = true) {}
        places.pageMoved()
        assertNotNull(places.said[Place.Note("a")])
        assertTrue(places.isKept(Place.Note("a")))
    }

    @Test
    fun aNewerMessageInAPlaceEndsTheOneBefore() = runTest {
        val places = places()
        val told = mutableListOf<String>()
        places.post("One", gone = {
            told += "gone"
            // Whoever is told sees what stands now.
            assertEquals("Two", places.said[Place.Heading]?.text)
        }) { told += "undo" }
        places.post("Two")
        assertEquals(listOf("gone"), told)
        places.press(Place.Heading)
        assertEquals(listOf("gone"), told, "the newer one has nothing to undo")
    }

    @Test
    fun aFingerOrTheFocusStopsTheTimeAndItStartsAgain() = runTest {
        val places = places()
        val note = Place.Note("a")
        places.post("One", note) {}
        pass(1_000)
        places.hold(note, true, Places.Hold.FINGER)
        places.hold(note, true, Places.Hold.FOCUS)
        places.hold(note, false, Places.Hold.FINGER)
        pass(8_000)
        assertNotNull(places.said[note], "the focus is still on the message")
        places.hold(note, false, Places.Hold.FOCUS)
        pass(7_999)
        assertNotNull(places.said[note], "its whole time again")
        pass(1)
        assertNull(places.said[note])
    }

    /** Leaving a crew keeps its own time, and says so. */
    @Test
    fun aMessageWithATimeOfItsOwnersStandsUntilItsOwnerEndsIt() = runTest {
        val places = places()
        val crew = Place.Crew("a")
        val held = mutableListOf<Boolean>()
        places.post("Left", crew, time = Places.Time.Owners { held += it }, leavesRoom = true) {}
        pass(600_000)
        assertNotNull(places.said[crew])
        places.hold(crew, true, Places.Hold.FINGER)
        places.hold(crew, false, Places.Hold.FINGER)
        assertEquals(listOf(true, false), held)
        places.finish(crew)
        assertTrue(places.isKept(crew))
    }

    /** Android's own setting for how long a message with something to press stands. */
    @Test
    fun whoeverNeedsLongerToPressHasLonger_andWordsAloneStandAsLongAsAnybodys() = runTest {
        val places = places(stands = { it * 4 })
        places.post("Dismissed", Place.Note("a")) {}
        places.post("Copied")
        pass(3_000)
        assertNull(places.said[Place.Heading])
        pass(28_999)
        assertNotNull(places.said[Place.Note("a")])
        pass(1)
        assertNull(places.said[Place.Note("a")])
    }

    // MARK: The heading

    @Test
    fun aRoomSaysTheNewestOfItsOwnAndOfWhatHasNoPlace() = runTest {
        val places = places()
        places.post("Copied", Place.Room("g"), time = Places.Time.Millis(1_600))
        assertEquals("Copied", places.heading("g")?.second?.text)
        assertNull(places.heading(null), "a page says nothing of a room's own")
        assertNull(places.heading("h"), "nor does another room")
        places.post("Added")
        assertEquals("Added", places.heading("g")?.second?.text)
        assertEquals(Place.Heading, places.heading(null)?.first)
    }

    @Test
    fun whatWasPressedHasGone_soTheHeadingSaysIt() = runTest {
        val places = places()
        var gone = 0
        places.post("Never made", Place.Making("w"), isFailure = true, gone = { gone += 1 })
        places.moveToHeading(Place.Making("w"))
        assertNull(places.said[Place.Making("w")])
        assertEquals("Never made", places.said[Place.Heading]?.text)
        assertEquals(1, spoken.size, "it was heard already")
        pass(5_000)
        assertNull(places.said[Place.Heading])
        assertEquals(1, gone)
    }

    @Test
    fun anotherPressEndsAFailure_andNoOtherMessage() = runTest {
        val places = places()
        places.post("Failed", isFailure = true)
        places.again(Place.Heading)
        assertNull(places.said[Place.Heading])
        places.post("Added") {}
        places.again(Place.Heading)
        assertNotNull(places.said[Place.Heading])
    }

    /** Whoever cannot see Undo has no time to press it, and it is there again after. */
    @Test
    fun aCrewAboutToBeInvited_waitsUnderANewerMessage_andIsThereAfter() = runTest {
        val places = places()
        val held = mutableListOf<Boolean>()
        places.post("Inviting", Place.Inviting("g"), time = Places.Time.Owners { held += it }) {}
        assertEquals(emptyList<Any>(), held)
        places.post("Copied", Place.Room("g"))
        assertEquals("Copied", places.heading("g")?.second?.text)
        places.post("Copied again", Place.Room("g"))
        assertEquals(listOf(true), held)
        pass(3_000)
        assertEquals(listOf(true, false), held)
        assertEquals("Inviting", places.heading("g")?.second?.text)
        assertEquals(1, spoken.count { it == "Inviting" })
        places.post("Copied", Place.Room("h"))
        assertEquals(2, held.size, "another room's message is over nothing here")
    }

    @Test
    fun tooLateForUndo_andWithdrawnWithoutAWord() = runTest {
        val places = places()
        val told = mutableListOf<String>()
        places.post("Inviting", Place.Inviting("g"), gone = { told += "gone" }) { told += "undo" }
        places.tooLate(Place.Inviting("g"))
        places.press(Place.Inviting("g"))
        assertNotNull(places.said[Place.Inviting("g")])
        places.withdraw(Place.Inviting("g"))
        assertNull(places.said[Place.Inviting("g")])
        assertEquals(emptyList<Any>(), told)
    }

    /** An invite's link opened in a room or on a page: the person is not taken from it, and is shown the way. */
    @Test
    fun anInviteThatWaitsIsSaidWhereverThePersonIs_andItsButtonLeadsThere() = runTest {
        val places = places()
        var joined = 0
        places.lead("Your invite is waiting.", "Join a room", Place.HeldInvite, ms = 8_000) { joined += 1 }
        assertEquals("Join a room", places.heading("g")?.second?.way)
        assertEquals(Place.HeldInvite, places.heading(null)?.first)
        places.press(Place.HeldInvite)
        assertEquals(1, joined)
        assertNull(places.heading(null))
    }

    // MARK: The end

    @Test
    fun theAppGoingBehindAnotherEndsEveryUndo_andNothingElse() = runTest {
        val places = places()
        val gone = mutableListOf<String>()
        places.post("One", Place.Note("a"), gone = { gone += "a" }) {}
        places.post("Two", Place.Room("g"), gone = { gone += "g" }) {}
        places.post("Failed", isFailure = true)
        places.post("Left", Place.Crew("c"), time = Places.Time.Owners {}, gone = { gone += "c" }) {}
        places.appLeaves()
        assertEquals(setOf("a", "g"), gone.toSet())
        assertEquals(setOf(Place.Heading, Place.Crew("c")), places.said.keys, "whoever keeps the time themselves hears of it themselves")
    }

    @Test
    fun signingOutLeavesNothingAndWhatWasDoneIsDone() = runTest {
        val places = places()
        var gone = 0
        places.post("One", Place.Note("a"), leavesRoom = true, gone = { gone += 1 }) {}
        places.post("Two", gone = { gone += 1 })
        places.forget()
        assertEquals(2, gone)
        assertTrue(places.said.isEmpty())
        assertFalse(places.isKept(Place.Note("a")))
    }

    // MARK: The order of a page

    @Test
    fun aThingThatHasGoneKeepsWhereItStood() {
        val was = listOf("a", "b", "c", "d")
        assertEquals(was, Places.keeping(was, listOf("a", "c", "d")) { it == "b" })
        assertEquals(was, Places.keeping(was, listOf("c", "d")) { it != "x" })
        assertEquals(listOf("a", "c", "d"), Places.keeping(was, listOf("a", "c", "d")) { false })
        assertEquals(
            listOf("n", "d", "a", "b", "c"), Places.keeping(was, listOf("n", "d", "a", "c")) { it == "b" },
            "the page's own order counts, and the one that has gone stays after its neighbour",
        )
        assertEquals(listOf("a"), Places.keeping(emptyList<String>(), listOf("a")) { true })
    }
}
