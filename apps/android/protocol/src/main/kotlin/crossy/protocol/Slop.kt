// The Slop routes' bodies (PROTOCOL.md section 12e): the Kotlin twin of packages/protocol/src/slop/wire.ts,
// read as read.ts beside it reads them. Times stay ISO 8601 strings.
//
// INV-6: while a puzzle is being made the server knows its letters and its clues, and nobody is told one
// before the game. No type here has a field for either, or for a room's invite code. A pattern holding
// anything but squares is no pattern, and a field nobody knows is dropped.
//
// What somebody typed may be private, so nothing that holds the words is printed (INV-S11).

package crossy.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// MARK: - The link

/** The secret in a waiting room's link: 128 random bits as 22 characters of base64url, as a crew's is. */
public class SlopToken private constructor(public val value: String) {
    override fun equals(other: Any?): Boolean = other is SlopToken && other.value == value
    override fun hashCode(): Int = value.hashCode()
    override fun toString(): String = "SlopToken"

    public companion object {
        /** Null for a string that could not be one, which is then sent nowhere. */
        public fun of(text: String): SlopToken? = CrewToken.of(text)?.let { SlopToken(it.value) }

        /** The token at the end of a waiting room's link, whole as the server writes it. */
        public fun ofLink(link: String): SlopToken? = of(link.substringAfterLast('/'))
    }
}

// MARK: - Asking

@Serializable
public enum class SlopLevel(public val wire: String) {
    @SerialName("easy") EASY("easy"),
    @SerialName("medium") MEDIUM("medium"),
    @SerialName("hard") HARD("hard"),
    ;

    public companion object {
        public fun fromWire(word: String): SlopLevel? = entries.firstOrNull { it.wire == word }
    }
}

internal fun JsonRead.slopLevel(key: String): SlopLevel =
    SlopLevel.fromWire(string(key)) ?: wrong(key, "a level this build does not know")

/** Squares a side: 9 or 15. */
internal fun JsonRead.slopSize(key: String): Int = int(key).also { if (it != 9 && it != 15) wrong(key, "not a size") }

/** `POST /crews/{id}/slop/{waitingRoomId}/join`, `POST /slop/link/{token}/join`: the waiting room, or the
 *  game the puzzle has become. */
public sealed interface JoinedSlop {
    public data class WaitingRoom(val waitingRoomId: String) : JoinedSlop
    public data class Game(val gameId: String) : JoinedSlop

    public companion object : ReceivedBody<JoinedSlop>("JoinedSlop", ::readJoinedSlop)
}

internal fun readJoinedSlop(o: JsonRead): JoinedSlop =
    o.stringOrNull("gameId")?.let(JoinedSlop::Game) ?: JoinedSlop.WaitingRoom(o.string("waitingRoomId"))

/** `POST /slop/rooms`, `POST /slop/rooms/{id}/asks`. */
@Serializable
@ConsistentCopyVisibility
public data class AskSlopRequest private constructor(
    val words: String,
    /** Squares a side: 9 or 15. */
    val size: Int,
    val level: SlopLevel,
    /** Only true is a choice: null leaves the choice open. */
    val wordsPrivate: Boolean? = null,
    /** The crew that is asked with it (section 12d, "A puzzle being made"). Only for a new waiting room. */
    val crewId: String? = null,
) {
    /** [keepsWords]: keep the words from the friends in the room. */
    public constructor(words: String, size: Int, level: SlopLevel, keepsWords: Boolean, crewId: String? = null) :
        this(words, size, level, wordsPrivate = true.takeIf { keepsWords }, crewId)

    val keepsWords: Boolean get() = wordsPrivate == true

    override fun toString(): String = "AskSlopRequest"
}

/** `GET /slop/asking`: whether this person can ask now. A hint: the ask itself decides. */
public data class SlopAsking(
    val can: Boolean,
    /** `running`, `closed`, `dayFull` or `busy`. Null when they can. One this app does not know is still a no. */
    val why: String? = null,
    /** The first time they can ask for another, when `left` is 0. */
    val nextAt: String? = null,
    /** How many more they can ask for now. Null for an account that is not counted. */
    val left: Int? = null,
) {
    public companion object : ReceivedBody<SlopAsking>("SlopAsking", { o ->
        SlopAsking(o.bool("can"), o.stringOrNull("why"), o.timeOrNull("nextAt"), o.intOrNull("left"))
    })
}

/** `PATCH /slop/rooms/{id}/me`. Null takes the square back, and is sent as null, so there is no default. */
@Serializable
public data class SlopStartRequest(val start: Int?)

/** `PATCH /slop/asks/{id}`, the one part of an ask this app changes. */
@Serializable
public data class SlopKeepWordsRequest(val wordsPrivate: Boolean)

// MARK: - The waiting room

public data class SlopPerson(
    val userId: String,
    /** Null for an account that has not chosen a name. */
    val name: String?,
    val avatarUrl: String? = null,
    val here: Boolean = true,
    /** The square they picked to start on, row by row from 0. */
    val start: Int? = null,
)

/** Where an ask has got to. [READY] is the game made. [STOPPED], [FAILED] and [REFUSED] are the end. */
public enum class SlopState(public val wire: String) {
    QUEUED("queued"),
    WORDS("words"),
    GRID("grid"),
    CLUES("clues"),
    CHECKS("checks"),
    READY("ready"),
    STOPPED("stopped"),
    FAILED("failed"),
    REFUSED("refused"),
}

public enum class SlopWhyFailed(public val wire: String) {
    NO_CROSSWORD("noCrossword"),
    UNFINISHED("unfinished"),
}

/** A pattern the grid builder tried. */
public data class SlopTry(
    /** Which try it was, from 1. */
    val n: Int,
    /** `#` a black square and `.` a white one, a string for each row. */
    val mask: List<String>,
)

/** The latest ask of a waiting room, as far as its reader may know it. */
public data class SlopAsk(
    val askId: String,
    val size: Int = 9,
    val level: SlopLevel = SlopLevel.MEDIUM,
    /** The middle time of recent puzzles of this size. Null until enough have been made to say. */
    val usuallySeconds: Double? = null,
    val state: SlopState = SlopState.QUEUED,
    /** Why it failed, and null otherwise. */
    val why: SlopWhyFailed? = null,
    /** How many asks are in the line before this one. */
    val ahead: Int = 0,
    /** What was typed. Null when this reader may not read it, or may not yet. */
    val words: String? = null,
    /** The words are kept to the person who asked. */
    val wordsPrivate: Boolean = false,
    /** To the person who asked alone: the words name someone, which is why they are kept unless shown. */
    val namesSomeone: Boolean = false,
    val title: String? = null,
    val idea: String? = null,
    /** What Slop made of words it would not take as they were. */
    val turned: String? = null,
    /** The last few patterns tried, in order. */
    val tries: List<SlopTry> = emptyList(),
    /** The pattern of the puzzle, once settled. */
    val mask: List<String>? = null,
    /** How many clues that pattern has. */
    val entries: Int? = null,
) {
    override fun toString(): String = "SlopAsk"

    public companion object : ReceivedBody<SlopAsk>("SlopAsk", ::readSlopAsk)
}

/** `GET /slop/rooms/{id}`, and all that any screen is sent before the game. */
public data class SlopWait(
    val waitingRoomId: String,
    /** The link, whole, to share. It ends in a secret. */
    val link: String,
    /** Who asked. */
    val host: String,
    /** In the order they came. */
    val people: List<SlopPerson>,
    val ask: SlopAsk,
    /** The game the puzzle became. Everyone in [people] when it was made has a seat in it. */
    val gameId: String? = null,
    /** The waiting room's crew, to a reader in it. Null for a room of no crew, and for anyone else, who is
     *  not told there is one. */
    val crew: CrewBrief? = null,
) {
    override fun toString(): String = "SlopWait"

    public companion object : ReceivedBody<SlopWait>("SlopWait", ::readSlopWait)
}

private fun readSlopWait(o: JsonRead) = SlopWait(
    waitingRoomId = o.string("waitingRoomId"),
    link = o.string("link"),
    host = o.string("host"),
    people = o.rows("people") {
        SlopPerson(it.string("userId"), it.stringOrNull("name"), it.stringOrNull("avatarUrl"), it.bool("here"), it.intOrNull("start"))
    },
    ask = o.body("ask", ::readSlopAsk),
    gameId = o.stringOrNull("gameId"),
    crew = o.bodyOrNull("crew", ::readCrewBrief),
)

private fun readSlopAsk(o: JsonRead): SlopAsk {
    val size = o.slopSize("size")
    fun pattern(mask: List<String>?) = mask?.takeIf { isMask(it, size, size) }
    val settled = pattern(o.stringsOrNull("mask"))
    return SlopAsk(
        askId = o.string("askId"),
        size = size,
        level = o.slopLevel("level"),
        usuallySeconds = o.doubleOrNull("usuallySeconds"),
        // One this build has never heard of reads as the first there is, so an older app waits.
        state = o.stringOrNull("state").let { state -> SlopState.entries.firstOrNull { it.wire == state } } ?: SlopState.WORDS,
        why = o.stringOrNull("why").let { why -> SlopWhyFailed.entries.firstOrNull { it.wire == why } },
        ahead = o.int("ahead"),
        words = o.stringOrNull("words"),
        wordsPrivate = o.bool("wordsPrivate"),
        namesSomeone = o.bool("namesSomeone"),
        title = o.stringOrNull("title"),
        idea = o.stringOrNull("idea"),
        turned = o.stringOrNull("turned"),
        tries = o.rows("tries") { row -> SlopTry(row.int("n"), pattern(row.strings("mask")) ?: row.wrong("mask", "not a pattern")) },
        mask = settled,
        // A count of clues belongs to a pattern.
        entries = if (settled == null) null else o.intOrNull("entries"),
    )
}

// MARK: - What the link opens

/** `GET /slop/link/{token}`, to anyone who holds the link, signed out included. No id, no picture. */
public data class SlopLinkView(
    val state: State,
    /** Names, whole, null for an account without one. [host] is also null when that account is gone. */
    val host: String?,
    /** Who is waiting, then who has a seat, then who had one when the puzzle was solved. */
    val people: List<String?>,
    val title: String? = null,
    val words: String? = null,
    val wordsPrivate: Boolean = false,
) {
    public enum class State(public val wire: String) {
        WAITING("waiting"),
        ON("on"),
        SOLVED("solved"),
        CLOSED("closed"),
        NEVER_MADE("neverMade"),
    }

    override fun toString(): String = "SlopLinkView"

    public companion object : ReceivedBody<SlopLinkView>("SlopLinkView", { o ->
        SlopLinkView(
            state = o.string("state").let { state -> State.entries.firstOrNull { it.wire == state } } ?: o.wrong("state", "no state of ours"),
            host = o.stringOrNull("host"),
            people = o.stringsWithNulls("people"),
            title = o.stringOrNull("title"),
            words = o.stringOrNull("words"),
            wordsPrivate = o.bool("wordsPrivate"),
        )
    })
}
