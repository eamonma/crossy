package crossy.ui.crews

import crossy.protocol.Crew
import crossy.protocol.CrewLink
import crossy.protocol.CrewNotice
import crossy.protocol.CrewToken
import crossy.protocol.JoinedInvitation
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import crossy.ui.plan.PlanCardPlace
import crossy.ui.plan.standing
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// A crew that is left is gone from the screen at once, and the server hears of it when the time to undo it
// has passed, or sooner when the app may not be there later (design/crews/ARCHITECTURE.md section 8). Twin
// of the web's leaving.test.ts and keeping.test.tsx.

@OptIn(ExperimentalCoroutinesApi::class)
class CrewLeavingsTests {
    private val server = CrewsStandIn()
    private val sun = Sample.crew("sun")
    private val duo = Sample.crew("duo", "Lunch minis")
    private val link = CrewLink("https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA")

    private fun TestScope.open(vararg crews: Crew = arrayOf(sun, duo)): CrewsModel {
        server.crewList = CrewsAnswer.Got(crews.toList())
        val model = CrewsModel(server, backgroundScope, announce = { spoken += it })
        model.stand(CrewsScreen.Home)
        model.account("priya", listOf("crews"))
        model.inFront(true)
        runCurrent()
        return model
    }

    private val spoken = ArrayList<String>()

    private val CrewsModel.names: List<String> get() = known.map { it.crewId }
    private val CrewsModel.lines: List<String> get() = left.map { it.called }
    private fun told() = server.calls("leave")

    @Test
    fun `a crew that is left is hidden at once, and the server hears of it after eight seconds`() = runTest {
        val model = open()
        model.leave(sun, link)
        assertEquals(listOf("duo"), model.names)
        assertNull(model.crew("sun"))
        assertEquals(listOf("Sunday crew"), model.lines)
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), told())
        advanceTimeBy(2)
        assertEquals(listOf("leave sun"), told())
        assertEquals(emptyList<String>(), model.lines)
        assertEquals(listOf("duo"), model.names)
    }

    @Test
    fun `it is said on the crew's picture, whose space stays until the page is moved`() = runTest {
        val model = open()
        assertEquals(PlanCardPlace.Invitations.CLEAR, model.standing)
        model.leave(sun, link)
        assertEquals(Copy.crews.said.left(crew = "Sunday crew"), model.said(PIN))
        assertEquals(PlanCardPlace.Invitations.CLEAR, model.standing, "nothing stands over the plan's card")
        advanceTimeBy(8_001)
        assertNull(model.said(PIN))
        assertTrue(model.places.isKept(PIN))
        model.places.pageMoved()
        assertFalse(model.places.isKept(PIN))
    }

    @Test
    fun `Undo sends nothing, ever, and a screen reader hears so`() = runTest {
        val model = open()
        model.leave(sun, link)
        advanceTimeBy(5_000)
        model.places.press(PIN)
        assertEquals(listOf("sun", "duo"), model.names)
        assertEquals(emptyList<String>(), model.lines)
        assertEquals(Copy.crews.said.stayed(crew = "Sunday crew"), spoken.last())
        assertTrue(model.places.said.isEmpty())
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), told())
    }

    @Test
    fun `the time waits while the message is held, and starts again when it is let go`() = runTest {
        val model = open()
        model.leave(sun, link)
        advanceTimeBy(7_000)
        model.places.hold(PIN, true, Places.Hold.FINGER)
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), told())
        model.places.hold(PIN, false, Places.Hold.FINGER)
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), told())
        advanceTimeBy(2)
        assertEquals(listOf("leave sun"), told())
    }

    @Test
    fun `a message swiped away leaves nothing to undo`() = runTest {
        val model = open()
        model.leave(sun, link)
        model.places.finish(PIN)
        runCurrent()
        assertEquals(listOf("leave sun"), told())
        model.places.press(PIN)
        assertEquals(listOf("duo"), model.names)
        assertNull(model.said(PIN))
    }

    @Test
    fun `each crew has a message and a time of its own`() = runTest {
        val model = open()
        model.leave(sun, link)
        advanceTimeBy(3_000)
        model.leave(duo, null)
        assertEquals(listOf("Sunday crew", "Lunch minis"), model.lines)
        assertEquals(emptyList<String>(), model.names)
        advanceTimeBy(5_001)
        assertEquals(listOf("leave sun"), told())
        advanceTimeBy(3_000)
        assertEquals(listOf("leave sun", "leave duo"), told())
    }

    // MARK: Sent at once

    @Test
    fun `behind another app the server hears at once, and once`() = runTest {
        val model = open()
        model.leave(sun, link)
        model.inFront(false)
        // On its way before the app can be stopped.
        assertEquals(listOf("leave sun"), told())
        advanceTimeBy(60_000)
        model.inFront(true)
        runCurrent()
        assertEquals(1, told().size)
        assertEquals(emptyList<String>(), model.lines)
    }

    @Test
    fun `the server hears before another crew is joined or made`() = runTest {
        val held = CompletableDeferred<Unit>()
        server.beforeLeft = { held.await() }
        val model = open()
        model.leave(sun, link)
        val joined = async { model.port.joinCrew(CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzB")!!) }
        runCurrent()
        assertEquals(emptyList<String>(), server.calls("joinCrew"))
        held.complete(Unit)
        joined.await()
        model.leave(duo, link)
        model.keepNewCrew()
        assertEquals(
            listOf("leave sun", "joinCrew", "leave duo", "make alone"),
            server.calls().filter { call -> listOf("leave", "join", "make").any(call::startsWith) },
        )
    }

    @Test
    fun `the server hears before a question from another crew is answered, and not before a puzzle is joined`() = runTest {
        server.list = Sample.list(
            waiting = listOf(Sample.waiting(Sample.puzzle("p", Sample.brief("duo"))), Sample.waiting(Sample.question("q", Sample.brief("tea")))),
        )
        val model = open()
        model.leave(sun, link)
        model.join("p")
        assertEquals(emptyList<String>(), told())
        server.joined = CrewsAnswer.Got(JoinedInvitation.IntoCrew("tea"))
        model.join("q")
        assertEquals(listOf("join p", "leave sun", "join q"), server.calls().filter { it.startsWith("leave") || it.startsWith("join") })
    }

    // MARK: Undo without the button

    @Test
    fun `opening the crew's page or its link is Undo, and nothing else's is`() = runTest {
        val model = open()
        model.leave(sun, link)
        model.comesBack("duo")
        model.comesBackBy(CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzB")!!)
        assertEquals(listOf("duo"), model.names)
        model.comesBack("sun")
        assertEquals(listOf("sun", "duo"), model.names)
        assertNull(model.said(PIN))
        model.leave(sun, link)
        model.comesBackBy(CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!)
        assertEquals(listOf("sun", "duo"), model.names)
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), told())
    }

    // MARK: What the server says

    @Test
    fun `a refusal brings the crew back, and says so`() = runTest {
        val model = open()
        server.leaves = offline
        model.leave(sun, link)
        advanceTimeBy(8_001)
        assertEquals(listOf("sun", "duo"), model.names)
        assertEquals(Copy.crews.error.notLeft(crew = "Sunday crew"), model.said(PIN))
    }

    @Test
    fun `a refusal that came while the app was behind another is said on coming back`() = runTest {
        val model = open()
        server.leaves = offline
        model.leave(sun, link)
        model.inFront(false)
        advanceTimeBy(60_000)
        assertNull(model.said(PIN))
        model.inFront(true)
        assertEquals(Copy.crews.error.notLeft(crew = "Sunday crew"), model.said(PIN))
    }

    @Test
    fun `a list read before the server knew does not bring the crew back, and one read since is right`() = runTest {
        val model = open()
        val held = CompletableDeferred<Unit>()
        server.beforeCrews = { held.await() }
        val early = async { model.reload() }
        runCurrent()
        model.leave(sun, link)
        model.places.finish(PIN)
        runCurrent()
        held.complete(Unit)
        early.await()
        assertEquals(listOf("duo"), model.names)
        // Joined again, on another phone.
        model.reload()
        assertEquals(listOf("sun", "duo"), model.names)
    }

    @Test
    fun `an app that starts again waits for what the last one was still telling the server`() = runTest {
        val held = CompletableDeferred<Unit>()
        val farewells = CoroutineScope(backgroundScope.coroutineContext + SupervisorJob())
        fun model() = CrewsModel(server, backgroundScope, farewells = farewells)
        server.beforeLeft = { held.await() }
        server.crewList = CrewsAnswer.Got(listOf(sun, duo))
        val turned = model()
        turned.account("priya", listOf("crews"))
        runCurrent()
        turned.leave(sun, link)
        turned.inFront(true)
        turned.inFront(false)
        val next = model()
        next.account("priya", listOf("crews"))
        runCurrent()
        assertEquals(CrewsModel.Crews.Loading, next.crews)
        server.crewList = CrewsAnswer.Got(listOf(duo))
        held.complete(Unit)
        runCurrent()
        assertEquals(listOf("duo"), next.names)
    }

    // MARK: Whose crews

    @Test
    fun `nothing is sent for whoever signs in next, and nothing hidden from them`() = runTest {
        val model = open()
        model.leave(sun, link)
        model.forget()
        model.account("theo", listOf("crews"))
        runCurrent()
        assertEquals(listOf("sun", "duo"), model.names)
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), told())
    }

    /** Deleting an account leaves its crews. A request after it would bring some of the account back. */
    @Test
    fun `nothing is sent for an account that is being deleted, unless the deletion came to nothing`() = runTest {
        val model = open()
        model.leave(sun, link)
        val failed = runCatching {
            model.whileDeleting {
                advanceTimeBy(8_001)
                assertEquals(emptyList<String>(), told())
                error("offline")
            }
        }
        assertTrue(failed.isFailure)
        assertEquals(listOf("sun", "duo"), model.names)
        model.leave(sun, link)
        advanceTimeBy(8_001)
        assertEquals(listOf("leave sun"), told())
    }

    /** What this phone keeps of air hockey is each person's own, and goes with their account. */
    @Test
    fun `air hockey belongs to whoever is signed in, and a deleted account has none of it left`() = runTest {
        val model = open()
        model.hockey.find()
        model.forget()
        assertFalse(model.hockey.hasFound)
        model.account("theo", listOf("crews"))
        assertFalse(model.hockey.hasFound)
        model.account("priya", listOf("crews"))
        assertTrue(model.hockey.hasFound)
        runCatching { model.whileDeleting { error("offline") } }
        assertTrue(model.hockey.hasFound)
        model.whileDeleting { }
        model.forget()
        model.account("priya", listOf("crews"))
        assertFalse(model.hockey.hasFound)
    }

    // MARK: What a crew that is left says no more

    @Test
    fun `its invitations go with it, and Undo brings them back`() = runTest {
        server.list = Sample.list(
            waiting = listOf(Sample.waiting(Sample.puzzle("p", Sample.brief("sun"))), Sample.waiting(Sample.puzzle("d", Sample.brief("duo")))),
            notices = listOf(CrewNotice.Quiet(Sample.brief("sun"))),
        )
        val model = open()
        fun drawn() = model.placement?.band?.groups.orEmpty().flatMap { it.cards }.map { it.id }.toSet()
        assertEquals(setOf("p", "d"), drawn())
        model.leave(sun, link)
        assertEquals(setOf("d"), drawn())
        assertEquals(1, model.waiting)
        assertTrue(model.notices.isEmpty())
        model.places.press(PIN)
        runCurrent()
        assertEquals(setOf("p", "d"), drawn())
        // Once the server knows, a list that failed to be read again cannot bring them back.
        model.leave(sun, link)
        server.listFails = CrewsFailure.Why.Offline
        model.places.finish(PIN)
        runCurrent()
        server.crewList = CrewsAnswer.Got(listOf(duo))
        model.reload()
        assertEquals(setOf("d"), drawn())
    }

    @Test
    fun `a new crew that was made and left is not what New crew's page shows next`() = runTest {
        val model = open()
        server.made = CrewsAnswer.Got(Sample.crew("made", null, listOf(Sample.priya)))
        model.keepNewCrew()
        assertEquals("made", model.idNow(NEW_CREW))
        model.leave(model.theNewCrew, null)
        assertEquals(NEW_CREW, model.idNow(NEW_CREW))
        assertEquals(Copy.crews.new, model.left.single().called)
    }

    private companion object {
        val PIN = Place.Crew("sun")
    }
}
