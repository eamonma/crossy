// What an Android phone is sent of a room its person is away from (PROTOCOL.md section 12a, "On an Android
// phone"), read as vectors/live-activity/android-read.json says, and the clock that is drawn beside it. The
// twin of iOS IslandContentState and IslandPresentation's clock.
//
// It carries counts only, never a letter or a square (INV-6), and names nobody: the app has the names.

package crossy.protocol

import kotlinx.serialization.SerializationException

public data class LiveRoomMessage(
    val gameId: String,
    val event: Event,
    /** When it was sent, in milliseconds. Messages do not come in order. */
    val at: Long,
    /** On an [Event.END]: until when a solved room's last word stands. */
    val until: Long?,
    /** Who has the room open, four at most and in the room's order. Null for somebody with no id. */
    val here: List<String?>,
    val filled: Int,
    val total: Int,
    val status: GameStatus,
) {
    public enum class Event {
        UPDATE,

        /** The puzzle is solved: the one that makes a sound. */
        FINISH,

        /** Nothing more comes of this room. */
        END,
    }

    public companion object {
        /** The value of `about` in the data of a room's message. */
        public const val ABOUT: String = "room"

        /** Null for a message that is not about a room, or that this app cannot place. A status it does not know
         *  is a room still going, as on the iPhone. */
        public fun of(data: Map<String, String>): LiveRoomMessage? {
            if (data["about"] != ABOUT) return null
            val event = when (data["event"]) {
                "update" -> Event.UPDATE
                "finish" -> Event.FINISH
                "end" -> Event.END
                else -> return null
            }
            val at = data["at"]?.let(WireTime::milliseconds) ?: return null
            val gameId = data["gameId"]?.takeIf { it.isNotEmpty() } ?: return null
            return try {
                val state = JsonRead.of(ProtocolJson.parseToJsonElement(data["state"] ?: return null), "state")
                LiveRoomMessage(
                    gameId = gameId,
                    event = event,
                    at = at,
                    until = data["until"]?.let(WireTime::milliseconds),
                    here = state.rows("pucks") { puck -> Puck(puck.stringOrNull("userId"), puck.bool("connected")) }
                        .filter { it.isConnected }.map { it.userId },
                    filled = state.int("filled"),
                    total = state.int("total"),
                    status = when (state.string("status")) {
                        "completed" -> GameStatus.COMPLETED
                        "abandoned" -> GameStatus.ABANDONED
                        else -> GameStatus.ONGOING
                    },
                )
            } catch (_: SerializationException) {
                null
            }
        }
    }

    private class Puck(val userId: String?, val isConnected: Boolean)
}

/** How long a room has been going, coarser as it gets older (vectors/live-activity/clock-schedule.json). */
public sealed interface ElapsedClock {
    /** The system ticks it, by the second. */
    public data object Ticking : ElapsedClock

    /** As it is when it is drawn, and until it is drawn again. */
    public data class Still(val reading: String) : ElapsedClock

    public companion object {
        private const val HOUR = 3_600L
        private const val DAY = 24 * HOUR
        private const val WEEK = 7 * DAY

        public fun at(ageSeconds: Long): ElapsedClock = when {
            ageSeconds < HOUR -> Ticking
            ageSeconds < DAY -> Still("${ageSeconds / HOUR}:${(ageSeconds % HOUR / 60).toString().padStart(2, '0')}")
            ageSeconds < WEEK -> Still("${ageSeconds / DAY} d")
            else -> Still("∞")
        }
    }
}
