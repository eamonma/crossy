// Asking one person about one clue (PROTOCOL.md section 12h): the Kotlin twin of
// packages/protocol/src/asks/wire.ts and of apps/ios Asks.swift. An ask is a person, a clue and a time, for
// the person asked alone.
//
// INV-6: it carries the clue's own words and no letter, no pattern of a word and no room's invite code. No
// type here has a field for any of those, and a field nobody knows is dropped.

@file:OptIn(ExperimentalSerializationApi::class)

package crossy.protocol

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** One of a puzzle's clues, by its number and direction. */
@Serializable
public data class ClueName(
    @Serializable(with = WireIntSerializer::class) val number: Int,
    val direction: Direction,
)

/** Whether a clue is filled in: every square of its word holds a value (vectors/asks/filled.json). It says
 *  nothing of whether the letters are right (INV-6). */
public fun isFilledIn(cells: List<Int>, filled: Set<Int>): Boolean = cells.isNotEmpty() && cells.all { it in filled }

/** `POST /games/{id}/asks`: the person asked, and about which clue. The answer is `204` and nothing else. */
@Serializable
public data class AskRequest(
    val userId: String,
    val clue: ClueName,
    /** Whether the clue is filled in on the asker's own live board. Null says nothing. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val filled: Boolean? = null,
)

/** `POST /games/{id}/asks/visited`, the reader has been on a clue and left it, or left the room; and
 *  `POST /games/{id}/asks/dismissed`, they are done with what they were asked about it. */
@Serializable
public data class EndAsksRequest(
    val clue: ClueName,
    /** The latest ask about it that this app had. */
    val askedAt: String,
)

/** `PATCH /games/{id}/asks`: the caller's own switch for one room. */
@Serializable
public data class MuteAsksRequest(val notifications: String) {
    public companion object {
        public fun of(muted: Boolean): MuteAsksRequest = MuteAsksRequest(if (muted) "muted" else "on")
    }
}

/** Whoever asked. */
public data class Asker(
    val userId: String,
    /** Null for an account that has not chosen a name, which the app reads "Someone". */
    val name: String?,
    val avatarUrl: String?,
    /** The colour the room keeps for them (section 12g). Null for a seat from before rooms kept one. */
    val slot: Int?,
)

private fun readAsker(o: JsonRead) = Asker(
    userId = o.string("userId"),
    name = o.stringOrNull("name"),
    avatarUrl = o.stringOrNull("avatarUrl"),
    // A colour nobody knows is no colour, and never costs the ask.
    slot = try {
        o.intOrNull("slot")?.takeIf { it in RoomColour.SLOTS }
    } catch (_: SerializationException) {
        null
    },
)

/** One ask. */
public data class ClueAsk(
    val clue: ClueName,
    /** The clue's words, without its runs. */
    val text: String,
    val by: Asker,
    /** The last time they asked it. */
    val askedAt: String,
    /** The clue was filled in then, so the ask waits until the reader has been on the clue. */
    val wasFilled: Boolean = false,
) {
    public fun isGone(visited: String): Boolean = isGone(wasFilled, askedAt, visited)

    /** Whether it is over because its reader dismissed the clue, [dismissed] being the latest ask they had. */
    public fun isDismissed(dismissed: String): Boolean = isDismissed(askedAt, dismissed)

    public companion object {
        /** Any ask as late as the last one this app had, its clue filled in or not (vectors/asks/standing.json,
         *  `dismissed`). Another may have come since, and that one waits. */
        public fun isDismissed(askedAt: String, dismissed: String): Boolean {
            val asked = WireTime.milliseconds(askedAt) ?: return false
            val last = WireTime.milliseconds(dismissed) ?: return false
            return asked <= last
        }

        /** Whether an ask is over because the reader has been on its clue (vectors/asks/standing.json, `visited`).
         *  Only one whose clue was filled in when they were asked, and only as late as the last one this app had. */
        public fun isGone(wasFilled: Boolean, askedAt: String, visited: String): Boolean = wasFilled && isDismissed(askedAt, visited)
    }
}

private fun JsonRead.direction(key: String): Direction = when (string(key)) {
    "across" -> Direction.ACROSS
    "down" -> Direction.DOWN
    else -> wrong(key, "not a direction")
}

private fun readClueAsk(o: JsonRead): ClueAsk {
    val (clue, text) = o.body("clue") { ClueName(it.int("number"), it.direction("direction")) to it.string("text") }
    // A server from before a filled clue could be asked about does not say.
    return ClueAsk(clue, text, o.body("by", ::readAsker), o.time("askedAt"), wasFilled = o.has("wasFilled") && o.bool("wasFilled"))
}

/** `GET /games/{id}/asks`: what waits for the caller in one room, newest first. */
public data class RoomAsks(
    /** Their own switch for this room. Nobody else is told. */
    val muted: Boolean,
    val asks: List<ClueAsk>,
) {
    public companion object : ReceivedBody<RoomAsks>("RoomAsks", ::readRoomAsks)
}

private fun readRoomAsks(o: JsonRead) = RoomAsks(o.bool("muted"), o.rows("asks", ::readClueAsk))

/** A room somebody is asked in. */
public data class AskedRoom(
    val face: CrewPuzzleFace,
    /** The room's own name; `face.title` is the puzzle's. */
    val name: String?,
    /** The caller has a seat in it. Without one, `POST /games/{id}/asks/join` is the way in. */
    val inRoom: Boolean,
    val muted: Boolean,
    val asks: List<ClueAsk>,
)

/** `GET /asks`: everything that waits for the caller, the room asked in last first. */
public data class Asks(val rooms: List<AskedRoom>) {
    public companion object : ReceivedBody<Asks>("Asks", { list ->
        Asks(
            list.rows("rooms") {
                val waiting = readRoomAsks(it)
                AskedRoom(readCrewPuzzleFace(it), it.stringOrNull("name"), it.bool("inRoom"), waiting.muted, waiting.asks)
            },
        )
    })
}

/** `POST /games/{id}/asks/join`. */
public data class AskJoined(val gameId: String) {
    public companion object : ReceivedBody<AskJoined>("AskJoined", { AskJoined(it.string("gameId")) })
}

/** Somebody asked the person on this connection about a clue (section 6). Sent to that person's own
 *  connections and to nobody else's. No `seq`, never in a snapshot and never recorded. */
@Serializable
public data class AskedNotice(
    /** Whoever asked. */
    val by: String,
    val clue: ClueName,
    @Serializable(with = WireInstantSerializer::class) val askedAt: String,
    /** The clue was filled in when it was asked about. */
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) @Serializable(with = WireFlagSerializer::class) val wasFilled: Boolean = false,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    public companion object { public const val WIRE_TYPE: String = "asked" }
}

/** A JSON true or false. kotlinx reads a quoted "true" as true from a tree, which the other decoders refuse. */
public object WireFlagSerializer : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("crossy.protocol.WireFlag", PrimitiveKind.BOOLEAN)

    override fun deserialize(decoder: Decoder): Boolean {
        if (decoder !is JsonDecoder) return decoder.decodeBoolean()
        val value = (decoder.decodeJsonElement() as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
        return value ?: throw SerializationException("true or false is required (PROTOCOL.md §3)")
    }

    override fun serialize(encoder: Encoder, value: Boolean): Unit = encoder.encodeBoolean(value)
}

/** A time, kept as the wire has it once it is known to be one. */
public object WireInstantSerializer : KSerializer<String> {
    override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("crossy.protocol.WireInstant", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): String = decoder.decodeString().also {
        if (WireTime.milliseconds(it) == null) throw SerializationException("a time is required (PROTOCOL.md §3)")
    }

    override fun serialize(encoder: Encoder, value: String): Unit = encoder.encodeString(value)
}
