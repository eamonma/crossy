// The crews routes' bodies (PROTOCOL.md section 12d): the Kotlin twin of
// packages/protocol/src/crews/wire.ts, read as read.ts beside it reads them. Times stay ISO 8601
// strings (WireTime compares them).
//
// INV-6: a crew's puzzle is seen by people who are not in its room and may still want to solve it. No
// type here has a field for a letter, a clue or a room's invite code. A mask holding anything but
// squares does not read, and a field nobody knows is dropped.
//
// A crew's link and what somebody typed for Slop are nobody's to read in a log (INV-S11), so whatever
// holds one says only its own name when it is printed.

package crossy.protocol

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

/** The limits of section 12d. */
public object CrewLimits {
    /** The most chairs a crew has: its people and the questions not yet answered. */
    public const val CHAIRS: Int = 12

    /** The most crews one person is in. */
    public const val CREWS_EACH: Int = 20
}

/** The names in [MeResponse.features] this app looks for. Any other is ignored. */
public object AccountFeature {
    public const val CREWS: String = "crews"
    public const val SLOP: String = "slop"
    public const val STUDIO: String = "studio"
}

// MARK: - The link

/** The secret in a crew's link: 128 random bits as 22 characters of base64url. */
public class CrewToken private constructor(public val value: String) {
    override fun equals(other: Any?): Boolean = other is CrewToken && other.value == value
    override fun hashCode(): Int = value.hashCode()
    override fun toString(): String = "CrewToken"

    public companion object {
        private val shape = Regex("[A-Za-z0-9_-]{22}")

        /** Null for a string that could not be one, which is then sent nowhere. */
        public fun of(text: String): CrewToken? = if (shape.matches(text)) CrewToken(text) else null
    }
}

/** A crew's link, whole, to share. */
public data class CrewLink(val address: String) {
    override fun toString(): String = "CrewLink"
}

// MARK: - People

/** Someone with a chair at the table. */
@Serializable
public data class CrewPerson(
    val userId: String,
    /** Null for an account that has not chosen a name, which the app reads "Someone". */
    val name: String?,
    val avatarUrl: String?,
    /** Their colour in this crew, a roster slot from 0 to 11. */
    val slot: Int,
    /** Null for someone who has not answered. */
    val joinedAt: String?,
    /** They have been asked and have not come in. Never says whether they have pressed Not now. */
    val asked: Boolean,
)

private fun JsonRead.slot(key: String): Int = int(key).also { if (it !in 0 until 12) wrong(key, "not a colour") }

internal fun readCrewPerson(o: JsonRead): CrewPerson = CrewPerson(
    userId = o.string("userId"),
    name = o.stringOrNull("name"),
    avatarUrl = o.stringOrNull("avatarUrl"),
    slot = o.slot("slot"),
    joinedAt = o.timeOrNull("joinedAt"),
    asked = o.bool("asked"),
)

/** A crew as it is named and drawn beside something else. */
@Serializable
public data class CrewBrief(
    val crewId: String,
    /** Null when nobody named it. The app then says its people (`crossy.crews.crewTitle`). */
    val name: String?,
    /** In the order their chairs were set. */
    val people: List<CrewPerson>,
)

internal fun readCrewBrief(o: JsonRead): CrewBrief =
    CrewBrief(o.string("crewId"), o.stringOrNull("name"), o.rows("people", ::readCrewPerson))

/** `crew` of `GET /games/{id}`: the crew a room's puzzle is in, for somebody in it. */
public data class RoomCrew(
    val brief: CrewBrief,
    /** The reader may take the puzzle out of the crew. False from a server that has no way to. */
    val canRemovePuzzle: Boolean,
) {
    public val crewId: String get() = brief.crewId
    public val people: List<CrewPerson> get() = brief.people
}

internal fun readRoomCrew(o: JsonRead): RoomCrew = RoomCrew(readCrewBrief(o), o.boolOrNull("canRemovePuzzle") ?: false)

/** A crew by its name alone: on a row of `GET /games`, and for somebody removed from it. */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
public data class CrewName(
    val crewId: String,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val name: String? = null,
)

internal fun readCrewName(o: JsonRead): CrewName = CrewName(o.string("crewId"), o.stringOrNull("name"))

// MARK: - Puzzles

/** A puzzle as someone outside its room may see it: its name and its pattern of black squares. */
public data class CrewPuzzleFace(
    val gameId: String,
    val title: String?,
    val rows: Int,
    val cols: Int,
    /** `#` a black square and `.` a white one, a string for each row. */
    val mask: List<String>,
)

internal fun readCrewPuzzleFace(o: JsonRead): CrewPuzzleFace {
    val face = CrewPuzzleFace(o.string("gameId"), o.stringOrNull("title"), o.int("rows"), o.int("cols"), o.strings("mask"))
    if (!isMask(face.mask, face.rows, face.cols)) o.wrong("mask", "not a pattern")
    return face
}

/** A crew's puzzle that is being solved. */
public data class CrewPuzzleOn(
    val face: CrewPuzzleFace,
    val startedBy: String,
    val startedAt: String,
    /** The crew's people who have the room open. Null when the API could not find out, which is not
     *  nobody. */
    val here: List<String>?,
    /** The caller has a seat in the room. */
    val inRoom: Boolean,
)

private fun readCrewPuzzleOn(o: JsonRead) = CrewPuzzleOn(
    readCrewPuzzleFace(o), o.string("startedBy"), o.time("startedAt"), o.stringsOrNull("here"), o.bool("inRoom"),
)

/** A puzzle Slop is making for a crew. INV-6: no title and no pattern, which are the waiting room's for
 *  whoever comes in. */
public data class CrewMaking(
    val waitingRoomId: String,
    /** A user id. */
    val askedBy: String,
    val askedAt: String,
    /** Squares a side: 9 or 15. */
    val size: Int,
    val level: SlopLevel,
    /** Null until Slop has read the words and passed them, and always when they are kept. */
    val words: String?,
    /** The crew's people in the waiting room now. */
    val here: List<String>,
    /** The caller is in the waiting room. */
    val inRoom: Boolean,
) {
    override fun toString(): String = "CrewMaking"
}

private fun readCrewMaking(o: JsonRead) = CrewMaking(
    waitingRoomId = o.string("waitingRoomId"),
    askedBy = o.string("askedBy"),
    askedAt = o.time("askedAt"),
    size = o.slopSize("size"),
    level = o.slopLevel("level"),
    words = o.stringOrNull("words"),
    here = o.strings("here"),
    inRoom = o.bool("inRoom"),
)

/** How a puzzle was solved, as someone who was not there may know it. */
public data class CrewSolve(
    /** Active seconds, or the wall clock for a room from before they were counted. Null if unknown. */
    val seconds: Double?,
    /** Which of the crew's people had a seat when it was solved. */
    val by: List<String>,
    /** How many others had one. They are not named. */
    val others: Int,
)

internal fun readCrewSolve(o: JsonRead): CrewSolve = CrewSolve(o.doubleOrNull("seconds"), o.strings("by"), o.int("others"))

/** One of "Puzzles together". */
public data class CrewPuzzleSolved(
    val face: CrewPuzzleFace,
    val solve: CrewSolve,
    val completedAt: String,
    /** The caller has a seat in the room and can go in. */
    val open: Boolean,
    /** The caller may take the puzzle out of the crew. False from a server that has no way to. */
    val canRemovePuzzle: Boolean = false,
)

private fun readCrewPuzzleSolved(o: JsonRead) =
    CrewPuzzleSolved(readCrewPuzzleFace(o), readCrewSolve(o), o.time("completedAt"), o.bool("open"), o.boolOrNull("canRemovePuzzle") ?: false)

// MARK: - Crews

/** What a person's switch says. About the caller alone, and told to nobody else. */
public sealed interface CrewInvitations {
    public data object On : CrewInvitations
    public data object Muted : CrewInvitations

    /** Invitations have stopped, since three in a row went by. */
    public data object Quiet : CrewInvitations

    /** Something a newer server says. The crew still reads. */
    public data class Other(val word: String) : CrewInvitations
}

public data class Crew(
    val brief: CrewBrief,
    /** Who made it, who may have left since. */
    val madeBy: String,
    /** Who can remove people: whoever has been in longest. */
    val canRemove: String,
    val you: You,
    /** Puzzles being solved, newest first. */
    val on: List<CrewPuzzleOn>,
    /** Puzzles being made, newest first. */
    val making: List<CrewMaking> = emptyList(),
    val lastSolvedAt: String?,
) {
    public val crewId: String get() = brief.crewId
    public val name: String? get() = brief.name
    public val people: List<CrewPerson> get() = brief.people

    public data class You(
        val invitations: CrewInvitations,
        /** The people the caller asked who have not answered, and may take back. */
        val asked: List<String>,
    )
}

private fun readYou(o: JsonRead) = Crew.You(
    invitations = when (val word = o.string("invitations")) {
        "on" -> CrewInvitations.On
        "muted" -> CrewInvitations.Muted
        "quiet" -> CrewInvitations.Quiet
        else -> CrewInvitations.Other(word)
    },
    // A server from before people could be added does not say.
    asked = o.stringsOrNull("asked").orEmpty(),
)

internal fun readCrew(o: JsonRead): Crew = Crew(
    brief = readCrewBrief(o),
    madeBy = o.string("madeBy"),
    canRemove = o.string("canRemove"),
    you = o.body("you", ::readYou),
    on = o.rows("on", ::readCrewPuzzleOn),
    // A server from before a crew could wait together does not say.
    making = if (o.has("making")) o.rows("making", ::readCrewMaking) else emptyList(),
    lastSolvedAt = o.timeOrNull("lastSolvedAt"),
)

/** `GET /crews`: the caller's, most recently played first. */
public data class CrewList(val crews: List<Crew>) {
    public companion object : ReceivedBody<CrewList>("CrewList", { CrewList(it.rows("crews", ::readCrew)) })
}

/** `GET /crews/{id}/games`: solved puzzles, newest first, ten at a time. */
public data class CrewGames(
    val games: List<CrewPuzzleSolved>,
    /** Pass it as `before` for the next page. Null on the last. */
    val nextBefore: String?,
) {
    public companion object : ReceivedBody<CrewGames>("CrewGames", ::readCrewGames)
}

private fun readCrewGames(o: JsonRead) = CrewGames(o.rows("games", ::readCrewPuzzleSolved), o.timeOrNull("nextBefore"))

/** `GET /crews/{id}`: the crew's page. */
public data class CrewPage(
    val crew: Crew,
    /** Only this and a new link's answer carry it. */
    val link: CrewLink,
    /** The ten latest. */
    val games: List<CrewPuzzleSolved>,
    val nextBefore: String?,
) {
    public companion object : ReceivedBody<CrewPage>("CrewPage", { o ->
        val page = readCrewGames(o)
        CrewPage(o.body("crew", ::readCrew), CrewLink(o.string("link")), page.games, page.nextBefore)
    })
}

/** Which crew has the puzzle of a finished room. */
public sealed interface PuzzleIn {
    public data class InCrew(val crew: RoomCrew) : PuzzleIn

    /** None that the caller is in. There may be another, and they are not told. */
    public data object Nowhere : PuzzleIn

    /** A server from before puzzles could be added by themselves does not say. */
    public data object Unsaid : PuzzleIn
}

/** `POST /crews`, `POST /crews/{id}/people`. */
public data class CrewAndPuzzle(
    val crew: Crew,
    /** Where the puzzle of `fromGameId` is now. Another press may have put it in another crew. */
    val puzzleIn: PuzzleIn,
) {
    public companion object : ReceivedBody<CrewAndPuzzle>("CrewAndPuzzle", { o ->
        CrewAndPuzzle(
            o.body("crew", ::readCrew),
            if (o.has("puzzleIn")) o.bodyOrNull("puzzleIn", ::readRoomCrew)?.let(PuzzleIn::InCrew) ?: PuzzleIn.Nowhere else PuzzleIn.Unsaid,
        )
    })
}

/** `PATCH /crews/{id}`. */
public data class CrewAnswer(val crew: Crew) {
    public companion object : ReceivedBody<CrewAnswer>("CrewAnswer", { CrewAnswer(it.body("crew", ::readCrew)) })
}

/** `POST /crews/{id}/link`. */
public data class CrewLinkAnswer(val link: CrewLink) {
    public companion object :
        ReceivedBody<CrewLinkAnswer>("CrewLinkAnswer", { CrewLinkAnswer(CrewLink(it.string("link"))) })
}

/** `GET /crews/link/{token}`, to anyone who holds the link, signed out included. */
public data class CrewLinkView(
    val name: String?,
    /** The people in it, not those only asked: they have not said they are part of this. */
    val people: List<CrewLinkPerson>,
    /** No chair is free. */
    val full: Boolean,
) {
    public companion object : ReceivedBody<CrewLinkView>("CrewLinkView", { o ->
        CrewLinkView(o.stringOrNull("name"), o.rows("people", ::readCrewLinkPerson), o.bool("full"))
    })
}

/** No id and no picture: a picture's address can be made from an email. */
public data class CrewLinkPerson(val name: String?, val slot: Int)

private fun readCrewLinkPerson(o: JsonRead) =
    // A server from before `name` sends only the other.
    CrewLinkPerson(o.stringOrNull(if (o.has("name")) "name" else "firstName"), o.slot("slot"))

// MARK: - Requests

/** `POST /crews`. People can only be asked from a finished room, so `people` needs `fromGameId`. */
@Serializable
public data class MakeCrewRequest(
    val name: String? = null,
    val fromGameId: String? = null,
    val people: List<String>? = null,
)

/** `POST /crews/{id}/people`: ask people from a finished room into a crew that exists. */
@Serializable
public data class AddPeopleRequest(
    val fromGameId: String,
    /** May be empty: the puzzle then joins the crew's and nobody is asked. */
    val people: List<String>,
)

/** `PATCH /crews/{id}`. Null takes the name off, and is sent as null: leaving it out would not, so the
 *  field has no default. */
@Serializable
public data class NameCrewRequest(val name: String?)

/** `PATCH /crews/{id}/me`: the switch, or that home has said something. One or the other. */
@Serializable
@ConsistentCopyVisibility
public data class CrewMeRequest private constructor(
    val invitations: String? = null,
    val seen: String? = null,
) {
    public companion object {
        public fun invitations(on: Boolean): CrewMeRequest = CrewMeRequest(invitations = if (on) "on" else "muted")
        public fun seen(kind: CrewNotice.Kind): CrewMeRequest = CrewMeRequest(seen = kind.wire)
    }
}

/** `POST /crews/join`. */
@Serializable
@ConsistentCopyVisibility
public data class JoinCrewRequest private constructor(private val token: String) {
    public constructor(token: CrewToken) : this(token.value)

    override fun toString(): String = "JoinCrewRequest"
}
