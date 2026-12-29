package crossy.ui.asks

import crossy.protocol.AskRequest
import crossy.protocol.AskedRoom
import crossy.protocol.Asker
import crossy.protocol.Asks
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.Clues
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.Direction
import crossy.protocol.RoomAsks
import crossy.protocol.RoomColour
import crossy.protocol.VisitedAskRequest
import crossy.ui.ArrivalFailure
import crossy.ui.RosterMember

/** A room to ask in: three by three, with 1 Across, 4 Across and 5 Across over 1 Down, 2 Down and 3 Down. */
internal object AskSample {
    val puzzle = ClientPuzzle(
        rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
        clues = Clues(
            across = listOf(Clue(1, "Sharp turn", listOf(0, 1, 2)), Clue(4, "Cat's cry", listOf(3, 4, 5)), Clue(5, "Not at home", listOf(6, 7, 8))),
            down = listOf(Clue(1, "Hinge joint", listOf(0, 3, 6)), Clue(2, "Tea, in Tours", listOf(1, 4, 7)), Clue(3, "Long story", listOf(2, 5, 8))),
        ),
    )
    val clues = AskClues(puzzle)
    val fourAcross = ClueName(4, Direction.ACROSS)
    val oneDown = ClueName(1, Direction.DOWN)

    fun member(id: String, name: String = id, connected: Boolean = false, isSpectator: Boolean = false, slot: Int = 0) =
        RosterMember(id, name, RoomColour.wire(slot), null, isHost = false, isSpectator, connected, cursor = null)

    fun person(id: String, joined: Boolean = true, asked: Boolean = false) =
        CrewPerson(id, id, null, slot = 3, joinedAt = if (joined) "2026-12-01T10:00:00Z" else null, asked = asked)

    fun crew(id: String, vararg people: CrewPerson) = Crew(
        CrewBrief(id, null, people.toList()), madeBy = "me", canRemove = "me",
        Crew.You(CrewInvitations.On, emptyList()), on = emptyList(), lastSolvedAt = null,
    )

    fun time(second: Int) = "2026-12-27T20:00:%02d.000Z".format(java.util.Locale.ROOT, second)

    fun ask(clue: ClueName, by: String, name: String? = "Greg Olsen", at: Int = 0, wasFilled: Boolean = false, text: String = "") =
        ClueAsk(clue, text, Asker(by, name, null, slot = 4), time(at), wasFilled)

    fun ask(number: Int, direction: Direction, by: String, name: String? = "Greg Olsen", at: Int = 0, wasFilled: Boolean = false, text: String = "") =
        ask(ClueName(number, direction), by, name, at, wasFilled, text)

    fun room(gameId: String, vararg asks: ClueAsk, inRoom: Boolean = true, muted: Boolean = false, title: String? = "Loose Change") =
        AskedRoom(CrewPuzzleFace(gameId, title, 3, 3, listOf("..#", "...", "#..")), name = null, inRoom, muted, asks.toList())
}

/** The room's routes, answered from what the test says. */
internal class AskStandIn(var waits: RoomAsks? = RoomAsks(muted = false, asks = emptyList())) : AskPort {
    var refuses: ArrivalFailure? = null
    var mutes = true
    var takesVisits = true
    val asked = mutableListOf<AskRequest>()
    val visited = mutableListOf<VisitedAskRequest>()
    val muted = mutableListOf<Boolean>()
    var reads = 0

    /** Runs while a read is out. */
    var whileReading: () -> Unit = {}

    override suspend fun waiting(): RoomAsks? {
        reads += 1
        whileReading()
        return waits
    }

    override suspend fun ask(userId: String, clue: ClueName, filled: Boolean?): ArrivalFailure? {
        asked += AskRequest(userId, clue, filled)
        return refuses
    }

    override suspend fun visited(clue: ClueName, askedAt: String): Boolean {
        visited += VisitedAskRequest(clue, askedAt)
        return takesVisits
    }

    override suspend fun mute(muted: Boolean): Boolean {
        this.muted += muted
        return mutes
    }
}

/** Home's routes, answered from what the test says. */
internal class AskHomeStandIn(vararg rooms: AskedRoom) : AskHomePort {
    var answer: AsksAnswer? = AsksAnswer.Listed(Asks(rooms.toList()), "t")
    var refuses: ArrivalFailure? = null
    var mutes = true
    val tags = mutableListOf<String?>()
    val joined = mutableListOf<String>()
    val muted = mutableListOf<String>()

    fun has(vararg rooms: AskedRoom) {
        answer = AsksAnswer.Listed(Asks(rooms.toList()), "t")
    }

    override suspend fun asks(tag: String?): AsksAnswer? {
        tags += tag
        return answer
    }

    override suspend fun join(gameId: String): ArrivalFailure? {
        joined += gameId
        return refuses
    }

    override suspend fun mute(muted: Boolean, gameId: String): Boolean {
        this.muted += "$gameId $muted"
        return mutes
    }
}
