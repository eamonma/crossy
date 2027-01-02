package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

// What a finish offers its people. Which crew they are is vectors/crews/nearest.json; this holds the offer
// to it. Twin of iOS FinishOfferModelTests and the web's FinishOffer.

@OptIn(ExperimentalCoroutinesApi::class)
class FinishOfferModelTests {
    private val server = CrewsStandIn()
    private lateinit var crews: CrewsModel

    @BeforeEach
    fun setUp() = EnglishCopy.install()

    private fun seat(id: String, role: Role = Role.SOLVER, slot: Int = 0) =
        NextGame.Person(id, id.replaceFirstChar { it.uppercaseChar() }, avatarUrl = null, slot = slot, role = role)

    private fun room(vararg people: NextGame.Person, crew: CrewBrief? = null) =
        FinishedRoom("g", "2026-12-22T19:58:00.000Z", "Tuesday Mini", people.toList(), CrewRoom(crew?.let { RoomCrew(it, canRemovePuzzle = false) }))

    private suspend fun TestScope.open(vararg list: Crew): FinishOfferModel {
        server.crewList = CrewsAnswer.Got(list.toList())
        crews = CrewsModel(server, backgroundScope)
        crews.account("maya", listOf("crews"))
        crews.reload()
        return FinishOfferModel(crews)
    }

    private val duo = Sample.crew("duo", "Duo", listOf(Sample.maya, Sample.theo))
    private val five = Sample.crew(
        "five", "Five", listOf(Sample.maya, Sample.theo) + listOf("Priya", "June", "Lena").map { Sample.person(it.lowercase(), it) },
    )

    @Test
    fun `people of no crew are offered one`() = runTest {
        val model = open()
        val room = room(seat("maya"), seat("wes"), seat("dot"), seat("guest", Role.SPECTATOR))
        assertEquals(FinishOffer.Make, model.offer(room))
        assertEquals(CrewSaid(Copy.crews.finish.title(names = "Wes and Dot"), null), model.said(FinishOffer.Make, room))
        assertEquals(Copy.crews.finish.keep, model.mainTitle(FinishOffer.Make))
    }

    // Somebody with a crew knows what one is for. The form says so, and the record keeps its room.
    @Test
    fun `what a crew is for is said on the form, and only to somebody in none`() = runTest {
        val room = room(seat("maya"), seat("wes"))
        open()
        assertEquals(Copy.crews.finish.body, MakeCrewModel(room, crews).purpose)
        open(Sample.crew("other", people = listOf(Sample.maya, Sample.person("a", "A"))))
        assertNull(MakeCrewModel(room, crews).purpose)
    }

    @Test
    fun `before the crews are read nothing is offered`() = runTest {
        val crews = CrewsModel(server, backgroundScope)
        server.beforeCrews = { kotlinx.coroutines.awaitCancellation() }
        crews.account("maya", listOf("crews"))
        runCurrent()
        assertNull(FinishOfferModel(crews).offer(room(seat("maya"), seat("wes"))))
    }

    @Test
    fun `an account without crews is offered nothing`() = runTest {
        val crews = CrewsModel(server, backgroundScope)
        crews.account("maya", emptyList())
        assertNull(FinishOfferModel(crews).offer(room(seat("maya"), seat("wes"))))
    }

    @Test
    fun `somebody alone or watching is offered nothing`() = runTest {
        val model = open()
        assertNull(model.offer(room(seat("maya"))))
        assertNull(model.offer(room(seat("maya", Role.SPECTATOR), seat("wes"), seat("dot"))))
    }

    @Test
    fun `nearly a crew offers to add whoever is new, then the next puzzle`() = runTest {
        val model = open(duo)
        val room = room(seat("maya"), seat("theo"), seat("oskar"))
        val offer = model.offer(room) as FinishOffer.OfCrew
        assertEquals("duo", offer.crew.crewId)
        assertEquals(listOf("oskar"), offer.toAdd.map { it.userId })
        assertEquals("Add Oskar to Duo?", model.said(offer, room).title)
        assertEquals("Add Oskar", model.mainTitle(offer))

        server.made = CrewsAnswer.Got(
            Sample.crew("duo", "Duo", listOf(Sample.maya, Sample.theo, Sample.person("oskar", "Oskar", asked = true))),
        )
        model.add(offer, room)
        assertEquals(listOf("add duo oskar"), server.calls("add"))
        val after = model.offer(room) as FinishOffer.OfCrew
        assertEquals(emptyList<NextGame.Person>(), after.toAdd)
        assertEquals(
            CrewSaid(Copy.crews.finish.againWith(crew = "Duo"), Copy.crews.finish.invited(names = "Oskar")), model.said(after, room),
        )
        assertEquals(NextGame(crewId = "duo", after = null), model.next(after, room))
        // Adding somebody has already said whose the puzzle is.
        runCurrent()
        assertEquals(1, server.calls("add").size)
    }

    @Test
    fun `somebody the server would not ask is not offered again, and no reason is given`() = runTest {
        val model = open(duo)
        val room = room(seat("maya"), seat("theo"), seat("oskar"))
        server.made = CrewsAnswer.Got(duo)
        model.add(model.offer(room) as FinishOffer.OfCrew, room)
        assertEquals(Copy.crews.finish.notInvited(names = "Oskar"), model.problem)
        assertEquals(emptyList<NextGame.Person>(), (model.offer(room) as FinishOffer.OfCrew).toAdd)
    }

    @Test
    fun `exactly a crew makes the puzzle theirs on the way to the next`() = runTest {
        val model = open(duo)
        val room = room(seat("maya"), seat("theo"))
        val offer = model.offer(room)!!
        assertEquals(FinishOffer.OfCrew(duo.brief, emptyList(), makes = false), offer)
        assertEquals(NextGame(crewId = "duo", after = null), model.next(offer, room))
        runCurrent()
        assertEquals(listOf("add duo "), server.calls("add"))
    }

    @Test
    fun `in the crew's own room the puzzle is theirs already`() = runTest {
        val model = open(duo)
        val room = room(seat("maya"), seat("theo"), crew = duo.brief)
        model.next(model.offer(room)!!, room)
        runCurrent()
        assertEquals(emptyList<String>(), server.calls("add"))
    }

    @Test
    fun `with somebody of the crew missing, the next game remembers who was here`() = runTest {
        val model = open(Sample.crew("sun"))
        val room = room(seat("maya"), seat("theo"))
        assertEquals(NextGame("sun", NextGame.Finished("g", room.people, "Tuesday Mini")), model.next(model.offer(room)!!, room))
    }

    @Test
    fun `two of a crew of five are offered that crew, and then one of their own`() = runTest {
        val model = open(five)
        val pair = room(seat("maya"), seat("theo"))
        val offer = model.offer(pair)!!
        assertEquals(FinishOffer.OfCrew(five.brief, emptyList(), makes = true), offer)
        assertEquals("Solve another puzzle with Five?", model.said(offer, pair).title)
        // New game has these people to choose as well.
        assertEquals(NextGame("five", NextGame.Finished("g", pair.people, "Tuesday Mini")), model.next(offer, pair))

        val form = MakeCrewModel(pair, crews)
        assertEquals(Copy.crews.finish.name.same(crew = "Five"), form.line)
        assertTrue(form.canMake)
    }

    @Test
    fun `in the crew's own room those who were there are not offered a new crew`() = runTest {
        val model = open(five)
        val theirs = room(seat("maya"), seat("theo"), crew = five.brief)
        assertEquals(FinishOffer.OfCrew(five.brief, emptyList(), makes = false), model.offer(theirs))
    }

    @Test
    fun `somebody who has already asked the reader is not asked back`() = runTest {
        server.list = Sample.list(
            waiting = listOf(Sample.waiting(Sample.question("q", by = crossy.protocol.Invitation.Asker("wes", "Wes", inCrew = true)))),
        )
        val model = open()
        crews.stand(CrewsScreen.Home)
        crews.inFront(true)
        runCurrent()
        assertNull(model.offer(room(seat("maya"), seat("wes"), seat("dot"))))
    }

    @Test
    fun `an invitation that follows this finish stands before any offer`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p", from = "g"))))
        val model = open(duo)
        val room = room(seat("maya"), seat("theo"))
        crews.stand(CrewsScreen.Room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish("g", "duo", room.completedAt, playing = false))
        runCurrent()
        val offer = model.offer(room) as FinishOffer.OfInvitation
        assertEquals("p", offer.row.id)
        assertNull(model.mainTitle(offer))
    }

    // Making a crew

    @Test
    fun `the form leaves people out, and never the reader`() = runTest {
        open()
        val form = MakeCrewModel(room(seat("maya"), seat("theo"), seat("wes")), crews)
        assertEquals("Theo and Wes", form.unnamed)
        form.toggle("wes")
        form.toggle("maya")
        assertEquals(listOf("maya", "theo"), form.staying.map { it.userId })
        form.name = "  Tuesday people "
        server.made = CrewsAnswer.Got(Sample.crew("new", "Tuesday people", listOf(Sample.maya, Sample.theo)))
        assertEquals(MakeCrewModel.Made.OfCrew("new"), form.make())
        assertEquals(listOf("make theo"), server.calls("make"))
        assertEquals("Tuesday people", server.lastMade?.name)
        form.toggle("theo")
        assertFalse(form.canMake)
    }

    @Test
    fun `exactly a crew the reader has cannot be made again`() = runTest {
        open(duo)
        val form = MakeCrewModel(room(seat("maya"), seat("theo"), seat("wes")), crews)
        assertEquals(Copy.crews.finish.name.near(crew = "Duo"), form.line)
        assertTrue(form.canMake)
        form.toggle("wes")
        assertEquals(Copy.crews.finish.name.same(crew = "Duo"), form.line)
        assertFalse(form.canMake)
    }

    @Test
    fun `two people press at one finish, and the second is told an invitation is coming`() = runTest {
        val model = open()
        val form = MakeCrewModel(room(seat("maya"), seat("theo")), crews)
        server.made = CrewsAnswer.Failed(CrewsFailure(CrewsFailure.Why.Code(APIErrorCode.CREW_KEPT), crewId = "x"))
        assertEquals(MakeCrewModel.Made.Kept, form.make())
        model.say(CrewsFailure(APIErrorCode.CREW_KEPT))
        assertEquals(Copy.crews.finish.name.kept, model.problem)
    }
}
