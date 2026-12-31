package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.JoinedSlop
import crossy.protocol.CrewGames
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewPage
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewSolve
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import crossy.protocol.CrewTiles
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import java.time.Instant
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// What a crew's page says when something is asked, done or refused, and how its list of solved puzzles
// grows. Twins of iOS CrewPageModelTests and CrewTogetherTests.

class CrewPageModelTests {
    private val server = CrewsStandIn()

    private lateinit var asked: CrewsModel

    /** What the page says in its heading, where nothing that was pressed is left to say it. */
    private val said: String? get() = asked.said()

    private fun TestScope.crews(you: String): CrewsModel =
        CrewsModel(server, backgroundScope).also {
            it.account(you, listOf("crews"))
            asked = it
        }

    private suspend fun TestScope.open(crew: Crew, you: String = "maya", crews: CrewsModel = crews(you)): CrewPageModel {
        server.page = CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), emptyList(), null))
        server.crewList = CrewsAnswer.Got(listOf(crew))
        return CrewPageModel("sun", crews).also { it.reload() }
    }

    @Test
    fun `a crew the reader is not in is not found, and a failure is not`() = runTest {
        val crews = crews("maya")
        server.page = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_NOT_FOUND))
        assertEquals(CrewPageModel.Load.MISSING, CrewPageModel("x", crews).also { it.reload() }.load)
        server.page = offline
        assertEquals(CrewPageModel.Load.FAILED, CrewPageModel("x", crews).also { it.reload() }.load)
    }

    // Taking a puzzle out

    private fun solved(id: String, at: String, may: Boolean = true) =
        CrewPuzzleSolved(Sample.face(id), CrewSolve(60.0, listOf("maya"), others = 0), at, open = true, canRemovePuzzle = may)
    private fun page(crew: Crew, vararg games: CrewPuzzleSolved, next: String? = null) =
        CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), games.toList(), next))
    private val looseChange = CrewQuestion.Act.RemovePuzzle(CrewPuzzle("g1", "Loose Change"))

    @Test
    fun `taking a puzzle out asks first, then says so, and the list has it no longer`() = runTest {
        val (new, old) = solved("g2", "2026-12-22T19:41:00.000Z") to solved("g1", "2026-12-01T19:41:00.000Z")
        val model = open(solvedOnce)
        server.page = page(solvedOnce, new, next = new.completedAt)
        model.reload()
        server.older = CrewsAnswer.Got(CrewGames(listOf(old), null))
        model.older()
        assertEquals(listOf(new, old), model.games?.games)

        model.ask(looseChange)
        val question = model.question!!
        assertEquals(Copy.crews.confirm.removePuzzle.title(puzzle = "Loose Change", crew = "Sunday crew"), question.title)
        assertEquals(emptyList<String>(), server.calls("takeOut"))
        assertFalse(model.confirm(question))
        assertEquals(listOf("takeOut g1 sun"), server.calls("takeOut"))
        // In its own row, which keeps its place on the page.
        assertEquals(Copy.crews.said.puzzleRemoved(puzzle = "Loose Change"), asked.said(Place.Puzzle("g1")))
        assertTrue(asked.places.isKept(Place.Puzzle("g1")))
        // The first page never had it, so only the press can have taken it off the list.
        assertEquals(listOf(new), model.games?.games)
    }

    @Test
    fun `a puzzle taken out in its room is gone from an older page too, which is not read again`() = runTest {
        val (new, old) = solved("g2", "2026-12-22T19:41:00.000Z") to solved("g1", "2026-12-01T19:41:00.000Z")
        val model = open(solvedOnce)
        server.page = page(solvedOnce, new, next = new.completedAt)
        model.reload()
        server.older = CrewsAnswer.Got(CrewGames(listOf(old), null))
        model.older()
        asked.takeOut("g1", "sun")
        model.reload()
        assertEquals(listOf(new), model.games?.games)
    }

    @Test
    fun `a puzzle that could not be taken out is said, and stays`() = runTest {
        val model = open(solvedOnce)
        server.page = page(solvedOnce, solved("g1", "2026-12-22T19:41:00.000Z"))
        server.takenOut = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.FORBIDDEN))
        model.ask(looseChange)
        model.confirm(model.question!!)
        assertEquals(Copy.crews.error.removePuzzle(puzzle = "Loose Change"), asked.said(Place.Puzzle("g1")))
        assertEquals(listOf("g1"), model.games?.games?.map { it.face.gameId })
    }

    /** The crew's last solve is as it was when an older puzzle goes, and the floor is another all the same. */
    @Test
    fun `the floor is asked for again when a puzzle was taken out or added`() = runTest {
        server.tiles[null] = tiles(listOf(stone))
        val model = open(solvedOnce)
        assertEquals(1, server.calls("tiles").size)
        // From the finished room, over this page.
        asked.takeOut("g9", "sun")
        model.reload()
        assertEquals(2, server.calls("tiles").size)
        // By somebody else, seen in the list.
        server.page = page(solvedOnce, solved("g1", "2026-12-22T19:41:00.000Z"))
        repeat(2) { model.reload() }
        assertEquals(3, server.calls("tiles").size)
    }

    @Test
    fun `the last puzzle taken out leaves no floor`() = runTest {
        server.tiles[null] = tiles(listOf(stone))
        val model = open(solvedOnce)
        assertNotNull(model.floor)
        server.tiles[null] = tiles(emptyList())
        server.page = page(Sample.crew())
        model.reload()
        assertNull(model.floor)
    }

    // The floor

    private val stone = CrewStone(1, x = 12, y = -7, cols = 15, rows = 15)
    private fun tiles(stones: List<CrewStone>?) = CrewsAnswer.Got(CrewTiles(emptyList(), stones, null))
    private val solvedOnce = Sample.crew(lastSolvedAt = "2026-12-22T19:41:00.000Z")

    @Test
    fun `there is a way to the floor only when there is one, PROTOCOL 12d`() = runTest {
        server.tiles[null] = tiles(null)
        assertNull(open(solvedOnce).floor)
        server.tiles[null] = tiles(listOf(stone))
        assertEquals(listOf(stone), open(solvedOnce).floor?.stones)
    }

    /** The page's own list has them at once, and the floor's answer the rest and their colours. */
    @Test
    fun `the latest are there before the floor is, and one taken out is in them no longer`() = runTest {
        val model = open(solvedOnce)
        assertEquals(emptyList<String>(), model.latest.map { it.id })
        server.page = page(solvedOnce, solved("g2", "2026-12-22T19:41:00.000Z"), next = "2026-12-22T19:41:00.000Z")
        model.reload()
        assertEquals(listOf("g2"), model.latest.map { it.id })
        assertNull(model.floor)
        val tile = CrewTile(
            1, CrewTile.Place(12, -7), Sample.face("g1"), CrewSolve(60.0, listOf("maya"), others = 0), "2026-12-01T19:41:00.000Z", open = false,
            people = listOf(CrewTile.Painter("maya", 0)), squares = List(9) { 0 }, order = (0..8).toList(), lead = null,
        )
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(listOf(tile), listOf(stone), null))
        asked.takeOut("g9", "sun")
        model.reload()
        assertEquals(listOf("g2", "g1"), model.latest.map { it.id })
        assertFalse(model.latest.last().open)
        asked.takeOut("g1", "sun")
        assertEquals(listOf("g2"), model.latest.map { it.id })
    }

    /** Somebody who comes back to a crew's page from a room or the floor finds it as it was. */
    @Test
    fun `the page of a crew is one page, for as long as nobody opens another`() = runTest {
        val crews = crews("maya")
        val page = crews.page("sun")
        assertTrue(page === crews.page("sun"))
        assertFalse(page === crews.page("duo"))
        assertFalse(page === crews.page("sun"))
        assertFalse(crews.page(NEW_CREW) === crews.page(NEW_CREW))
        val last = crews.page("sun")
        crews.account("priya", listOf("crews"))
        assertFalse(last === crews.page("sun"), "nor is it anybody else's")
    }

    @Test
    fun `a crew that has solved nothing is not asked after`() = runTest {
        assertNull(open(Sample.crew()).floor)
        assertEquals(emptyList<String>(), server.calls("tiles"))
    }

    @Test
    fun `the floor is asked for once, and again after another solve`() = runTest {
        server.tiles[null] = tiles(listOf(stone))
        val model = open(solvedOnce)
        repeat(2) { model.reload() }
        assertEquals(1, server.calls("tiles").size)
        server.page = CrewsAnswer.Got(CrewPage(Sample.crew(lastSolvedAt = "2026-12-23T19:41:00.000Z"), CrewLink("https://crossy.party/crew/a"), emptyList(), null))
        model.reload()
        assertEquals(2, server.calls("tiles").size)
    }

    @Test
    fun `a floor that did not come is asked for with the next reading`() = runTest {
        server.tiles[null] = offline
        val model = open(solvedOnce)
        assertNull(model.floor)
        server.tiles[null] = tiles(listOf(stone))
        model.reload()
        assertNotNull(model.floor)
    }

    @Test
    fun `one read that fails leaves the page standing`() = runTest {
        val model = open(Sample.crew())
        server.page = offline
        model.reload()
        assertEquals(CrewPageModel.Load.READY, model.load)
        assertNotNull(model.crew)
    }

    @Test
    fun `the switch has a note only when it is off or paused`() = runTest {
        val on = open(Sample.crew())
        assertTrue(on.invitationsAreOn)
        assertNull(on.invitationsNote)
        assertEquals(Copy.crews.settings.invitationsMuted, open(Sample.crew(invitations = CrewInvitations.Muted)).invitationsNote)
        val quiet = open(Sample.crew(invitations = CrewInvitations.Quiet))
        assertFalse(quiet.invitationsAreOn)
        assertEquals(Copy.crews.settings.invitationsQuiet, quiet.invitationsNote)
    }

    @Test
    fun `a switch the server refused goes back, and says why`() = runTest {
        val model = open(Sample.crew())
        server.changed = offline
        model.setInvitations(on = false)
        assertTrue(model.invitationsAreOn)
        assertEquals(Copy.common.errors.network, asked.said(Place.Invitations("sun")))
    }

    @Test
    fun `leaving says who can remove people next, only to whoever can`() = runTest {
        val leave = Copy.crews.confirm.leave
        val maker = open(Sample.crew())
        maker.ask(CrewQuestion.Act.Leave)
        assertEquals("${leave.body} ${leave.successor(name = "Priya Raman")}", maker.question?.body)
        val other = open(Sample.crew(), you = "theo")
        other.ask(CrewQuestion.Act.Leave)
        assertEquals(leave.body, other.question?.body)
        val alone = open(Sample.crew(name = null, people = listOf(Sample.maya)))
        alone.ask(CrewQuestion.Act.Leave)
        assertEquals(leave.last, alone.question?.body)
    }

    @Test
    fun `leaving goes to Rooms, which says so with the time to undo it`() = runTest {
        val crews = crews("maya")
        val model = open(Sample.crew(), crews = crews)
        model.ask(CrewQuestion.Act.Leave)
        assertTrue(model.confirm(model.question!!))
        assertEquals(emptyList<String>(), server.calls("leave"))
        assertEquals(listOf(CrewLeft("sun", "Sunday crew", "a")), crews.left)
        // The page is still on its way out, and still says whose it is.
        assertEquals("Sunday crew", model.name)
    }

    @Test
    fun `turning invitations off is offered beside leaving, while they are on`() = runTest {
        val leave = Copy.crews.confirm.leave
        val on = open(Sample.crew())
        on.ask(CrewQuestion.Act.Leave)
        assertEquals(leave.instead, on.question?.instead)
        on.instead()
        assertNull(on.question)
        assertEquals(listOf("me sun muted"), server.calls("me"))
        assertEquals(emptyList<String>(), server.calls("leave"))
        for (off in listOf(CrewInvitations.Muted, CrewInvitations.Quiet)) {
            assertNull(open(Sample.crew(invitations = off)).also { it.ask(CrewQuestion.Act.Leave) }.question?.instead)
        }
        // Nobody invites somebody who is alone, and their page has no switch.
        assertNull(open(Sample.crew(people = listOf(Sample.maya))).also { it.ask(CrewQuestion.Act.Leave) }.question?.instead)
        assertNull(on.also { it.ask(CrewQuestion.Act.NewLink) }.question?.instead)
    }

    @Test
    fun `taking an invitation back is asked in its own words`() = runTest {
        val wes = Sample.person("wes", "Wes Clarke", asked = true)
        val model = open(Sample.crew(people = listOf(Sample.maya, wes)))
        model.ask(CrewQuestion.Act.Remove(wes))
        assertEquals(Copy.crews.confirm.takeBack.title(name = "Wes Clarke"), model.question?.title)
        assertFalse(model.confirm(model.question!!))
        assertEquals(Copy.crews.said.takenBack(name = "Wes Clarke"), said)
    }

    @Test
    fun `a new link is on the page at once`() = runTest {
        val model = open(Sample.crew())
        server.page = offline
        model.ask(CrewQuestion.Act.NewLink)
        model.confirm(model.question!!)
        assertEquals("https://crossy.party/crew/new", model.link?.address)
        assertEquals(Copy.crews.said.newLink, said)
    }

    @Test
    fun `a puzzle that ended before the press says how`() = runTest {
        val model = open(Sample.crew())
        server.started = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.GAME_ENDED, how = "closed"))
        assertNull(model.enter(Sample.on(startedBy = "theo")))
        assertEquals(Copy.crews.error.puzzleClosed, said, "it is not on the page any more, so the heading says it")
        assertNull(asked.said(Place.Puzzle("g")))
        // One that is still there says it itself.
        val on = open(Sample.crew(on = listOf(Sample.on(startedBy = "theo"))))
        assertNull(on.enter(Sample.on(startedBy = "theo")))
        assertEquals(Copy.crews.error.puzzleClosed, asked.said(Place.Puzzle("g")))
    }

    @Test
    fun `a puzzle being made leads to its waiting room, or to its room once it has landed, PROTOCOL 12e`() = runTest {
        val model = open(Sample.crew(making = listOf(Sample.making())))
        // In the waiting room already, nobody has to be let in.
        assertEquals(CrewDestination.WaitingRoom("w"), model.enter(Sample.making(inRoom = true)))
        assertEquals(emptyList<String>(), server.calls("joinMaking"))
        server.making = CrewsAnswer.Got(JoinedSlop.WaitingRoom("w"))
        assertEquals(CrewDestination.WaitingRoom("w"), model.enter(Sample.making()))
        server.making = CrewsAnswer.Got(JoinedSlop.Game("g"))
        assertEquals(CrewDestination.Room("g"), model.enter(Sample.making()))
        server.making = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.SLOP_OVER, how = "neverMade"))
        assertNull(model.enter(Sample.making()))
        assertEquals(Copy.crews.error.neverMade, asked.said(Place.Making("w")))
    }

    @Test
    fun `a name the server refused says why, and the same name is not sent`() = runTest {
        val model = open(Sample.crew())
        server.made = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.NAME_TOO_LONG))
        model.rename("A name")
        assertEquals(Copy.crews.error.nameTooLong, said)
        model.rename(" Sunday crew ")
        assertEquals(1, server.calls("name").size)
        model.rename("  ")
        assertEquals("name none", server.calls("name").last())
    }
}

class CrewTogetherTests {
    private fun page(ns: List<Int>, next: Int? = null) = CrewGames(ns.map(::game), next?.let(::at))
    private fun at(n: Int) = Instant.ofEpochSecond(n * 60L).toString()
    private fun game(n: Int) = CrewPuzzleSolved(Sample.face("g$n"), CrewSolve(60.0, emptyList(), 0), at(n), open = true)
    private val CrewGames.ids: String get() = games.joinToString(" ") { it.face.gameId }

    @Test
    fun `an older page goes under the list, and nothing is listed twice`() {
        val all = page(listOf(5, 4), 4).withOlder(page(listOf(4, 3)))
        assertEquals("g5 g4 g3", all.ids)
        assertNull(all.nextBefore)
    }

    @Test
    fun `read again keeps the older pages somebody asked for`() {
        val again = page(listOf(6, 5), 5).readAgainOver(page(listOf(5, 4, 3, 2), 2))
        assertEquals("g6 g5 g4 g3 g2", again.ids)
        assertEquals(at(2), again.nextBefore)
        assertEquals("g2 g1", page(listOf(2, 1)).readAgainOver(page(listOf(2, 1, 0), 0)).ids)
        assertEquals(at(3), page(listOf(3), 3).readAgainOver(page(listOf(3), 3)).nextBefore)
    }

    @Test
    fun `whoever has been in longest removes people, and never themselves`() {
        val wes = Sample.person("wes", "Wes", asked = true)
        val crew = Sample.crew()
        assertTrue(crew.canRemove(Sample.theo, "maya"))
        assertFalse(crew.canRemove(Sample.maya, "maya"))
        assertFalse(crew.canRemove(Sample.maya, "theo"))
        assertFalse(crew.canRemove(wes, "maya"))
        assertTrue(crew.canTakeBack(wes, "maya"))
        assertFalse(crew.canTakeBack(wes, "theo"))
        assertTrue(Sample.crew(asked = listOf("wes")).canTakeBack(wes, "theo"))
    }

    @Test
    fun `once the reader has left, the next to have come in removes people`() {
        val crew = Sample.crew(
            people = listOf(
                Sample.person("maya", "Maya", joined = "2026-12-22T19:00:00.000Z"),
                Sample.person("theo", "Theo", joined = "2026-12-22T21:00:00.000Z"),
                Sample.person("priya", "Priya", joined = "2026-12-22T20:00:00.000Z"),
                Sample.person("wes", "Wes", asked = true),
            ),
        )
        assertEquals("priya", crew.successor("maya"))
        assertNull(Sample.crew(people = listOf(Sample.maya)).successor("maya"))
    }
}
