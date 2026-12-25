// What a crew's bodies need of Slop's (PROTOCOL.md section 12e): the size and the level of a puzzle
// being made, and what coming into its waiting room answers.

package crossy.protocol

public enum class SlopLevel(public val wire: String) {
    EASY("easy"),
    MEDIUM("medium"),
    HARD("hard"),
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
