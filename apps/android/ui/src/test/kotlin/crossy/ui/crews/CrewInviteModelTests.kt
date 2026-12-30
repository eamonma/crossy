// Inviting a crew to a puzzle that is being solved, from the room's share sheet (PROTOCOL.md section 12d, "Inviting a
// crew midway"): when the server hears, what the sheet shows, and where what came of it is said. Which crews are
// offered is vectors/crews/inviting.json; the rows as drawn are CrewInviteRowsTests'. Twin of the web's
// inviting.test.ts and inviteCrew.test.tsx.

package crossy.ui.crews

import crossy.crews.RoomPerson
import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.PuzzleIn
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import crossy.ui.RoomNoticeModel
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Place
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CrewInviteModelTests {
    private val server = CrewsStandIn()
    private lateinit var crews: CrewsModel
    private val words get() = Copy.crews.invite
    private val puzzle = "Tuesday Mini"
    /** What the room says in its clue bar. */
    private val said: List<String> get() = listOfNotNull(crews.said(Place.Room("g")))
    private val inviting = Place.Inviting("g")
    private var isOver = false
    private var people = listOf(RoomPerson("maya", Role.HOST), RoomPerson("theo", Role.SOLVER))

    private val sun = Sample.crew("sun", "Sunday crew")
    private val lunch = Sample.crew("lunch", "Lunch minis", listOf(Sample.maya, Sample.person("wes", "Wes Clarke")))
    private val plain = Sample.crew("plain", null, listOf(Sample.maya, Sample.theo, Sample.priya))

    @BeforeEach
    fun setUp() = EnglishCopy.install()

    /** The sheet is up, unless [isOpen] says otherwise. */
    private suspend fun TestScope.open(vararg list: Crew = arrayOf(sun), room: RoomCrew? = null, isOpen: Boolean = true): CrewInviteModel {
        server.crewList = CrewsAnswer.Got(list.toList())
        server.room = CrewsAnswer.Got(CrewRoom(room, isOver = false))
        crews = CrewsModel(server, backgroundScope)
        crews.account("maya", listOf("crews"))
        crews.inFront(true)
        crews.reload()
        val model = CrewInviteModel(
            crews, CrewPuzzle("g", puzzle), room, backgroundScope, people = { people }, isOver = { isOver }, notice = RoomNoticeModel(crews.places, "g"),
        )
        if (isOpen) model.opened()
        runCurrent()
        return model
    }

    private fun has(crew: Crew, may: Boolean = true) = RoomCrew(crew.brief, canRemovePuzzle = may)
    private fun answers(crew: Crew, may: Boolean = true) {
        server.invited = CrewsAnswer.Got(PuzzleIn.InCrew(has(crew, may)))
    }

    private fun sent() = server.calls("invite")
    private val CrewInviteModel.titles: List<String> get() = shown()?.rows.orEmpty().map { it.says }

    // MARK: What the sheet has

    @Test
    fun `one crew has its button, and under it who can come and until when`() = runTest {
        val shown = open().shown()!!
        assertEquals(listOf(CrewInviteRow(sun.brief, words.action(crew = "Sunday crew"), words.body, CrewInviteRow.Stands.OFFERED)), shown.rows)
        assertNull(shown.heading)
        assertNull(shown.note)
        assertEquals(false, shown.canRemove)
    }

    @Test
    fun `of several crews each has its button, and who can come is said once`() = runTest {
        val shown = open(sun, lunch, plain).shown()!!
        assertEquals(
            listOf(words.action(crew = "Sunday crew"), words.action(crew = "Lunch minis"), words.actionUnnamed(crew = "Theo Adeyemi and Priya Raman")),
            shown.rows.map { it.says },
        )
        assertEquals(words.body, shown.heading)
        assertEquals(listOf<String?>(null, null, null), shown.rows.map { it.line })
    }

    @Test
    fun `there is nothing with no crew in common with the host, once the puzzle is over, or for an account without crews`() = runTest {
        val model = open()
        people = listOf(RoomPerson("oskar", Role.HOST), RoomPerson("maya", Role.SOLVER))
        assertNull(model.shown())
        people = listOf(RoomPerson("maya", Role.HOST))
        assertNotNull(model.shown())
        isOver = true
        assertNull(model.shown())
        isOver = false
        crews.account("maya", emptyList())
        assertNull(model.shown())
    }

    @Test
    fun `a crew that has the puzzle is named to whoever can take it out, and to nobody else`() = runTest {
        val may = open(room = has(sun)).shown()!!
        assertEquals(listOf(Copy.crews.finish.puzzle.joined(puzzle = puzzle, crew = "Sunday crew")), may.rows.map { it.says })
        assertEquals(true, may.canRemove)
        assertNull(open(room = has(sun, may = false)).shown())
    }

    // MARK: The press

    @Test
    fun `a press is held for eight seconds, then sent once, and the sheet says that the crew is invited, PROTOCOL 12d`() = runTest {
        answers(sun)
        val model = open()
        model.invite(sun.brief)
        assertEquals(CrewInviteRow(sun.brief, words.inviting(crew = "Sunday crew"), words.body, CrewInviteRow.Stands.HELD), model.shown()!!.rows.single())
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), sent())
        advanceTimeBy(2)
        assertEquals(listOf("invite g sun"), sent())
        assertEquals(CrewInviteRow(sun.brief, words.invited(crew = "Sunday crew"), words.body, CrewInviteRow.Stands.HAS), model.shown()!!.rows.single())
        assertEquals(true, model.shown()!!.canRemove)
        assertEquals(emptyList<String>(), said, "the sheet says so itself")
        advanceTimeBy(60_000)
        assertEquals(1, sent().size)
    }

    @Test
    fun `somebody who did not start the puzzle reads that the crew is invited, and has no way out`() = runTest {
        answers(sun, may = false)
        val model = open()
        model.invite(sun.brief)
        advanceTimeBy(8_001)
        assertEquals(listOf(words.invited(crew = "Sunday crew")), model.titles)
        assertEquals(false, model.shown()!!.canRemove)
    }

    @Test
    fun `Undo sends nothing, then or when the room is left`() = runTest {
        val model = open()
        model.invite(sun.brief)
        advanceTimeBy(5_000)
        model.undo()
        assertEquals(listOf(words.action(crew = "Sunday crew")), model.titles)
        advanceTimeBy(60_000)
        model.left()
        runCurrent()
        assertEquals(emptyList<String>(), sent())
    }

    @Test
    fun `the time waits under a finger or the focus, starts again after, and does not wait for a closed sheet`() = runTest {
        val model = open()
        model.invite(sun.brief)
        advanceTimeBy(7_000)
        model.hold(true)
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), sent())
        model.hold(false)
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), sent())
        model.hold(true)
        model.closed()
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), sent())
        advanceTimeBy(2)
        assertEquals(1, sent().size)
    }

    @Test
    fun `one press at a time, and the other crews rest meanwhile`() = runTest {
        answers(sun)
        val gate = CompletableDeferred<Unit>()
        server.beforeInvited = { gate.await() }
        val model = open(sun, lunch)
        model.invite(sun.brief)
        model.invite(lunch.brief)
        assertEquals(listOf(CrewInviteRow.Stands.HELD, CrewInviteRow.Stands.RESTS), model.shown()!!.rows.map { it.stands })
        advanceTimeBy(8_001)
        assertEquals(listOf(CrewInviteRow.Stands.SENDING, CrewInviteRow.Stands.RESTS), model.shown()!!.rows.map { it.stands })
        model.invite(lunch.brief)
        model.undo()
        gate.complete(Unit)
        advanceTimeBy(60_000)
        assertEquals(listOf("invite g sun"), sent())
        assertEquals(listOf(words.invited(crew = "Sunday crew")), model.titles)
    }

    /** Everybody it would have asked came by the link meanwhile. */
    @Test
    fun `a crew that is held keeps its row, and so its Undo`() = runTest {
        val model = open()
        model.invite(sun.brief)
        people = listOf("maya", "theo", "priya").mapIndexed { i, id -> RoomPerson(id, if (i == 0) Role.HOST else Role.SOLVER) }
        assertEquals(listOf(words.inviting(crew = "Sunday crew")), model.titles)
        model.undo()
        assertNull(model.shown())
    }

    // MARK: When the app may not be there later

    @Test
    fun `it is sent at once when the app goes behind another, and what came of it is said when it is back`() = runTest {
        answers(sun)
        val model = open(isOpen = false)
        model.invite(sun.brief)
        model.inFront(false)
        runCurrent()
        assertEquals(listOf("invite g sun"), sent())
        assertEquals(emptyList<String>(), said)
        model.inFront(true)
        assertEquals(listOf(words.invited(crew = "Sunday crew")), said)
        advanceTimeBy(5_000)
        model.inFront(false)
        model.inFront(true)
        assertEquals(emptyList<String>(), said, "and once")
    }

    @Test
    fun `it is sent at once when the room is left, and the page after says what came of it`() = runTest {
        answers(sun)
        val model = open()
        model.invite(sun.brief)
        model.closed()
        model.left()
        runCurrent()
        assertEquals(listOf("invite g sun"), sent())
        assertEquals(words.invited(crew = "Sunday crew"), crews.said())
        assertEquals(emptyList<String>(), said)
    }

    // MARK: With the sheet closed

    @Test
    fun `the room says that the crew is being invited, with the Undo and the time that are left`() = runTest {
        answers(sun)
        val model = open()
        model.invite(sun.brief)
        assertNull(crews.said(inviting), "the row says it")
        model.closed()
        assertEquals(words.inviting(crew = "Sunday crew"), crews.said(inviting))
        advanceTimeBy(5_000)
        crews.places.press(inviting)
        advanceTimeBy(60_000)
        assertEquals(emptyList<String>(), sent())
        assertEquals(emptyList<String>(), said)

        model.opened()
        model.invite(sun.brief)
        model.closed()
        model.opened()
        assertNull(crews.said(inviting), "the row says it again")
        model.closed()
        advanceTimeBy(8_001)
        assertNull(crews.said(inviting))
        assertEquals(listOf("invite g sun"), sent())
        assertEquals(listOf(words.invited(crew = "Sunday crew")), said)
    }

    @Test
    fun `while the server is hearing it is too late for Undo, and swiped away there is nothing to undo`() = runTest {
        answers(sun)
        val gate = CompletableDeferred<Unit>()
        server.beforeInvited = { gate.await() }
        val model = open()
        model.invite(sun.brief)
        model.closed()
        crews.places.finish(inviting)
        runCurrent()
        assertEquals(listOf("invite g sun"), sent())
        model.opened()
        model.closed()
        assertEquals(true, crews.places.said[inviting]?.isTooLate)
        crews.places.press(inviting)
        gate.complete(Unit)
        runCurrent()
        assertNull(crews.said(inviting))
        assertEquals(listOf(words.invited(crew = "Sunday crew")), said)
    }

    /** Whoever cannot see Undo has no time to press it. */
    @Test
    fun `another message in the bar stops the time, which starts again after it`() = runTest {
        answers(sun)
        val model = open()
        model.invite(sun.brief)
        model.closed()
        advanceTimeBy(6_000)
        crews.say("Copied", Place.Room("g"))
        advanceTimeBy(3_000)
        assertEquals(emptyList<String>(), sent())
        advanceTimeBy(7_999)
        assertEquals(emptyList<String>(), sent())
        advanceTimeBy(2)
        assertEquals(1, sent().size)
    }

    @Test
    fun `it is dropped when the puzzle is solved first`() = runTest {
        val model = open()
        model.invite(sun.brief)
        isOver = true
        model.over()
        advanceTimeBy(60_000)
        // And where the time was up before anybody said so.
        isOver = false
        model.invite(sun.brief)
        isOver = true
        model.inFront(false)
        model.left()
        runCurrent()
        assertEquals(emptyList<String>(), sent())
    }

    // MARK: What came of it

    @Test
    fun `with the sheet closed the room says that the crew is invited`() = runTest {
        answers(plain)
        val model = open(plain)
        model.invite(plain.brief)
        model.closed()
        advanceTimeBy(8_001)
        assertEquals(listOf(words.invitedUnnamed(crew = "Theo Adeyemi and Priya Raman")), said)
    }

    @Test
    fun `another of the reader's crews was first, and the sheet says which has the puzzle`() = runTest {
        answers(lunch, may = false)
        val model = open(sun, lunch)
        model.invite(sun.brief)
        advanceTimeBy(8_001)
        val row = model.shown()!!.rows.single()
        assertEquals(Copy.crews.finish.puzzle.joined(puzzle = puzzle, crew = "Lunch minis"), row.says)
        assertEquals(words.first, row.line)
        assertEquals("lunch", row.crew.crewId)
    }

    @Test
    fun `a crew the reader is not in was first, so theirs was not invited and nothing more is said, PROTOCOL 12d`() = runTest {
        val model = open()
        val reads = server.calls("room").size
        model.invite(sun.brief)
        advanceTimeBy(8_001)
        assertEquals(listOf(words.action(crew = "Sunday crew")), model.titles)
        assertEquals(words.failed(crew = "Sunday crew"), model.shown()!!.note)
        assertEquals(reads + 1, server.calls("room").size, "the room may say more now")
        model.closed()
        assertNull(model.shown()!!.note, "it has been read")
    }

    @Test
    fun `why not is said where the reader can do something about it, and the crew can be invited again`() = runTest {
        val model = open()
        fun failure(code: APIErrorCode, how: String? = null) = CrewsAnswer.Failed(CrewsFailure(code, how))
        val tries = listOf(
            offline to Copy.common.errors.network,
            failed(CrewsFailure.Why.Busy) to Copy.crews.newGame.tooMany,
            failure(APIErrorCode.CREW_NOT_FOUND) to Copy.crews.page.missing.title,
            failure(APIErrorCode.GAME_ENDED, "solved") to Copy.crews.error.puzzleSolved,
            failure(APIErrorCode.NOT_TOGETHER) to words.failed(crew = "Sunday crew"),
            failed(CrewsFailure.Why.NotOpen) to words.failed(crew = "Sunday crew"),
        )
        for ((answer, sentence) in tries) {
            server.invited = answer
            model.invite(sun.brief)
            assertNull(model.shown()!!.note)
            advanceTimeBy(8_001)
            assertEquals(sentence, model.shown()!!.note)
            assertEquals(CrewInviteRow.Stands.OFFERED, model.shown()!!.rows.single().stands)
        }
    }

    // MARK: The room, read again

    @Test
    fun `the room is read as the sheet opens, since somebody else may have invited a crew`() = runTest {
        val model = open(isOpen = false)
        assertEquals(emptyList<String>(), server.calls("room"))
        server.room = CrewsAnswer.Got(CrewRoom(has(sun, may = false), isOver = false))
        model.opened()
        runCurrent()
        assertEquals(listOf("room g"), server.calls("room"))
        assertNull(model.shown())
        assertEquals("sun", model.crew?.crewId)
    }

    @Test
    fun `an answer from before the press does not undo what the press did`() = runTest {
        answers(sun)
        val gate = CompletableDeferred<Unit>()
        val model = open(isOpen = false)
        server.beforeRoom = { gate.await() }
        model.opened()
        model.invite(sun.brief)
        advanceTimeBy(8_001)
        gate.complete(Unit)
        runCurrent()
        assertEquals(listOf(words.invited(crew = "Sunday crew")), model.titles)
    }

    @Test
    fun `somebody else invites the crew while the press is held, so there is nothing to send`() = runTest {
        val gate = CompletableDeferred<Unit>()
        val model = open(isOpen = false)
        server.room = CrewsAnswer.Got(CrewRoom(has(sun, may = false), isOver = false))
        server.beforeRoom = { gate.await() }
        model.opened()
        model.invite(sun.brief)
        gate.complete(Unit)
        advanceTimeBy(60_000)
        assertEquals(listOf(words.invited(crew = "Sunday crew")), model.titles)
        assertEquals(emptyList<String>(), sent())
    }

    // MARK: Taking the puzzle out

    @Test
    fun `whoever may take the puzzle out is asked first, in the words for one that is on, and can invite again`() = runTest {
        val model = open(room = has(sun))
        model.askToRemove()
        val question = model.question!!
        assertEquals(Copy.crews.confirm.removePuzzle.title(puzzle = puzzle, crew = "Sunday crew"), question.title)
        assertEquals(Copy.crews.confirm.removePuzzle.bodyOn, question.body)
        assertEquals(emptyList<String>(), server.calls("takeOut"))
        model.confirm()
        runCurrent()
        assertNull(model.question)
        assertEquals(listOf("takeOut g sun"), server.calls("takeOut"))
        assertEquals(listOf(words.action(crew = "Sunday crew")), model.titles)
        assertEquals(Copy.crews.said.puzzleRemoved(puzzle = puzzle), model.shown()!!.note)
        assertNull(model.crew)
    }

    @Test
    fun `a puzzle that could not be taken out stays, and says so`() = runTest {
        server.takenOut = offline
        val model = open(room = has(sun))
        model.askToRemove()
        model.confirm()
        runCurrent()
        assertEquals(Copy.crews.error.removePuzzle(puzzle = puzzle), model.shown()!!.note)
        assertEquals(true, model.shown()!!.canRemove)
    }

    /** What the finish and a change of colour go by. */
    @Test
    fun `the finish knows the crew the puzzle got meanwhile`() = runTest {
        answers(sun)
        val model = open()
        val finish = CrewFinishRoom(crews, "g", puzzle, CrewRoom(isOver = false), onNext = {}, onCrew = {})
        assertEquals(finish, finish.of(model.crew))
        model.invite(sun.brief)
        advanceTimeBy(8_001)
        val room = finish.of(model.crew).finished("2026-12-22T19:58:00.000Z", emptyList(), PUZZLE)!!
        assertEquals("sun", room.crew?.crewId)
    }

    private companion object {
        val PUZZLE = crossy.protocol.ClientPuzzle(rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(), clues = crossy.protocol.Clues(emptyList(), emptyList()))
    }
}
