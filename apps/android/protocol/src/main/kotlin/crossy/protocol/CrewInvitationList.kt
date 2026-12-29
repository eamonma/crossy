// `GET /invitations` and what answers one (PROTOCOL.md section 12d, "The list"). A row of a kind this
// build does not know, or that is over in a way it does not know, is dropped alone: there would be
// nothing true to say about it.

package crossy.protocol

import kotlinx.serialization.Serializable

/** About how full a board is, as an invitation to it says (PROTOCOL.md section 12d, "How full the board is"). INV-6: how
 *  much holds something, and nothing of whether a letter is right. */
public enum class BoardFilled(public val wire: String) {
    QUARTER("quarter"),
    THIRD("third"),
    HALF("half"),
    TWO_THIRDS("twoThirds"),
    THREE_QUARTERS("threeQuarters"),
    NEARLY("nearly"),
    ;

    internal companion object {
        fun of(word: String?): BoardFilled? = entries.firstOrNull { it.wire == word }
    }
}

/** A puzzle someone is invited to, one that is still being made, or the question whether to join a crew. */
public data class Invitation(
    val invitationId: String,
    val askedAt: String,
    /** Null when that account is gone. */
    val askedBy: Asker?,
    val crew: CrewBrief,
    /** The finished room this follows, for someone who is not in the crew. Null for anyone in it. */
    val fromGameId: String?,
    val subject: Subject,
) {
    public data class Asker(
        val userId: String,
        val name: String?,
        /** False when they have left. */
        val inCrew: Boolean,
    )

    public sealed interface Subject

    /** The puzzle, as someone outside its room may see it. */
    public data class Puzzle(
        val face: CrewPuzzleFace,
        /** The crew's people who have the room open. Null when the API could not find out. */
        val here: List<String>?,
        /** About how full the board is. Null when there is too little to say, once the puzzle is over, and for a part
         *  this build does not know. */
        val filled: BoardFilled? = null,
    ) : Subject

    /** A puzzle Slop is still making, as someone invited to its wait may see it: no title and no pattern
     *  (INV-6). When the puzzle lands the same invitation, with the same id, is to the puzzle. */
    public data class Wait(
        val waitingRoomId: String,
        /** Squares a side: 9 or 15. */
        val size: Int,
        val level: SlopLevel,
        /** Null until Slop has read the words and passed them, and always when they are kept. */
        val words: String?,
        /** The crew's people in the waiting room now. */
        val here: List<String>,
    ) : Subject {
        override fun toString(): String = "Wait"
    }

    /** Whether to join the crew. */
    public data object ToCrew : Subject
}

private fun readAsker(o: JsonRead) = Invitation.Asker(o.string("userId"), o.stringOrNull("name"), o.bool("inCrew"))

private fun readWait(o: JsonRead) = Invitation.Wait(
    o.string("waitingRoomId"), o.slopSize("size"), o.slopLevel("level"), o.stringOrNull("words"), o.strings("here"),
)

private fun readInvitation(o: JsonRead) = Invitation(
    invitationId = o.string("invitationId"),
    askedAt = o.time("askedAt"),
    askedBy = o.bodyOrNull("askedBy", ::readAsker),
    crew = o.body("crew", ::readCrewBrief),
    fromGameId = o.stringOrNull("fromGameId"),
    subject = when (o.string("kind")) {
        "puzzle" -> o.body("game") { Invitation.Puzzle(readCrewPuzzleFace(it), it.stringsOrNull("here"), BoardFilled.of(it.textIfAny("filled"))) }
        "wait" -> o.body("wait", ::readWait)
        "crew" -> Invitation.ToCrew
        else -> o.wrong("kind", "a kind this build does not know")
    },
)

public data class WaitingInvitation(
    val invitation: Invitation,
    /** Not yet put aside or seen, on any device. */
    val toast: Boolean,
)

public data class PassedInvitation(
    val invitation: Invitation,
    /** When Not now runs out. Null for a puzzle, made or being made, kept until it is over. */
    val keptUntil: String?,
)

/** Over before they answered. INV-6: it says who solved the puzzle and never opens it. */
public data class EndedInvitation(val invitation: Invitation, val end: End) {
    public sealed interface End {
        public data class Solved(val solve: CrewSolve) : End

        /** [by] is the room's host, when they are one of the crew. */
        public data class Closed(val by: String?) : End
        public data object CrewGone : End
    }
}

private fun readEnded(o: JsonRead): EndedInvitation {
    val invitation = readInvitation(o)
    val how = o.string("how")
    val end = when {
        invitation.subject is Invitation.Puzzle && how == "solved" ->
            EndedInvitation.End.Solved(o.body("solve", ::readCrewSolve))
        invitation.subject is Invitation.Puzzle && how == "closed" ->
            EndedInvitation.End.Closed(o.stringOrNull("closedBy"))
        invitation.subject is Invitation.ToCrew && how == "crewGone" -> EndedInvitation.End.CrewGone
        else -> o.wrong("how", "over in a way this build does not know")
    }
    return EndedInvitation(invitation, end)
}

/** Something home says once about a crew, which is not an invitation. */
public sealed interface CrewNotice {
    public enum class Kind(public val wire: String) { QUIET("quiet"), REMOVED("removed") }

    public val kind: Kind
    public val crewId: String

    /** The id a notice is placed by (vectors/crews/placement.json). */
    public val id: String get() = "${kind.wire}:$crewId"

    /** Invitations have stopped, since three in a row went by. */
    public data class Quiet(val crew: CrewBrief) : CrewNotice {
        override val kind: Kind get() = Kind.QUIET
        override val crewId: String get() = crew.crewId
    }

    /** They were removed. No people: who is in it is no longer theirs to see. */
    public data class Removed(val crew: CrewName) : CrewNotice {
        override val kind: Kind get() = Kind.REMOVED
        override val crewId: String get() = crew.crewId
    }
}

private fun readNotice(o: JsonRead): CrewNotice = when (o.string("kind")) {
    "quiet" -> CrewNotice.Quiet(o.body("crew", ::readCrewBrief))
    "removed" -> CrewNotice.Removed(o.body("crew", ::readCrewName))
    else -> o.wrong("kind", "a kind this build does not know")
}

/** `GET /invitations`: one person's own, newest first in each list. */
public data class Invitations(
    val waiting: List<WaitingInvitation>,
    /** The newest 20. */
    val passed: List<PassedInvitation>,
    val ended: List<EndedInvitation>,
    val notices: List<CrewNotice>,
) {
    public companion object : ReceivedBody<Invitations>("Invitations", { list ->
        Invitations(
            waiting = list.rows("waiting") { WaitingInvitation(readInvitation(it), it.bool("toast")) },
            passed = list.rows("passed") { PassedInvitation(readInvitation(it), it.timeOrNull("keptUntil")) },
            ended = list.rows("ended", ::readEnded),
            notices = list.rows("notices", ::readNotice),
        )
    })
}

/** What a person did with an invitation. */
public enum class InvitationMark(public val wire: String) {
    /** Not now. */
    PASSED("passed"),

    /** Undoes it. */
    WAITING("waiting"),

    /** The banner's cross, or the card seen. */
    ASIDE("aside"),

    /** Home has said that it is over. */
    TOLD("told"),
}

/** `PATCH /invitations/{id}`. */
@Serializable
@ConsistentCopyVisibility
public data class MarkInvitationRequest private constructor(private val mark: String) {
    public constructor(mark: InvitationMark) : this(mark.wire)
}

/** What coming into a room answers. */
public data class JoinedGame(
    val gameId: String,
    /** Null for a role this build does not know. They are in all the same. */
    val role: Role?,
) {
    public companion object : ReceivedBody<JoinedGame>("JoinedGame", ::readJoinedGame)
}

private fun readJoinedGame(o: JsonRead) = JoinedGame(
    o.string("gameId"),
    when (o.string("role")) {
        "host" -> Role.HOST
        "solver" -> Role.SOLVER
        "spectator" -> Role.SPECTATOR
        else -> null
    },
)

/** `POST /crews/join`. */
public data class JoinedCrew(val crewId: String) {
    public companion object : ReceivedBody<JoinedCrew>("JoinedCrew", { JoinedCrew(it.string("crewId")) })
}

/** `POST /invitations/{id}/join`. */
public sealed interface JoinedInvitation {
    public data class Game(val game: JoinedGame) : JoinedInvitation

    /** The puzzle is still being made. */
    public data class WaitingRoom(val waitingRoomId: String) : JoinedInvitation
    public data class IntoCrew(val crewId: String) : JoinedInvitation

    public companion object : ReceivedBody<JoinedInvitation>("JoinedInvitation", { o ->
        o.stringOrNull("crewId")?.let(::IntoCrew)
            ?: o.stringOrNull("waitingRoomId")?.let(::WaitingRoom)
            ?: Game(readJoinedGame(o))
    })
}
