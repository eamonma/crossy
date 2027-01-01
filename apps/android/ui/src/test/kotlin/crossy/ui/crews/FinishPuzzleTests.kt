// A solved puzzle joining a crew at its finish and being taken out again (PROTOCOL.md section 12d, "Adding a puzzle",
// "Taking a puzzle out", "At a finish"). Which crews are offered is vectors/crews/offered.json; this holds what is
// offered at a finish, its presses, and what every way in says to it. The rows as drawn are in CrewRoomTests.

package crossy.ui.crews

import crossy.protocol.Crew
import crossy.protocol.PuzzleIn
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Place
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class FinishPuzzleTests {
    private val server = CrewsStandIn()
    private lateinit var crews: CrewsModel
    private val words get() = Copy.crews.finish.puzzle
    private val puzzle = "Tuesday Mini"

    private val wes = Sample.person("wes", "Wes Clarke", slot = 7)
    private val dot = Sample.person("dot", "Dot Moreau", slot = 9)
    private val sun = Sample.crew("sun", "Sunday crew", listOf(Sample.maya, Sample.theo, Sample.priya, wes, dot))
    private val duo = Sample.crew("duo", "Duo", listOf(Sample.maya, Sample.theo))
    private val unnamed = Sample.crew("plain", null, listOf(Sample.maya, Sample.theo, Sample.priya))

    @BeforeEach
    fun setUp() = EnglishCopy.install()

    private fun seat(id: String, role: Role = Role.SOLVER) = NextGame.Person(id, id.replaceFirstChar { it.uppercaseChar() }, avatarUrl = null, slot = 0, role = role)

    /** Everybody took their seat before the solve, unless [joinedAt] says otherwise. */
    private fun room(vararg ids: String, crew: RoomCrew? = null, joinedAt: Map<String, String> = emptyMap(), isOver: Boolean = true) = FinishedRoom(
        "g", "2026-12-22T19:58:00.000Z", puzzle, ids.map { seat(it) }, CrewRoom(crew, ids.associateWith { "2026-12-22T19:00:00.000Z" } + joinedAt, isOver),
    )

    private suspend fun TestScope.open(vararg list: Crew): FinishOfferModel {
        server.crewList = CrewsAnswer.Got(list.toList())
        crews = CrewsModel(server, backgroundScope)
        crews.account("maya", listOf("crews"))
        crews.reload()
        return FinishOfferModel(crews)
    }

    private fun has(crew: Crew, may: Boolean = true) = PuzzleIn.InCrew(RoomCrew(crew.brief, canRemovePuzzle = may))

    private fun added(crew: Crew, puzzleIn: PuzzleIn = has(crew)) {
        server.made = CrewsAnswer.Got(crew)
        server.puzzleIn = puzzleIn
    }

    private fun FinishOfferModel.toAdd(room: FinishedRoom) = (puzzleOffer(room) as PuzzleOffer.Add).crews

    // MARK: The question

    @Test
    fun `two of a crew of five are asked, and who was not there is known before the press`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo")
        assertEquals(PuzzleOffer.Add(listOf(PuzzleOffer.Place(sun.brief, listOf("priya", "wes", "dot")))), model.puzzleOffer(room))
        assertEquals(words.title(puzzle = puzzle, crew = "Sunday crew"), CrewWords.askToAdd(puzzle, sun.brief, "maya"))
        assertEquals(words.add(crew = "Sunday crew"), CrewWords.addTo(sun.brief, "maya"))
        assertTrue(model.asksOfPuzzle(room), "the filled button is its")
    }

    @Test
    fun `of more crews the fewest differences come first, and none is the main one`() = runTest {
        val model = open(sun, unnamed, duo)
        val room = room("maya", "theo")
        assertEquals(listOf("duo", "plain", "sun"), model.toAdd(room).map { it.crew.crewId })
        assertFalse(model.asksOfPuzzle(room))
    }

    @Test
    fun `a crew nobody named is said by its people, and its button says two and counts the rest`() {
        assertEquals(words.titleUnnamed(puzzle = puzzle, crew = "Theo Adeyemi and Priya Raman"), CrewWords.askToAdd(puzzle, unnamed.brief, "maya"))
        assertEquals(words.addUnnamed(crew = "Theo Adeyemi and Priya Raman"), CrewWords.addTo(unnamed.brief, "maya"))
        val many = Sample.crew("many", null, sun.people)
        assertEquals("Add puzzle to crew with Theo Adeyemi, Priya Raman, and 2 more", CrewWords.addTo(many.brief, "maya"))
        val alone = Sample.crew("alone", null, listOf(Sample.maya))
        assertEquals(words.joinedAlone(puzzle = puzzle), CrewWords.isIn(puzzle, alone.brief, "maya"))
        assertEquals(Copy.crews.confirm.removePuzzle.titleAlone(puzzle = puzzle), CrewWords.askToRemove(CrewPuzzle("g", puzzle), alone.brief, "maya").title)
    }

    @Test
    fun `an invitation to the next puzzle keeps the filled button`() = runTest {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p", from = "g"))))
        val model = open(duo)
        val room = room("maya", "theo")
        crews.stand(CrewsScreen.Room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish("g", "duo", room.completedAt, playing = false))
        runCurrent()
        assertEquals(listOf("duo"), model.toAdd(room).map { it.crew.crewId })
        assertFalse(model.asksOfPuzzle(room))
    }

    // MARK: What else a finish asks

    @Test
    fun `people who share a crew are not asked to make one, which stays their second choice`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo")
        val offer = model.offer(room)!!
        assertEquals(FinishOffer.OfCrew(sun.brief, emptyList(), makes = true), offer)
        assertEquals(Copy.crews.finish.againWith(crew = "Sunday crew"), model.said(offer, room).title)
        assertEquals("sun", model.next(offer, room).crewId)
        runCurrent()
        assertEquals(emptyList<String>(), server.calls("add"), "two of five are not the crew, so nothing joins by itself")
    }

    /** With people of no crew beside them they are not that crew, and still have one. */
    @Test
    fun `people who share a crew are not asked to make one with others beside them`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo", "oskar", "june")
        val offer = model.offer(room)!!
        assertEquals(FinishOffer.Again(makes = true), offer)
        assertEquals(Copy.crews.finish.again, model.said(offer, room).title)
        assertNull(model.next(offer, room).crewId)
    }

    @Test
    fun `whoever came after the solve cannot add the puzzle, and is not asked to make a crew either`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo", joinedAt = mapOf("maya" to "2026-12-22T20:30:00.000Z"))
        assertNull(model.puzzleOffer(room))
        assertEquals(FinishOffer.OfCrew(sun.brief, emptyList(), makes = true), model.offer(room))
    }

    @Test
    fun `until the crews are known nothing is asked, and after a failure nobody is asked to make one`() = runTest {
        server.crewList = offline
        crews = CrewsModel(server, backgroundScope)
        server.beforeCrews = { delay(1_000) }
        crews.account("maya", listOf("crews"))
        val model = FinishOfferModel(crews)
        runCurrent()
        val room = room("maya", "theo")
        assertNull(model.puzzleOffer(room))
        assertNull(model.offer(room))
        advanceTimeBy(1_100)
        assertNull(model.puzzleOffer(room))
        assertEquals(FinishOffer.Again(makes = false), model.offer(room))
    }

    // MARK: Adding, and Undo

    @Test
    fun `adding sends the puzzle alone, once however often it is pressed, and can be undone`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo")
        added(sun)
        repeat(3) { model.pressToAdd(sun.brief, room) }
        assertTrue(model.isMoving)
        runCurrent()
        assertEquals(listOf("add sun "), server.calls("add"))
        assertFalse(model.isMoving)
        assertEquals(PuzzleOffer.Added(RoomCrew(sun.brief, canRemovePuzzle = true)), model.puzzleOffer(room))
        assertNull(model.puzzleSaid)
        assertNull(crews.said(), "the row says it")
        // The crew has the puzzle now, so the next one is offered to that crew.
        assertEquals(Copy.crews.finish.againWith(crew = "Sunday crew"), model.said(model.offer(room)!!, room).title)
        assertFalse(model.asksOfPuzzle(room))
    }

    @Test
    fun `undo takes the puzzle out and asks again, and the next puzzle does not add it again`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo)
        model.addPuzzle(duo.brief, room)
        model.takePuzzleOut((model.puzzleOffer(room) as PuzzleOffer.Added).crew, room)
        assertEquals(listOf("takeOut g duo"), server.calls("takeOut"))
        assertEquals(listOf("duo"), model.toAdd(room).map { it.crew.crewId })
        assertEquals(Copy.crews.said.puzzleRemoved(puzzle = puzzle), model.puzzleSaid)
        assertEquals(NextGame("duo", null), model.next(model.offer(room)!!, room))
        runCurrent()
        assertEquals(1, server.calls("add").size)
        assertNull(crews.said())
    }

    @Test
    fun `an undo that failed is said and can be pressed again`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo)
        model.addPuzzle(duo.brief, room)
        server.takenOut = offline
        model.takePuzzleOut(RoomCrew(duo.brief, true), room)
        assertEquals(Copy.crews.error.removePuzzle(puzzle = puzzle), model.puzzleSaid)
        assertTrue(model.puzzleOffer(room) is PuzzleOffer.Added)
    }

    @Test
    fun `a failure is said and the question stands`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo")
        server.made = offline
        model.addPuzzle(sun.brief, room)
        assertEquals(words.failed(puzzle = puzzle, crew = "Sunday crew"), model.puzzleSaid)
        assertEquals(listOf("sun"), model.toAdd(room).map { it.crew.crewId })
    }

    // MARK: A lost race

    @Test
    fun `whoever was second is told which crew has the puzzle, if they are in it, PROTOCOL 12d`() = runTest {
        val model = open(sun, duo)
        val room = room("maya", "theo")
        added(sun, has(duo))
        model.addPuzzle(sun.brief, room)
        assertEquals(PuzzleOffer.IsIn(RoomCrew(duo.brief, canRemovePuzzle = true)), model.puzzleOffer(room), "nobody undoes what somebody else did")
        assertEquals(words.first(puzzle = puzzle), model.puzzleSaid)
    }

    @Test
    fun `whoever is not in the crew that was first is told only that it was not added, PROTOCOL 12d`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo, PuzzleIn.Nowhere)
        model.addPuzzle(duo.brief, room)
        assertEquals(PuzzleOffer.Over(words.failed(puzzle = puzzle, crew = "Duo")), model.puzzleOffer(room))
        model.next(model.offer(room)!!, room)
        runCurrent()
        assertEquals(1, server.calls("add").size, "nothing here adds the puzzle after all")
    }

    @Test
    fun `a server that does not say where the puzzle is, is asked for the room, PROTOCOL 12d`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo, PuzzleIn.Unsaid)
        server.room = CrewsAnswer.Got(CrewRoom(RoomCrew(duo.brief, canRemovePuzzle = false)))
        model.addPuzzle(duo.brief, room)
        assertEquals(PuzzleOffer.Added(RoomCrew(duo.brief, canRemovePuzzle = false)), model.puzzleOffer(room))
    }

    // MARK: Taking it out later

    @Test
    fun `a puzzle added before has the way out only for whoever may, and asks first`() = runTest {
        val model = open(sun)
        assertNull(model.puzzleOffer(room("maya", "theo", crew = RoomCrew(sun.brief, canRemovePuzzle = false))))
        val mine = room("maya", "theo", crew = RoomCrew(sun.brief, canRemovePuzzle = true))
        val offer = model.puzzleOffer(mine) as PuzzleOffer.IsIn
        model.askToRemove(offer.crew, mine)
        runCurrent()
        assertEquals(emptyList<String>(), server.calls("takeOut"))
        val question = model.question!!
        assertEquals(Copy.crews.confirm.removePuzzle.title(puzzle = puzzle, crew = "Sunday crew"), question.title)
        assertEquals(Copy.crews.confirm.removePuzzle.yes, question.yes)
        model.confirm(mine)
        runCurrent()
        assertNull(model.question)
        assertEquals(listOf("takeOut g sun"), server.calls("takeOut"))
        // The room goes on with no crew, and the puzzle can be added again.
        assertEquals(listOf("sun"), model.toAdd(mine).map { it.crew.crewId })
    }

    @Test
    fun `after the way out, with no crew to add it to, what happened is still said`() = runTest {
        val model = open(sun)
        val room = room("maya", crew = RoomCrew(sun.brief, canRemovePuzzle = true))
        model.confirm(room)
        runCurrent()
        assertEquals(PuzzleOffer.Over(Copy.crews.said.puzzleRemoved(puzzle = puzzle)), model.puzzleOffer(room))
    }

    // MARK: The other ways in

    @Test
    fun `exactly a crew choosing the next puzzle adds this one, and says so in the heading with Undo`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo)
        assertEquals(NextGame("duo", null), model.next(model.offer(room)!!, room))
        runCurrent()
        assertEquals(listOf("add duo "), server.calls("add"))
        assertEquals(words.joined(puzzle = puzzle, crew = "Duo"), crews.said())
        assertEquals(true, crews.places.said[Place.Heading]?.hasUndo)
        crews.places.press(Place.Heading)
        runCurrent()
        assertEquals(listOf("takeOut g duo"), server.calls("takeOut"))
        assertEquals(Copy.crews.said.puzzleRemoved(puzzle = puzzle), crews.said())
        assertEquals(false, crews.places.said[Place.Heading]?.hasUndo)
    }

    @Test
    fun `exactly a crew choosing the next puzzle is told when this one was not added`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        server.made = offline
        model.next(model.offer(room)!!, room)
        runCurrent()
        assertEquals(words.failed(puzzle = puzzle, crew = "Duo"), crews.said())
        assertEquals(false, crews.places.said[Place.Heading]?.hasUndo)
    }

    @Test
    fun `whoever has gone on before the answer is told in the heading, and nothing is sent twice`() = runTest {
        val model = open(duo)
        val room = room("maya", "theo")
        added(duo)
        server.beforeAdded = { delay(30) }
        model.pressToAdd(duo.brief, room)
        runCurrent()
        model.next(model.offer(room)!!, room)
        advanceTimeBy(100)
        assertEquals(1, server.calls("add").size)
        assertEquals(words.joined(puzzle = puzzle, crew = "Duo"), crews.said())
        assertEquals(true, crews.places.said[Place.Heading]?.hasUndo)
    }

    @Test
    fun `adding a person says that the puzzle joined too, or that it did not`() = runTest {
        val now = Sample.crew("duo", "Duo", listOf(Sample.maya, Sample.theo, Sample.person("oskar", "Oskar", asked = true)))
        val room = room("maya", "theo", "oskar")
        var model = open(duo)
        added(now)
        model.add(model.offer(room) as FinishOffer.OfCrew, room)
        assertTrue(model.puzzleOffer(room) is PuzzleOffer.Added)
        assertEquals(Copy.crews.finish.invited(names = "Oskar"), model.said(model.offer(room)!!, room).line)

        model = open(duo)
        added(now, PuzzleIn.Nowhere)
        model.add(model.offer(room) as FinishOffer.OfCrew, room)
        assertEquals(PuzzleOffer.Over(words.failed(puzzle = puzzle, crew = "Duo")), model.puzzleOffer(room))
    }

    @Test
    fun `making a crew says where the puzzle is, over the page it leads to`() = runTest {
        open()
        val made = Sample.crew("new", null, listOf(Sample.maya, Sample.person("wes", "Wes", asked = true)))
        added(made)
        MakeCrewModel(room("maya", "wes"), crews).make()
        assertEquals(words.joinedUnnamed(puzzle = puzzle, crew = "Wes"), crews.said())
        assertEquals(true, crews.places.said[Place.Heading]?.hasUndo)
        added(made, PuzzleIn.Nowhere)
        MakeCrewModel(room("maya", "wes"), crews).make()
        assertEquals(words.failedUnnamed(puzzle = puzzle, crew = "Wes"), crews.said())
        assertEquals(false, crews.places.said[Place.Heading]?.hasUndo)
    }

    @Test
    fun `making a crew in the room of another says where the puzzle stays, with nothing to undo`() = runTest {
        open(sun)
        added(Sample.crew("new", "Two of us", listOf(Sample.maya, Sample.theo)), has(sun))
        MakeCrewModel(room("maya", "theo", crew = RoomCrew(sun.brief, canRemovePuzzle = true)), crews).make()
        assertEquals(words.joined(puzzle = puzzle, crew = "Sunday crew"), crews.said())
        assertEquals(false, crews.places.said[Place.Heading]?.hasUndo)
    }

    // MARK: Who was there

    @Test
    fun `whoever came after the solve is not counted once the room is read again, once`() = runTest {
        val model = open(sun)
        val room = FinishedRoom("g", "2026-12-22T19:58:00.000Z", puzzle, listOf(seat("maya"), seat("theo")), CrewRoom(joinedAt = mapOf("maya" to "2026-12-22T19:00:00.000Z")))
        assertNotNull(model.puzzleOffer(room))
        server.room = CrewsAnswer.Got(CrewRoom(joinedAt = mapOf("theo" to "2026-12-22T20:30:00.000Z")))
        repeat(2) { model.learn(room) }
        assertNull(model.puzzleOffer(room))
        assertEquals(1, server.calls("room").size)
    }

    @Test
    fun `a room that was opened before its solve is read again at its finish`() = runTest {
        val model = open(sun)
        val room = room("maya", "theo", isOver = false)
        server.room = CrewsAnswer.Got(CrewRoom(RoomCrew(sun.brief, canRemovePuzzle = true)))
        model.learn(room)
        assertTrue(model.puzzleOffer(room) is PuzzleOffer.IsIn)
        FinishOfferModel(crews).learn(room("maya", "theo"))
        assertEquals(1, server.calls("room").size, "one that says all there is to know is not")
    }
}
