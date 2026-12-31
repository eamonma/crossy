// Made-up crews for the crews lab: a stand-in for the section 12d routes that keeps what a press did for as
// long as the lab runs. The same people and states as iOS FixtureCrews, so the two apps are reviewed on
// the same crews.

package crossy.app

import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.BoardFilled
import crossy.protocol.Crew
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.PuzzleIn
import crossy.protocol.RoomCrew
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.LabSolved
import crossy.protocol.CrewBrief
import crossy.protocol.CrewGames
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewLinkPerson
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewMaking
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewName
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPage
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewPuzzleOn
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewSolve
import crossy.protocol.CrewTiles
import crossy.protocol.CrewToken
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.protocol.InvitationMark
import crossy.protocol.Invitations
import crossy.protocol.JoinedGame
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.MakeCrewRequest
import crossy.protocol.PassedInvitation
import crossy.protocol.Role
import crossy.protocol.SlopLevel
import crossy.protocol.WaitingInvitation
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsFailure
import crossy.ui.crews.CrewsPort
import crossy.ui.crews.InvitationsAnswer
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** [state]: empty, none, one, three, unnamed, question, solved, passed, quiet, arriving, making, slop (two crews
 *  have a puzzle being made and nobody was invited). [count]: how many
 *  are in the first crew. [laid]: how many puzzles lie round its table. [name]: null for the usual, "none" for no name, "long" for 40 characters.
 *  [filled]: how full the board of an invitation's puzzle is. [shows]: how many of the three crews there are. */
internal class FixtureCrews(
    private val state: String, count: Int = 4, name: String? = null, hardNames: Boolean = false, private val laid: Int = 0,
    private val filled: BoardFilled? = null, shows: Int = 3,
) : CrewsPort {
    private val ids = listOf("maya", "theo", "priya", "lena", "jun", "bea", "sam", "ines", "ravi", "wes", "dot")
    private val names =
        if (hardNames) listOf(
            "Wilhelmina Cholmondeley-Featherstone", "the quick brown fox", "李小龙", "X", "🦊🌈✨", "Bartholomew Montgomery-Fitzgerald",
            "Maximiliana Konstantinopoulou", "Ines Duarte", "Wolfeschlegelsteinhausenbergerdorff", "Wes Clarke", "Dot Moreau",
        ) else listOf(
            "Maya Lindqvist", "Theo Adeyemi", "Priya Raman", "Lena Fischer", "Jun Ito", "Bea Costa", "Sam Reyes", "Ines Duarte",
            "Ravi Patel", "Wes Clarke", "Dot Moreau",
        )
    private val slots = listOf(0, 1, 2, 3, 8, 11, 10, 5, 4, 7, 9)
    private val born = System.currentTimeMillis()
    private var made = 0
    private var crewList: List<Crew> = emptyList()
    private var list = Invitations(emptyList(), emptyList(), emptyList(), emptyList())

    fun nameOf(id: String): String = names.getOrNull(ids.indexOf(id)) ?: "Ada Lovelace"

    /** Their colour in the crew, as a room of the crew's sends it (PROTOCOL.md 12d, Colours). */
    fun colorOf(id: String): String = "#%06x".format(slots.getOrNull(ids.indexOf(id)) ?: YOUR_SLOT)

    private fun time(hoursAgo: Double) = Instant.ofEpochMilli(born - (hoursAgo * 3_600_000).toLong()).toString()
    private fun person(i: Int) = CrewPerson(ids[i], names[i], null, slots[i], time(400.0 - i), asked = false)
    private val me = CrewPerson(YOU, "Ada Lovelace", null, YOUR_SLOT, time(390.0), asked = false)

    /** These people and the reader, who sits after the second. */
    private fun people(vararg indices: Int) = indices.map(::person).toMutableList().also { it.add(minOf(2, it.size), me) }.toList()

    private fun face(id: String, title: String) = CrewPuzzleFace(
        id, title, 15, 15,
        listOf(
            ".......##......", ".......#.......", ".......#.......", "...#.....##....", "....##....##...", ".....##....#...",
            "......#.....###", "#......#......#", "###.....#......", "...#....##.....", "...##....##....", "....##.....#...",
            ".......#.......", ".......#.......", "......##.......",
        ),
    )

    private fun crew(id: String, name: String?, people: List<CrewPerson>, solved: Double? = 48.0) = Crew(
        CrewBrief(id, name, people), people[0].userId, people[0].userId, Crew.You(CrewInvitations.On, emptyList()), emptyList(),
        lastSolvedAt = solved?.let(::time),
    )

    private fun making(by: String, inRoom: Boolean) =
        CrewMaking(FixtureSlop.ROOM, by, time(0.02), 9, SlopLevel.MEDIUM, "birds of the north", here = listOf(by), inRoom = inRoom)

    private fun asker(i: Int) = Invitation.Asker(ids[i], names[i], inCrew = true)
    private fun puzzle(id: String, crew: Crew, title: String, by: Int, vararg here: String) =
        Invitation(id, time(0.1), asker(by), crew.brief, null, Invitation.Puzzle(face("g-$id", title), here.toList(), filled))

    init {
        val called = when (name) {
            "long" -> "The Thursday Night Crossword Association"
            "none" -> null
            else -> "Sunday crew"
        }
        val sun = crew("sun", called, people(*IntArray(maxOf(1, count - 1)) { it }))
        val lunch = crew("lunch", "Lunch minis", people(7, 4), solved = 26.0)
        val plain = crew("plain", null, people(1, 2, 3), solved = 190.0)
        if (state != "empty") {
            crewList = listOf(sun, lunch, plain).take(shows)
            val first = puzzle("p1", sun, "Loose Change", 0, "maya", "priya")
            val asking = CrewBrief("asking", null, listOf(person(8), person(9), person(10), me.copy(joinedAt = null, asked = true)))
            val question = Invitation("q1", time(0.3), asker(8), asking, null, Invitation.ToCrew)
            fun waits(vararg rows: Invitation) = list.copy(waiting = rows.map { WaitingInvitation(it, toast = true) })
            list = when (state) {
                "one", "arriving" -> waits(first)
                "three" -> waits(first, puzzle("p2", lunch, "Tuesday mini", 7, "ines", "jun"), question)
                "making" -> waits(
                    Invitation(
                        "w1", time(0.02), asker(0), sun.brief, null,
                        Invitation.Wait(FixtureSlop.ROOM, 9, SlopLevel.MEDIUM, "birds of the north", here = listOf("maya", "theo")),
                    ),
                )
                "unnamed" -> waits(puzzle("p3", plain, "Slow Burn", 1, "theo"))
                "question" -> waits(question).also { crewList = emptyList() }
                "solved" -> list.copy(
                    ended = listOf(
                        EndedInvitation(first, EndedInvitation.End.Solved(CrewSolve(2460.0, listOf("maya", "theo", "priya"), 0))),
                    ),
                )
                "passed" -> list.copy(passed = listOf(PassedInvitation(first, null)))
                "quiet" -> list.copy(notices = listOf(CrewNotice.Quiet(lunch.brief), CrewNotice.Removed(CrewName("x", "Night owls"))))
                else -> list
            }
            if (state == "slop") {
                putOn(first)
                change("sun") { it.copy(making = listOf(making("maya", inRoom = false))) }
                change("lunch") { it.copy(making = listOf(making(YOU, inRoom = true))) }
            }
            for (row in list.waiting.map { it.invitation } + list.passed.map { it.invitation }) putOn(row)
        }
    }

    /** The crew's own page says what its invitation says. */
    private fun putOn(row: Invitation) {
        (row.subject as? Invitation.Wait)?.let { wait ->
            val making = CrewMaking(wait.waitingRoomId, row.askedBy!!.userId, row.askedAt, wait.size, wait.level, wait.words, wait.here, inRoom = false)
            change(row.crew.crewId) { it.copy(making = listOf(making)) }
        }
        val game = row.subject as? Invitation.Puzzle ?: return
        change(row.crew.crewId) { it.copy(on = listOf(CrewPuzzleOn(game.face, row.askedBy!!.userId, row.askedAt, game.here, inRoom = false))) }
    }

    /** The first crew, whose room the lab opens. */
    val sunday: CrewBrief get() = crewList.first().brief
    fun brief(crewId: String): CrewBrief? = crewList.firstOrNull { it.crewId == crewId }?.brief

    private fun change(crewId: String, body: (Crew) -> Crew): CrewsAnswer<Crew> {
        crewList = crewList.map { if (it.crewId == crewId) body(it) else it }
        return crewList.firstOrNull { it.crewId == crewId }?.let { CrewsAnswer.Got(it) }
            ?: CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_NOT_FOUND))
    }

    private suspend fun <T> soon(answer: () -> T): CrewsAnswer<T> {
        delay(250)
        return CrewsAnswer.Got(answer())
    }

    override suspend fun crews() = soon { crewList }

    override suspend fun crew(crewId: String): CrewsAnswer<CrewPage> {
        delay(250)
        val crew = (change(crewId) { it } as? CrewsAnswer.Got)?.value ?: return CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_NOT_FOUND))
        val by = crew.people.filter { !it.asked }.take(4).map { it.userId }
        withContext(Dispatchers.Default) { solved(crewId) }?.let {
            val first = it.games(without = takenOut)
            return CrewsAnswer.Got(CrewPage(crew.copy(lastSolvedAt = it.last), CrewLink("https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA"), first.games, first.nextBefore))
        }
        val games = if (crew.lastSolvedAt == null) emptyList() else
            listOf(Triple("Small Hours", 48.0, 2460.0), Triple("The Night Bus", 190.0, 4320.0), Triple("Second Breakfast", 260.0, 380.0))
                .map { (title, ago, seconds) -> CrewPuzzleSolved(face("s-$title", title), CrewSolve(seconds, by, 0), time(ago), open = true, canRemovePuzzle = title != "The Night Bus") }
                .filter { it.face.gameId !in takenOut }
        return CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA"), games, null))
    }

    override suspend fun crewGames(crewId: String, before: String) =
        soon { solved(crewId)?.games(before = before, without = takenOut) ?: CrewGames(emptyList(), null) }

    /** What the first four of a crew have solved, where the lab was asked for a floor. */
    @Synchronized
    private fun solved(crewId: String): LabSolved? = known.getOrPut(crewId) {
        val people = crewList.firstOrNull { it.crewId == crewId }?.people.orEmpty().filter { !it.asked }.take(4)
        if (laid == 0 || people.size < 4) null else LabSolved(laid, people, now = Instant.ofEpochMilli(born))
    }
    private val known = HashMap<String, LabSolved?>()

    /** A floor of made-up puzzles, solved by the first four of the crew, or a server that has no stones. */
    override suspend fun crewTiles(crewId: String, before: Int?): CrewsAnswer<CrewTiles> {
        delay(400)
        return CrewsAnswer.Got(withContext(Dispatchers.Default) { solved(crewId)?.tiles(before) } ?: CrewTiles(emptyList(), stones = null, nextBefore = null))
    }

    private fun asked(id: String, slot: Int) =
        CrewPerson(id, names.getOrNull(ids.indexOf(id)) ?: id.replaceFirstChar { it.uppercaseChar() }, null, slot, null, asked = true)

    override suspend fun makeCrew(body: MakeCrewRequest) = soon {
        made += 1
        val people = body.people.orEmpty().mapIndexed { i, id -> asked(id, i) }
        Crew(
            CrewBrief("made-$made", body.name, listOf(me) + people), YOU, YOU, Crew.You(CrewInvitations.On, people.map { it.userId }),
            emptyList(), lastSolvedAt = body.fromGameId?.let { time(0.0) },
        ).also { crewList = listOf(it) + crewList }.let { CrewAndPuzzle(it, put(body.fromGameId, it)) }
    }

    /** The crew each room's puzzle was added to, by game. */
    private val puzzles = HashMap<String, String>()
    private val takenOut = HashSet<String>()

    /** How a press to add a puzzle or invite a crew goes: one, first (another crew was before), not, busy, or offline. */
    var adds: String = "one"

    /** A puzzle in no crew joins this one. */
    private fun put(gameId: String?, crew: Crew): PuzzleIn {
        if (gameId == null || adds == "not") return PuzzleIn.Nowhere
        val first = if (adds == "first") crewList.firstOrNull { it.crewId != crew.crewId } else null
        val has = crewList.firstOrNull { it.crewId == puzzles[gameId] } ?: first ?: crew
        puzzles[gameId] = has.crewId
        return PuzzleIn.InCrew(RoomCrew(has.brief, mayRemove))
    }

    override suspend fun removePuzzle(gameId: String, crewId: String) = soon {
        puzzles.remove(gameId, crewId)
        takenOut += gameId
        Unit
    }

    /** The reader may take the room's puzzle out of its crew. */
    var mayRemove = true

    /** A room whose puzzle is the first crew's already. */
    fun has(gameId: String): RoomCrew = RoomCrew(sunday, mayRemove).also { puzzles[gameId] = it.crewId }

    /** The presses to add a puzzle and to invite a crew to one go alike. */
    override suspend fun inviteCrew(gameId: String, crewId: String): CrewsAnswer<CrewAndPuzzle> {
        delay(250)
        if (adds == "offline") return CrewsAnswer.Failed(CrewsFailure(CrewsFailure.Why.Offline))
        if (adds == "busy") return CrewsAnswer.Failed(CrewsFailure(CrewsFailure.Why.Busy))
        val crew = crewList.first { it.crewId == crewId }
        return CrewsAnswer.Got(CrewAndPuzzle(crew, put(gameId, crew)))
    }

    override suspend fun room(gameId: String) =
        soon { CrewRoom(crewList.firstOrNull { it.crewId == puzzles[gameId] }?.let { RoomCrew(it.brief, mayRemove) }) }

    override suspend fun addPeople(crewId: String, body: AddPeopleRequest): CrewsAnswer<CrewAndPuzzle> {
        delay(250)
        if (adds == "offline") return CrewsAnswer.Failed(CrewsFailure(CrewsFailure.Why.Offline))
        return when (val now = change(crewId) { crew -> crew.copy(brief = crew.brief.copy(people = crew.people + body.people.map { asked(it, 9) })) }) {
            is CrewsAnswer.Got -> CrewsAnswer.Got(CrewAndPuzzle(now.value, put(body.fromGameId, now.value)))
            is CrewsAnswer.Failed -> now
        }
    }

    override suspend fun nameCrew(crewId: String, name: String?): CrewsAnswer<Crew> {
        delay(250)
        if ((name?.length ?: 0) > 40) return CrewsAnswer.Failed(CrewsFailure(APIErrorCode.NAME_TOO_LONG))
        return change(crewId) { it.copy(brief = it.brief.copy(name = name)) }
    }

    override suspend fun updateMe(crewId: String, body: CrewMeRequest) = soon {
        body.invitations?.let { word ->
            change(crewId) { it.copy(you = it.you.copy(invitations = if (word == "on") CrewInvitations.On else CrewInvitations.Muted)) }
        }
        list = list.copy(notices = list.notices.filter { it.crewId != crewId })
    }

    override suspend fun leave(crewId: String) = soon { crewList = crewList.filter { it.crewId != crewId } }
    override suspend fun remove(userId: String, crewId: String) = soon {
        change(crewId) { crew -> crew.copy(brief = crew.brief.copy(people = crew.people.filter { it.userId != userId })) }
        Unit
    }
    override suspend fun newLink(crewId: String) = soon { CrewLink("https://crossy.party/crew/aB4nq0aVt8Lx2cYb7RkQzB") }
    override suspend fun joinPuzzle(gameId: String, crewId: String) = soon { gameId }
    override suspend fun joinMaking(waitingRoomId: String, crewId: String) = soon<JoinedSlop> { JoinedSlop.WaitingRoom(waitingRoomId) }

    /** The token's last letter chooses: R replaced, N not found, F full, D denied on Join. */
    override suspend fun linkView(token: CrewToken): CrewsAnswer<CrewLinkView> = when (token.value.last()) {
        'R' -> CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_LINK_REPLACED))
        'N' -> CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_LINK_NOT_FOUND))
        else -> soon { CrewLinkView("Sunday crew", List(3) { CrewLinkPerson(names[it], it) }, full = token.value.last() == 'F') }
    }

    override suspend fun joinCrew(token: CrewToken): CrewsAnswer<String> =
        if (token.value.last() == 'D') CrewsAnswer.Failed(CrewsFailure(APIErrorCode.DENIED)) else soon { "sun" }

    // One that comes while the reader is looking.
    override suspend fun invitations(tag: String?): CrewsAnswer<InvitationsAnswer> {
        val early = state == "arriving" && System.currentTimeMillis() - born < 12_000
        return CrewsAnswer.Got(InvitationsAnswer.Listed(if (early) list.copy(waiting = emptyList()) else list, null))
    }

    override suspend fun joinInvitation(id: String): CrewsAnswer<JoinedInvitation> {
        delay(250)
        val row = (list.waiting.map { it.invitation } + list.passed.map { it.invitation }).firstOrNull { it.invitationId == id }
            ?: return CrewsAnswer.Failed(CrewsFailure(APIErrorCode.INVITATION_ENDED, how = "solved"))
        list = list.copy(
            waiting = list.waiting.filter { it.invitation.invitationId != id }, passed = list.passed.filter { it.invitation.invitationId != id },
        )
        (row.subject as? Invitation.Wait)?.let { return CrewsAnswer.Got(JoinedInvitation.WaitingRoom(it.waitingRoomId)) }
        val game = row.subject as? Invitation.Puzzle
            ?: run {
                val people = row.crew.people.map { if (it.userId == YOU) me else it }
                crewList = listOf(crew(row.crew.crewId, row.crew.name, people, solved = null)) + crewList
                return CrewsAnswer.Got(JoinedInvitation.IntoCrew(row.crew.crewId))
            }
        return CrewsAnswer.Got(JoinedInvitation.Game(JoinedGame(game.face.gameId, Role.SOLVER)))
    }

    override suspend fun mark(id: String, mark: InvitationMark): CrewsAnswer<Unit> {
        val waiting = list.waiting.firstOrNull { it.invitation.invitationId == id }
        val passed = list.passed.firstOrNull { it.invitation.invitationId == id }
        list = when (mark) {
            InvitationMark.PASSED ->
                if (waiting == null) list
                else list.copy(waiting = list.waiting - waiting, passed = listOf(PassedInvitation(waiting.invitation, null)) + list.passed)
            InvitationMark.WAITING ->
                if (passed == null) list
                else list.copy(waiting = listOf(WaitingInvitation(passed.invitation, false)) + list.waiting, passed = list.passed - passed)
            InvitationMark.ASIDE -> list.copy(waiting = list.waiting.map { if (it == waiting) it.copy(toast = false) else it })
            InvitationMark.TOLD -> list.copy(ended = list.ended.filter { it.invitation.invitationId != id })
        }
        return CrewsAnswer.Got(Unit)
    }

    override suspend fun startGame(puzzleId: String, crewId: String?) = soon { "fixture-started" }

    companion object {
        const val YOU = "ada"
        private const val YOUR_SLOT = 6
    }
}
