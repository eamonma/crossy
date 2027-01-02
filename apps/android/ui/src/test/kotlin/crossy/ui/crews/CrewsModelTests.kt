package crossy.ui.crews

import crossy.crews.InvitationToast
import crossy.protocol.APIErrorCode
import crossy.protocol.CrewNotice
import crossy.protocol.CrewSolve
import crossy.protocol.EndedInvitation
import crossy.protocol.JoinedGame
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.PassedInvitation
import crossy.protocol.Role
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// What an answer does before the server has heard it, and what the model tells placeInvitations. Where
// each thing shows is vectors/crews/placement.json; when the list is asked for is InvitationTimingTests.
// Twin of iOS CrewsModelTests and the web's invitationStore.test.ts.

@OptIn(ExperimentalCoroutinesApi::class)
class CrewsModelTests {
    private val server = CrewsStandIn()
    private val shelf = CrewsShelf.InMemory()

    // 2026-12-22T20:00:00Z
    private var clock = 1_797_969_600_000

    /** The timing asks again for as long as somebody is looking, so the model lives in the background. */
    private fun TestScope.model(stands: (Long) -> Long = { it }) =
        CrewsModel(server, backgroundScope, shelf, now = { clock }, stands = stands)

    private fun TestScope.open(screen: CrewsScreen = CrewsScreen.Home, features: List<String> = listOf("crews")): CrewsModel {
        val model = model()
        model.stand(screen)
        model.account("priya", features)
        model.inFront(true)
        runCurrent()
        return model
    }

    private val CrewsModel.drawn: List<String> get() = placement?.band?.groups.orEmpty().flatMap { it.cards }.map { it.id }

    private fun puzzles() = CrewsScreen.Elsewhere("puzzles", covered = false)
    private fun waits(vararg ids: String) = Sample.list(waiting = ids.map { Sample.waiting(Sample.puzzle(it)) })

    // MARK: Reading the crews

    @Test
    fun `whoever waits for a read has the crews when it is over, though a newer read overtook it`() = runTest {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("duo")))
        val first = CompletableDeferred<Unit>()
        val second = CompletableDeferred<Unit>()
        server.beforeCrews = { nth -> if (nth == 1) first.await() else second.await() }
        val model = model()
        model.account("priya", listOf("crews"))
        runCurrent()
        val overtaken = async { model.reload(); model.known.map { it.crewId } }
        runCurrent()
        first.complete(Unit)
        runCurrent()
        assertFalse(overtaken.isCompleted)
        assertEquals(CrewsModel.Crews.Loading, model.crews)
        second.complete(Unit)
        assertEquals(listOf("duo"), overtaken.await())
        assertEquals(2, server.calls("crews").size)
    }

    @Test
    fun `one read that fails takes nothing off the screen`() = runTest {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        val model = open()
        server.crewList = offline
        model.reload()
        assertEquals(listOf("sun"), model.known.map { it.crewId })
    }

    // MARK: Dark

    @Test
    fun `without the feature nothing is asked and nothing is drawn, PROTOCOL 12d`() = runTest {
        server.list = waits("p1")
        val model = open(features = listOf("studio"))
        model.stand(puzzles())
        model.stand(CrewsScreen.Home)
        model.inFront(false)
        model.inFront(true)
        model.online()
        model.reload()
        runCurrent()
        assertEquals(emptyList<String>(), server.calls())
        assertFalse(model.isOn)
        assertNull(model.placement)
    }

    @Test
    fun `signed out, nothing of the account is left`() = runTest {
        server.list = waits("p1")
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        val model = open()
        assertEquals(listOf("p1"), model.drawn)
        model.forget()
        assertNull(model.placement)
        assertNull(model.home)
        assertEquals(emptyMap<String, CrewInvitation>(), model.rows)
        assertEquals(CrewsModel.Crews.Loading, model.crews)
        assertEquals(0, model.waiting)
    }

    @Test
    fun `an answer for the account before never lands on the next`() = runTest {
        val held = CompletableDeferred<Unit>()
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        server.beforeCrews = { held.await() }
        val model = open()
        model.forget()
        held.complete(Unit)
        runCurrent()
        assertEquals(CrewsModel.Crews.Loading, model.crews)
    }

    // MARK: Rooms

    @Test
    fun `a card that is drawn is marked seen once, so no banner follows`() = runTest {
        server.list = waits("p1")
        val model = open()
        assertEquals(listOf("p1"), model.drawn)
        model.online()
        runCurrent()
        assertEquals(listOf("mark p1 aside"), server.calls("mark"))
        model.stand(puzzles())
        assertNull(model.placement?.toast)
        assertEquals(1, model.waiting)
    }

    @Test
    fun `an invitation that comes on another page is a banner, and its cross puts it aside`() = runTest {
        val model = open(puzzles())
        server.list = waits("p1")
        model.online()
        runCurrent()
        val toast = model.placement?.toast
        assertEquals(InvitationToast.One("p1"), toast)
        model.putAside(listOf("p1"))
        assertNull(model.placement?.toast)
        assertEquals(1, model.waiting)
        runCurrent()
        assertEquals(listOf("mark p1 aside"), server.calls("mark"))
    }

    @Test
    fun `a card is held back under a hand, and comes in once the page is still`() = runTest {
        val model = open()
        model.pressed()
        clock += 200
        server.list = waits("p1")
        model.online()
        runCurrent()
        assertEquals(emptyList<String>(), model.drawn)
        assertEquals(1, model.waiting)
        assertEquals(emptyList<String>(), server.calls("mark"))
        clock += 1000
        advanceTimeBy(1_001)
        assertEquals(listOf("p1"), model.drawn)
    }

    @Test
    fun `a card that said it was over stays until Done`() = runTest {
        val over = EndedInvitation(Sample.puzzle("e1"), EndedInvitation.End.Solved(CrewSolve(60.0, listOf("maya"), 0)))
        server.list = Sample.list(ended = listOf(over))
        val model = open()
        assertEquals(listOf("mark e1 told"), server.calls("mark"))
        server.list = Sample.list()
        model.online()
        runCurrent()
        assertEquals(listOf("e1"), model.drawn)
        model.clear("e1")
        assertEquals(emptyList<String>(), model.drawn)
    }

    @Test
    fun `the card for somebody in no crew, once closed, stays closed for the account`() = runTest {
        val model = open()
        assertFalse(model.hidesCard)
        model.hideCard()
        val next = model()
        next.account("priya", listOf("crews"))
        assertTrue(next.hidesCard)
        next.account("theo", listOf("crews"))
        assertFalse(next.hidesCard)
    }

    @Test
    fun `the next start holds the place of as many crews as last time`() = runTest {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("a"), Sample.crew("b")))
        open()
        val next = model()
        next.account("priya", listOf("crews"))
        assertEquals(2, next.blanks)
        next.account("priya", emptyList())
        assertNull(next.blanks)
        val after = model()
        after.account("priya", listOf("crews"))
        assertNull(after.blanks)
    }

    // MARK: Answers

    @Test
    fun `what can be undone stands for as long as its reader needs`() = runTest {
        server.list = waits("p1")
        val model = model(stands = { it * 10 })
        model.stand(CrewsScreen.Home)
        model.account("priya", listOf("crews"))
        model.inFront(true)
        runCurrent()
        model.notNow("p1")
        advanceTimeBy(79_999)
        assertNotNull(model.said(Place.Invitation("p1")))
        advanceTimeBy(2)
        assertNull(model.said(Place.Invitation("p1")))
    }

    @Test
    fun `Not now has an Undo and eight seconds for each invitation, on its own card`() = runTest {
        server.list = waits("p1", "p2")
        val model = open()
        model.notNow("p1")
        advanceTimeBy(5_000)
        model.notNow("p2")
        model.say("Done")
        assertEquals(setOf(Place.Invitation("p1"), Place.Invitation("p2"), Place.Heading), model.places.said.keys)
        advanceTimeBy(3_001)
        assertNull(model.said(Place.Invitation("p1")))
        assertTrue(model.places.isKept(Place.Invitation("p1")), "nothing on the page moves for its going")
        assertEquals(true, model.places.said[Place.Invitation("p2")]?.hasUndo)
        advanceTimeBy(5_000)
        assertTrue(model.places.said.isEmpty())
    }

    @Test
    fun `the time runs wherever the person goes, and ends with the app behind another`() = runTest {
        server.list = waits("p1")
        val model = open()
        model.notNow("p1")
        model.stand(puzzles())
        advanceTimeBy(7_000)
        model.stand(CrewsScreen.Home)
        assertNotNull(model.said(Place.Invitation("p1")))
        model.say("Added") {}
        model.inFront(false)
        // There is nothing to send for either, so both are there for whoever comes straight back.
        assertEquals(2, model.places.said.size)
    }

    @Test
    fun `Not now moves the invitation below the rooms at once, and Undo brings it back`() = runTest {
        server.list = waits("p1")
        val model = open()
        server.list = Sample.list(passed = listOf(PassedInvitation(Sample.puzzle("p1"), keptUntil = null)))
        val press = launch { model.notNow("p1") }
        runCurrent()
        press.join()
        assertEquals(emptyList<String>(), model.drawn)
        assertEquals(listOf("p1"), model.placement?.passed)
        assertEquals(Copy.crews.said.passed, model.said(Place.Invitation("p1")))
        // Undo comes back under the hand that pressed it.
        model.pressed()
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p1"), toast = false)))
        model.places.press(Place.Invitation("p1"))
        runCurrent()
        assertEquals(listOf("p1"), model.drawn)
        assertTrue(model.places.said.isEmpty())
        assertEquals(listOf("mark p1 passed", "mark p1 waiting"), server.calls("mark").takeLast(2))
    }

    @Test
    fun `a question answered Not now is kept for thirty days`() {
        val list = Sample.list(waiting = listOf(Sample.waiting(Sample.question("q")))).passing("q", clock)
        assertEquals("2027-01-21T20:00:00Z", list.passed.single().keptUntil)
        assertTrue(list.waiting.isEmpty())
        val puzzle = waits("p").passing("p", clock)
        assertNull(puzzle.passed.single().keptUntil)
    }

    @Test
    fun `joining a puzzle goes to its room, and clears the card`() = runTest {
        server.list = waits("p1")
        server.joined = CrewsAnswer.Got(JoinedInvitation.Game(JoinedGame("g-p1", Role.SOLVER)))
        val model = open()
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        server.list = Sample.list()
        assertEquals(CrewDestination.Room("g-p1"), model.join("p1"))
        assertEquals(listOf<CrewDestination>(CrewDestination.Room("g-p1")), went)
        // Rooms keeps the card while the room comes up over it, and has let it go once they are back.
        assertEquals(1, model.home?.band?.groups?.size)
        model.stand(CrewsScreen.Room("g-p1"))
        runCurrent()
        model.stand(CrewsScreen.Home)
        assertNull(model.home?.band)
        assertTrue(model.busy.isEmpty())
    }

    @Test
    fun `a second press while the first is out does nothing`() = runTest {
        server.list = waits("p1")
        val model = open()
        val first = launch { model.join("p1") }
        runCurrent()
        // Out: the answer takes a few turns. The press is over once runCurrent has let them all go by.
        first.join()
        server.joined = CrewsAnswer.Got(JoinedInvitation.Game(JoinedGame("g-p1", Role.SOLVER)))
        val both = listOf(async { model.join("p1") }, async { model.join("p1") }).map { it.await() }
        assertEquals(1, both.filterNotNull().size)
    }

    @Test
    fun `joining a crew goes to its page, with the crew already read`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.question("q"))))
        server.joined = CrewsAnswer.Got(JoinedInvitation.IntoCrew("sun"))
        val model = open()
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        server.list = Sample.list()
        assertEquals(CrewDestination.CrewPage("sun"), model.join("q"))
        assertNotNull(model.crew("sun"))
        assertTrue(model.drawn.isEmpty())
    }

    @Test
    fun `an invitation to a puzzle still being made leads to its waiting room, PROTOCOL 12e`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.wait("i"))))
        val model = open()
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        assertEquals(1, model.waiting)
        assertEquals(Copy.crews.page.joinPuzzle, model.rows.getValue("i").joinTitle)
        server.joined = CrewsAnswer.Got(JoinedInvitation.WaitingRoom("w-i"))
        assertEquals(CrewDestination.WaitingRoom("w-i"), model.join("i"))
        assertEquals(listOf<CrewDestination>(CrewDestination.WaitingRoom("w-i")), went)
    }

    @Test
    fun `an invitation to a puzzle being made is the same invitation once the puzzle has landed`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.wait("i"))))
        val model = open()
        assertEquals(listOf("i"), model.drawn)
        server.list = waits("i")
        model.online()
        runCurrent()
        assertEquals(listOf("i"), model.drawn)
    }

    @Test
    fun `a puzzle that ended under the press says how, and goes nowhere`() = runTest {
        server.list = waits("p1")
        server.joined = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.INVITATION_ENDED, how = "solved"))
        val model = open()
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        assertNull(model.join("p1"))
        assertEquals(Copy.crews.error.puzzleSolved, model.said(Place.Invitation("p1")))
        assertTrue(went.isEmpty())
    }

    @Test
    fun `removed from the room by its host is about the room, not the crew`() = runTest {
        server.joined = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.DENIED))
        val model = open()
        model.join("p1")
        assertEquals(Copy.common.removedByHost, model.said(Place.Invitation("p1")))
    }

    @Test
    fun `a notice goes once it is answered, and Keep showing turns the invitations back on`() = runTest {
        server.list = Sample.list(notices = listOf(CrewNotice.Quiet(Sample.brief())))
        val model = open()
        val notice = model.notices.single()
        server.list = Sample.list()
        model.answer(notice, keepShowing = true)
        assertTrue(model.notices.isEmpty())
        assertEquals(listOf("me sun on"), server.calls("me"))
    }

    @Test
    fun `an answer that was not heard puts the card back as it was, and the card says why`() = runTest {
        server.list = waits("p1")
        val model = open()
        server.marks = offline
        server.listFails = CrewsFailure.Why.Offline
        model.notNow("p1")
        assertEquals(listOf("p1"), model.drawn)
        assertEquals(Copy.common.errors.network, model.said(Place.Invitation("p1")))
        assertEquals(false, model.places.said[Place.Invitation("p1")]?.hasUndo)
    }

    @Test
    fun `into a crew's puzzle from Rooms, whoever has a seat goes straight in`() = runTest {
        val model = open()
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        model.enter(Sample.on(inRoom = true), "sun")
        assertTrue(server.calls("joinPuzzle").isEmpty())
        model.enter(Sample.on(), "sun")
        assertEquals(listOf<CrewDestination>(CrewDestination.Room("g"), CrewDestination.Room("game")), went)
        server.started = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.GAME_ENDED, how = "closed"))
        model.enter(Sample.on(), "sun")
        assertEquals(Copy.crews.error.puzzleClosed, model.said(Place.Crew("sun")))
        assertEquals(2, went.size)
    }

    @Test
    fun `into a puzzle being made from Rooms, whoever is in the waiting room goes straight in, PROTOCOL 12e`() = runTest {
        val model = open()
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        model.enter(Sample.making(inRoom = true), "sun")
        assertTrue(server.calls("joinMaking").isEmpty())
        server.making = CrewsAnswer.Got(JoinedSlop.WaitingRoom("w"))
        model.enter(Sample.making(), "sun")
        // The puzzle landed since the crews were read.
        server.making = CrewsAnswer.Got(JoinedSlop.Game("g"))
        model.enter(Sample.making(), "sun")
        assertEquals(listOf(CrewDestination.WaitingRoom("w"), CrewDestination.WaitingRoom("w"), CrewDestination.Room("g")), went)
        server.making = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.SLOP_OVER, how = "neverMade"))
        val read = server.calls("crews").size
        model.enter(Sample.making(), "sun")
        assertEquals(Copy.crews.error.neverMade, model.said(Place.Crew("sun")))
        assertEquals(3, went.size)
        assertEquals(read + 1, server.calls("crews").size)
    }

    /** Somebody the feature is off for joins by a link: they are in a crew now, so they have crews. */
    @Test
    fun `joining by a link turns crews on`() = runTest {
        val model = open(features = emptyList())
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("sun")))
        model.joinedByLink("priya")
        assertTrue(model.isOn)
        assertEquals(listOf("sun"), model.known.map { it.crewId })
    }

    // MARK: Places

    @Test
    fun `a board has the count alone, and a finish shows its own`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p1", from = "g"))))
        val model = open(CrewsScreen.Room("g"))
        assertEquals(1, model.waiting)
        assertNull(model.placement?.card)
        val at = "2026-12-22T19:58:00.000Z"
        model.finish(CrewsFinish("g", crewId = null, completedAt = at, playing = true))
        assertNull(model.placement?.card)
        assertEquals(0, model.waiting)
        model.finish(CrewsFinish("g", crewId = null, completedAt = at, playing = false))
        assertEquals("p1", model.placement?.card)
        // Another room is a board again.
        model.stand(CrewsScreen.Room("other"))
        assertNull(model.placement?.card)
    }

    @Test
    fun `under a sheet nothing comes in, and the page is the same page after`() = runTest {
        val model = open(CrewsScreen.Elsewhere("puzzles", covered = true))
        server.list = waits("p1")
        model.online()
        runCurrent()
        assertNull(model.placement?.toast)
        model.stand(puzzles())
        assertEquals(InvitationToast.One("p1"), model.placement?.toast)
    }

    // MARK: Notifications

    @Test
    fun `a crew, or an invitation to somebody in none, is a reason for notifications, until they have answered`() = runTest {
        server.crewList = CrewsAnswer.Got(emptyList())
        val model = open()
        assertNull(model.notificationReason)

        server.list = waits("a")
        model.online()
        runCurrent()
        assertEquals(NotificationReason.Invited, model.notificationReason)

        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("duo")))
        model.reload()
        assertEquals("duo", (model.notificationReason as NotificationReason.InCrew).crew.crewId)

        model.answerNotifications()
        assertNull(model.notificationReason)
        // Nor the next time the app is opened, but another account on this phone is asked.
        assertNull(open().notificationReason)
        val other = model()
        other.account("theo", listOf("crews"))
        runCurrent()
        assertNotNull(other.notificationReason)
    }

    @Test
    fun `leaving a game that goes on is a reason too, crews or none, and there is one answer to both`() = runTest {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("duo")))
        val model = open()
        model.leftGame()
        assertEquals(NotificationReason.LeftGame, model.notificationReason)
        model.answerNotifications()
        assertNull(model.notificationReason)
        model.leftGame()
        assertNull(model.notificationReason)

        val other = model()
        other.account("theo", emptyList())
        assertNull(other.notificationReason)
        other.leftGame()
        assertEquals(NotificationReason.LeftGame, other.notificationReason)
        // Whoever signs in next has left nothing.
        other.account("ada", emptyList())
        assertNull(other.notificationReason)
    }

    @Test
    fun `joining from a notification goes where it leads, for somebody not known to have crews`() = runTest {
        server.joined = CrewsAnswer.Got(JoinedInvitation.Game(JoinedGame("g-1", Role.SOLVER)))
        val model = open(features = emptyList())
        val went = ArrayList<CrewDestination>()
        model.onGo = { went += it }
        model.join("a", fromNotification = true)
        assertEquals(listOf<CrewDestination>(CrewDestination.Room("g-1")), went)
        assertTrue(model.isOn)
    }

    @Test
    fun `one that is over says so on Rooms`() = runTest {
        server.joined = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.INVITATION_ENDED, "solved", null))
        val model = open(puzzles())
        var shown = 0
        model.onShowInvitations = { shown += 1 }
        assertNull(model.join("a", fromNotification = true))
        assertEquals(1, shown)
        assertNotNull(model.said())
        // From its own button it is said on it, where the person is.
        model.join("a")
        assertEquals(1, shown)
        assertNotNull(model.said(Place.Invitation("a")))
    }

    @Test
    fun `a question opened from its notification stands on Rooms, or says what became of it`() = runTest {
        val model = open(puzzles())
        var shown = 0
        model.onShowInvitations = { shown += 1; model.stand(CrewsScreen.Home) }
        server.list = waits("a")
        model.open("a")
        runCurrent()
        assertEquals(1, shown)
        assertEquals(listOf("a"), model.drawn)
        assertNull(model.said())

        model.open("gone")
        assertEquals(Copy.crews.error.withdrawn, model.said())

        // They said Not now, and want to see it after all.
        server.list = Sample.list(passed = listOf(PassedInvitation(Sample.puzzle("b"), null)))
        model.open("b")
        runCurrent()
        assertEquals(1, server.calls("mark b waiting").size, server.calls().toString())
    }
}
