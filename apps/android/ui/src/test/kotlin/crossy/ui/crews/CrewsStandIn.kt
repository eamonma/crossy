// A server for the crews screens' tests: it answers what the test set, and keeps what it was asked. Twin
// of iOS CrewsStandIn, with people, crews and invitations as the server sends them.

package crossy.ui.crews

import crossy.protocol.AddPeopleRequest
import crossy.protocol.BoardFilled
import crossy.protocol.Crew
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.PuzzleIn
import crossy.protocol.CrewBrief
import crossy.protocol.CrewGames
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewMaking
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPage
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewPuzzleOn
import crossy.protocol.CrewTiles
import crossy.protocol.CrewToken
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.protocol.InvitationMark
import crossy.protocol.Invitations
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.MakeCrewRequest
import crossy.protocol.PassedInvitation
import crossy.protocol.SlopLevel
import crossy.protocol.WaitingInvitation
import crossy.ui.inplace.Place
import kotlinx.coroutines.yield

internal fun failed(why: CrewsFailure.Why) = CrewsAnswer.Failed(CrewsFailure(why))
internal val offline = failed(CrewsFailure.Why.Offline)

internal class CrewsStandIn : CrewsPort {
    private val calls = ArrayList<String>()
    fun calls(prefix: String = ""): List<String> = calls.filter { it.startsWith(prefix) }

    var list = Sample.list()
    var listFails: CrewsFailure.Why? = null
    var crewList: CrewsAnswer<List<Crew>> = CrewsAnswer.Got(emptyList())
    var page: CrewsAnswer<CrewPage> = offline
    var older: CrewsAnswer<CrewGames> = CrewsAnswer.Got(CrewGames(emptyList(), null))

    /** The pages of laid puzzles, by the number each is asked for before. With none the server has no stones. */
    val tiles = HashMap<Int?, CrewsAnswer<CrewTiles>>()
    var made: CrewsAnswer<Crew> = failed(CrewsFailure.Why.NotOpen)

    /** Where a room's puzzle is once a crew was made or asked. */
    var puzzleIn: PuzzleIn = PuzzleIn.Nowhere
    var takenOut: CrewsAnswer<Unit> = CrewsAnswer.Got(Unit)
    var room: CrewsAnswer<CrewRoom> = offline

    /** Runs before `POST /crews/{id}/people` answers. */
    var beforeAdded: suspend () -> Unit = {}

    /** Where a room's puzzle is once a crew was invited to it, or why it was not. */
    var invited: CrewsAnswer<PuzzleIn> = CrewsAnswer.Got(PuzzleIn.Nowhere)

    /** Runs before `POST /crews/{id}/games/{gameId}/invite` answers. */
    var beforeInvited: suspend () -> Unit = {}

    /** Runs before `GET /games/{id}` answers. */
    var beforeRoom: suspend () -> Unit = {}

    private fun CrewsAnswer<Crew>.withPuzzle(): CrewsAnswer<CrewAndPuzzle> = when (this) {
        is CrewsAnswer.Got -> CrewsAnswer.Got(CrewAndPuzzle(value, puzzleIn))
        is CrewsAnswer.Failed -> this
    }
    var changed: CrewsAnswer<Unit> = CrewsAnswer.Got(Unit)
    var joined: CrewsAnswer<JoinedInvitation> = offline
    var link: CrewsAnswer<CrewLinkView> = offline
    var joinedCrew: CrewsAnswer<String> = CrewsAnswer.Got("crew")
    var started: CrewsAnswer<String> = CrewsAnswer.Got("game")

    var making: CrewsAnswer<JoinedSlop> = offline

    var lastMade: MakeCrewRequest? = null
        private set

    /** Runs before `GET /crews` answers, to hold one read while another overtakes it. */
    var beforeCrews: suspend (Int) -> Unit = {}

    var leaves: CrewsAnswer<Unit> = CrewsAnswer.Got(Unit)

    /** Runs before leaving is answered. */
    var beforeLeft: suspend () -> Unit = {}

    /** Runs before `POST /crews` answers. */
    var beforeMade: suspend () -> Unit = {}

    private fun note(call: String) {
        calls += call
    }

    override suspend fun crews(): CrewsAnswer<List<Crew>> {
        note("crews")
        beforeCrews(calls("crews").size)
        return crewList
    }
    override suspend fun crew(crewId: String): CrewsAnswer<CrewPage> = page.also { note("crew $crewId") }
    override suspend fun crewGames(crewId: String, before: String): CrewsAnswer<CrewGames> = older.also { note("games $before") }
    override suspend fun crewTiles(crewId: String, before: Int?): CrewsAnswer<CrewTiles> {
        note("tiles $crewId ${before ?: "first"}")
        return tiles[before] ?: CrewsAnswer.Got(CrewTiles(emptyList(), stones = null, nextBefore = null))
    }
    override suspend fun makeCrew(body: MakeCrewRequest): CrewsAnswer<CrewAndPuzzle> {
        lastMade = body
        note("make ${body.people?.joinToString(",") ?: body.name ?: "alone"}")
        beforeMade()
        return made.withPuzzle()
    }
    override suspend fun addPeople(crewId: String, body: AddPeopleRequest): CrewsAnswer<CrewAndPuzzle> {
        note("add $crewId ${body.people.joinToString(",")}")
        beforeAdded()
        return made.withPuzzle()
    }
    override suspend fun removePuzzle(gameId: String, crewId: String): CrewsAnswer<Unit> = takenOut.also { note("takeOut $gameId $crewId") }
    override suspend fun inviteCrew(gameId: String, crewId: String): CrewsAnswer<CrewAndPuzzle> {
        note("invite $gameId $crewId")
        beforeInvited()
        return when (val answer = invited) {
            is CrewsAnswer.Got -> CrewsAnswer.Got(CrewAndPuzzle(Sample.crew(crewId), answer.value))
            is CrewsAnswer.Failed -> answer
        }
    }
    override suspend fun room(gameId: String): CrewsAnswer<CrewRoom> {
        note("room $gameId")
        val answer = room
        beforeRoom()
        return answer
    }
    override suspend fun nameCrew(crewId: String, name: String?): CrewsAnswer<Crew> = made.also { note("name ${name ?: "none"}") }
    override suspend fun updateMe(crewId: String, body: CrewMeRequest): CrewsAnswer<Unit> =
        changed.also { note("me $crewId ${body.invitations ?: "seen ${body.seen}"}") }
    override suspend fun leave(crewId: String): CrewsAnswer<Unit> {
        note("leave $crewId")
        beforeLeft()
        return leaves
    }
    override suspend fun remove(userId: String, crewId: String): CrewsAnswer<Unit> = changed.also { note("remove $userId") }
    override suspend fun newLink(crewId: String): CrewsAnswer<CrewLink> =
        CrewsAnswer.Got(CrewLink("https://crossy.party/crew/new")).also { note("link") }
    override suspend fun joinPuzzle(gameId: String, crewId: String): CrewsAnswer<String> = started.also { note("joinPuzzle $gameId") }
    override suspend fun joinMaking(waitingRoomId: String, crewId: String): CrewsAnswer<JoinedSlop> = making.also { note("joinMaking $waitingRoomId") }
    override suspend fun linkView(token: CrewToken): CrewsAnswer<CrewLinkView> = link.also { note("linkView") }
    override suspend fun joinCrew(token: CrewToken): CrewsAnswer<String> = joinedCrew.also { note("joinCrew") }
    override suspend fun invitations(tag: String?): CrewsAnswer<InvitationsAnswer> {
        note("invitations ${tag ?: "none"}")
        listFails?.let { return failed(it) }
        return CrewsAnswer.Got(InvitationsAnswer.Listed(list, "t"))
    }
    override suspend fun joinInvitation(id: String): CrewsAnswer<JoinedInvitation> {
        note("join $id")
        // As long as an answer takes, for whatever else is pressed meanwhile.
        repeat(5) { yield() }
        return joined
    }
    var marks: CrewsAnswer<Unit>? = null
    override suspend fun mark(id: String, mark: InvitationMark): CrewsAnswer<Unit> = (marks ?: changed).also { note("mark $id ${mark.wire}") }
    override suspend fun startGame(puzzleId: String, crewId: String?): CrewsAnswer<String> =
        started.also { note("start $puzzleId ${crewId ?: "anyone"}") }
}

internal object Sample {
    fun person(id: String, name: String?, slot: Int = 0, asked: Boolean = false, joined: String = "2026-12-22T19:00:00.000Z") =
        CrewPerson(id, name, avatarUrl = null, slot = slot, joinedAt = if (asked) null else joined, asked = asked)

    val maya = person("maya", "Maya Lindqvist", slot = 0)
    val theo = person("theo", "Theo Adeyemi", slot = 1)
    val priya = person("priya", "Priya Raman", slot = 2)
    private val three = listOf(maya, theo, priya)

    fun brief(id: String = "sun", name: String? = "Sunday crew", people: List<CrewPerson> = three) = CrewBrief(id, name, people)

    fun crew(
        id: String = "sun", name: String? = "Sunday crew", people: List<CrewPerson> = three,
        invitations: CrewInvitations = CrewInvitations.On, asked: List<String> = emptyList(), canRemove: String = "maya",
        on: List<CrewPuzzleOn> = emptyList(), making: List<CrewMaking> = emptyList(), lastSolvedAt: String? = null,
    ) = Crew(brief(id, name, people), madeBy = "maya", canRemove, Crew.You(invitations, asked), on, making, lastSolvedAt)

    fun face(id: String = "g", title: String? = "Loose Change") = CrewPuzzleFace(id, title, 3, 3, listOf("..#", "...", "#.."))

    fun on(here: List<String>? = null, inRoom: Boolean = false, startedBy: String = "maya", title: String? = "Loose Change") =
        CrewPuzzleOn(face(title = title), startedBy, "2026-12-22T19:00:00.000Z", here, inRoom)

    val mayaAsks = Invitation.Asker("maya", "Maya", inCrew = true)

    private fun invitation(id: String, crew: CrewBrief, by: Invitation.Asker?, from: String?, subject: Invitation.Subject) =
        Invitation(id, "2026-12-22T19:59:00.000Z", by, crew, from, subject)

    fun puzzle(
        id: String, crew: CrewBrief = brief(), by: Invitation.Asker? = mayaAsks, here: List<String>? = null, from: String? = null,
        filled: BoardFilled? = null,
    ) = invitation(id, crew, by, from, Invitation.Puzzle(face("g-$id"), here, filled))

    fun wait(id: String, words: String? = null, here: List<String> = emptyList()) =
        invitation(id, brief(), mayaAsks, null, Invitation.Wait("w-$id", 9, SlopLevel.MEDIUM, words, here))

    fun making(words: String? = null, inRoom: Boolean = false) =
        CrewMaking("w", "maya", "2026-12-22T19:59:00.000Z", 9, SlopLevel.HARD, words, here = listOf("maya"), inRoom = inRoom)

    fun question(id: String, crew: CrewBrief = brief(), by: Invitation.Asker? = mayaAsks) =
        invitation(id, crew, by, null, Invitation.ToCrew)

    fun waiting(row: Invitation, toast: Boolean = true) = WaitingInvitation(row, toast)

    fun list(
        waiting: List<WaitingInvitation> = emptyList(), passed: List<PassedInvitation> = emptyList(),
        ended: List<EndedInvitation> = emptyList(), notices: List<CrewNotice> = emptyList(),
    ) = Invitations(waiting, passed, ended, notices)
}

/** What is said in a place, or in the heading of the page. */
internal fun CrewsModel.said(at: Place = Place.Heading): String? = places.said[at]?.text
