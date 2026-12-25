package crossy.ui.crews

import crossy.protocol.Crew
import crossy.protocol.Role
import crossy.ui.copy.Copy
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Who a new game can be with, in what order, and what starting it does. Twin of iOS NewGameModelTests and
// the web's newGame/company.ts.

class NewGameModelTests {
    private val server = CrewsStandIn()

    private suspend fun TestScope.crews(list: List<Crew>, features: List<String> = listOf("crews")): CrewsModel {
        server.crewList = CrewsAnswer.Got(list)
        return CrewsModel(server, backgroundScope).also {
            it.account("maya", features)
            it.reload()
        }
    }

    private suspend fun TestScope.open(list: List<Crew>, next: NextGame? = null) = NewGameModel("p", crews(list), next)

    private fun seat(id: String, name: String, role: Role = Role.SOLVER) = NextGame.Person(id, name, null, 0, role)
    private fun after(vararg people: NextGame.Person) = NextGame(crewId = null, after = NextGame.Finished("g", people.toList()))

    @Test
    fun `the crew that was chosen is first, and the rest are as the server sends them`() = runTest {
        val model = open(listOf(Sample.crew("a", "A"), Sample.crew("b", "B"), Sample.crew("c", "C")), NextGame("b"))
        assertEquals(listOf("B", "A", "C"), model.choices.map { it.title })
        assertNull(model.line)
    }

    @Test
    fun `a crew the reader is not in is said`() = runTest {
        assertEquals(Copy.crews.newGame.missing, open(listOf(Sample.crew("a")), NextGame("gone")).line)
    }

    @Test
    fun `after a finish with people of no crew, everyone from that puzzle is first`() = runTest {
        val model = open(
            listOf(Sample.crew("a")),
            after(seat("maya", "Maya"), seat("wes", "Wes"), seat("dot", "Dot"), seat("g", "Guest", Role.SPECTATOR)),
        )
        assertEquals(NewGameModel.Whom.Same, model.choices.first().whom)
        assertEquals("Wes and Dot", model.choices.first().note)
        assertEquals(Copy.crews.newGame.sameLine, model.line)
    }

    @Test
    fun `after a finish with exactly a crew, that crew is first and nobody is offered twice`() = runTest {
        val model = open(
            listOf(Sample.crew("a", "A", listOf(Sample.maya)), Sample.crew("b", "B")),
            after(seat("maya", "Maya"), seat("theo", "Theo"), seat("priya", "Priya")),
        )
        assertEquals(listOf("B", "A"), model.choices.map { it.title })
        assertNull(model.line)
    }

    @Test
    fun `after a finish with nearly a crew, that crew is first and everyone follows`() = runTest {
        val model = open(
            listOf(Sample.crew("b", "B")),
            after(seat("maya", "Maya"), seat("theo", "Theo"), seat("priya", "Priya"), seat("wes", "Wes")),
        )
        assertEquals(listOf(NewGameModel.Whom.OfCrew("b"), NewGameModel.Whom.Same), model.choices.map { it.whom })
    }

    @Test
    fun `starting for a crew names the crew, and the link names nobody`() = runTest {
        val model = open(listOf(Sample.crew("a")))
        assertEquals("game", model.start(NewGameModel.Whom.OfCrew("a")))
        model.start(NewGameModel.Whom.Anyone)
        assertEquals(listOf("start p a", "start p anyone"), server.calls("start"))
    }

    @Test
    fun `starting with everyone makes the crew first, and another press does not make it again`() = runTest {
        val model = open(emptyList(), after(seat("maya", "Maya"), seat("wes", "Wes")))
        server.made = CrewsAnswer.Got(Sample.crew("new", null, listOf(Sample.maya, Sample.person("wes", "Wes", asked = true))))
        server.started = offline
        assertNull(model.start(NewGameModel.Whom.Same))
        assertEquals(Copy.common.errors.network, model.problem)
        assertEquals(listOf("make wes"), server.calls("make"))
        // The crew is there now, whatever became of the game, and is who the next press is for.
        assertEquals(listOf<NewGameModel.Whom>(NewGameModel.Whom.OfCrew("new")), model.choices.map { it.whom })
    }

    @Test
    fun `why something did not start is about the game`() = runTest {
        val model = open(listOf(Sample.crew("a")))
        server.started = failed(CrewsFailure.Why.Busy)
        model.start(NewGameModel.Whom.OfCrew("a"))
        assertEquals(Copy.crews.newGame.tooMany, model.problem)
        model.start(NewGameModel.Whom.Anyone)
        assertEquals(Copy.common.errors.rateLimited, model.problem)
    }

    @Test
    fun `a game is asked about only where there is somebody to choose`() = runTest {
        assertFalse(crews(emptyList()).hasChoice(null))
        assertTrue(crews(listOf(Sample.crew())).hasChoice(null))
        // Dark accounts start at once, as they always have, whatever the server would say.
        assertFalse(crews(listOf(Sample.crew()), features = emptyList()).hasChoice(null))
    }
}
