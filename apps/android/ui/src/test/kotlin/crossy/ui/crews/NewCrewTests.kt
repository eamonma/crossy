package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.CrewLink
import crossy.protocol.CrewPage
import crossy.ui.copy.Copy
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// A new crew is made once there is something in it to keep: a name, its link, or a puzzle
// (design/crews/ARCHITECTURE.md section 8). Twin of the web's keeping.test.tsx. The puzzle Slop makes for
// one is SlopModelsTests'.

@OptIn(ExperimentalCoroutinesApi::class)
class NewCrewTests {
    private val server = CrewsStandIn()
    private val link = "https://crossy.party/crew/a"
    private val made = Sample.crew("made", name = null, people = listOf(Sample.maya))

    private fun TestScope.crews(vararg known: Crew): CrewsModel {
        server.crewList = CrewsAnswer.Got(known.toList())
        server.made = CrewsAnswer.Got(made)
        server.page = CrewsAnswer.Got(CrewPage(made, CrewLink(link), emptyList(), null))
        val crews = CrewsModel(server, backgroundScope)
        crews.account("maya", listOf("crews"), name = "Maya Lindqvist", avatarUrl = "a.png")
        runCurrent()
        return crews
    }

    private fun page(crews: CrewsModel) = CrewPageModel(NEW_CREW, crews)
    private fun sent() = server.calls().filter { call -> listOf("crews", "crew ", "invitations").none(call::startsWith) }

    @Test
    fun `a new crew is a page with the reader alone, and going back leaves nothing anywhere`() = runTest {
        val crews = crews()
        val went = ArrayList<CrewDestination>()
        crews.onGo = { went += it }
        crews.newCrew()
        assertEquals(listOf<CrewDestination>(CrewDestination.CrewPage(NEW_CREW)), went)
        val page = page(crews)
        page.reload()
        assertEquals(CrewPageModel.Load.READY, page.load)
        assertEquals(Copy.crews.new, page.name)
        val you = page.crew!!.people.single()
        assertEquals(listOf("maya", "Maya Lindqvist", "a.png"), listOf(you.userId, you.name, you.avatarUrl))
        assertFalse(page.isMade)
        assertEquals(emptyList<String>(), sent())
        assertEquals(emptyList<String>(), server.calls("crew "))
        assertEquals(emptyList<Crew>(), crews.known)
    }

    @Test
    fun `asking for the link makes the crew, once, and the page is that crew's from then on`() = runTest {
        val crews = crews()
        val page = page(crews)
        val asked = listOf(async { page.linkToShare() }, async { page.linkToShare() }).map { it.await() }
        assertEquals(listOf(link, link), asked)
        assertEquals(link, page.linkToShare())
        assertEquals(listOf("make alone"), sent())
        assertTrue(page.isMade)
        assertEquals("made", page.crewId)
        server.crewList = CrewsAnswer.Got(listOf(made))
        runCurrent()
        // Going back to the page New crew opened finds the crew it became.
        assertEquals("made", page(crews).crewId)
        // And another New crew is another.
        crews.newCrew()
        assertFalse(page(crews).isMade)
    }

    @Test
    fun `a saved name makes the crew under that name, and no name keeps nothing`() = runTest {
        val crews = crews()
        val page = page(crews)
        page.rename("  ")
        assertEquals(emptyList<String>(), sent())
        page.rename(" Book club ")
        assertEquals(listOf("make Book club"), sent())
        assertTrue(page.isMade)
    }

    @Test
    fun `a name saved while the link was on its way is given to the same crew`() = runTest {
        val crews = crews()
        val page = page(crews)
        val share = launch { page.linkToShare() }
        val name = launch { crews.keepNewCrew("Book club") }
        share.join()
        name.join()
        assertEquals(listOf("make alone", "name Book club"), sent())
    }

    @Test
    fun `why there is no crew is said, and another press can make one`() = runTest {
        val crews = crews()
        val page = page(crews)
        server.made = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_LIMIT))
        assertNull(page.linkToShare())
        assertEquals(Copy.crews.error.limit, crews.message?.text)
        assertFalse(page.isMade)
        assertFalse(page.isBusy)
        server.made = CrewsAnswer.Got(made)
        assertEquals(link, page.linkToShare())
        assertNull(crews.message?.text)
    }

    @Test
    fun `a link that could not be read is said, and the next press asks for it again`() = runTest {
        val crews = crews()
        val page = page(crews)
        server.page = offline
        assertNull(page.linkToShare())
        assertEquals(Copy.common.errors.network, crews.message?.text)
        // The crew is there all the same.
        assertTrue(page.isMade)
        server.page = CrewsAnswer.Got(CrewPage(made, CrewLink(link), emptyList(), null))
        assertEquals(link, page.linkToShare())
        assertEquals(listOf("make alone"), sent())
    }

    @Test
    fun `whoever goes back before the server has answered finds the crew on Rooms`() = runTest {
        val crews = crews()
        val held = CompletableDeferred<Unit>()
        server.beforeMade = { held.await() }
        val page = page(crews)
        val press = launch { page.linkToShare() }
        runCurrent()
        // The page has gone, and its press with it.
        press.cancel()
        server.crewList = CrewsAnswer.Got(listOf(made))
        held.complete(Unit)
        runCurrent()
        assertEquals(listOf("made"), crews.known.map { it.crewId })
    }

    // MARK: With a puzzle

    @Test
    fun `a game started with the new crew makes the crew, and a second try is for the same one`() = runTest {
        val crews = crews(Sample.crew("a"))
        val next = NextGame(NEW_CREW)
        assertTrue(crews().hasChoice(next))
        val game = NewGameModel("p", crews, next)
        val first = game.choices.first()
        assertEquals(NewGameModel.Whom.OfCrew(NEW_CREW), first.whom)
        assertEquals(Copy.crews.new, first.title)
        assertNull(game.line)
        assertEquals(emptyList<String>(), sent())
        server.started = offline
        assertNull(game.start(first.whom))
        assertEquals(Copy.common.errors.network, game.problem)
        assertEquals(listOf("make alone", "start p made"), sent())
        server.started = CrewsAnswer.Got("game")
        assertEquals(NewGameModel.Whom.OfCrew("made"), game.choices.first().whom)
        assertEquals("game", game.start(game.choices.first().whom))
        assertEquals(listOf("make alone", "start p made", "start p made"), sent())
    }

    @Test
    fun `no crew, no game, and why`() = runTest {
        val crews = crews()
        server.made = failed(CrewsFailure.Why.NotOpen)
        val game = NewGameModel("p", crews, NextGame(NEW_CREW))
        assertNull(game.start(NewGameModel.Whom.OfCrew(NEW_CREW)))
        assertEquals(Copy.crews.error.notYet, game.problem)
        assertNull(game.starting)
        assertEquals(listOf("make alone"), sent())
    }

    @Test
    fun `nothing of a new crew is left for whoever signs in next`() = runTest {
        val crews = crews()
        page(crews).linkToShare()
        crews.forget()
        crews.account("theo", listOf("crews"), name = "Theo")
        assertFalse(page(crews).isMade)
        assertEquals(listOf("theo"), page(crews).crew!!.people.map { it.userId })
    }
}
