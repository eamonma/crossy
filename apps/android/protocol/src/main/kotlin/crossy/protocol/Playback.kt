// Room playback (PROTOCOL.md §9a): the room's place in the replay of a completed game. One
// presence-family command (`movePlayback`), one notice (`playback`), one snapshot field
// (`board.playback`), and the count of screen seats the room paces by (`screens`, §12b). Twin of
// packages/protocol/src/playback.ts and the `screens` notice in seat.ts, and of apps/ios
// Playback.swift. No time, no speed, no schedule: a position is a row and a state.
//
// The codec checks shape only, as codec.ts does: the patterns of `fp` and `nonce`, the range of
// `row`, a scrub's `paused` and where a word may go are the session's step (`stepPlayback`), which
// drops what it refuses. A cue must carry `since` and `playing` and never `word`; a touch ignores
// `since`, whatever it holds.

@file:OptIn(ExperimentalSerializationApi::class)

package crossy.protocol

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

/** Whether the room is playing on from `row` or resting on it (PROTOCOL.md §9a). */
@Serializable
public enum class PlaybackState {
    @SerialName("playing") PLAYING,
    @SerialName("paused") PAUSED,
}

/**
 * What kind of touch a `movePlayback` is (PROTOCOL.md §9a): `press` (play, pause, a step, "play from
 * here for everyone"), `scrub` (an interim position under a finger), `release` (the finger lifts),
 * `cue` (the pacing device reached a pick's row or the end while playing).
 */
@Serializable
public enum class PlaybackVia {
    @SerialName("press") PRESS,
    @SerialName("scrub") SCRUB,
    @SerialName("release") RELEASE,
    @SerialName("cue") CUE,
}

/**
 * One word of the puzzle, shown on the room's screens (PROTOCOL.md §9a): a clue's direction and
 * number. Only ever on a paused state; it names a clue and carries no letters (INV-6). Unknown
 * fields inside it are ignored like any other (§3).
 */
@Serializable
public data class PlaybackWord(
    val dir: Direction,
    val num: Int,
)

/**
 * The room's playback, `board.playback` (PROTOCOL.md §4, §9a). `rev` is per game actor, 1 on the
 * first accepted change and +1 on each after, independent of `seq`; `touchRev` is the `rev` of the
 * last accepted press, scrub or release. `fp` is the fingerprint of the log rows the room is anchored
 * to and `row` an index into them. `by` is the member whose touch made this state; a cue never
 * changes it. `word` is the word `by` is showing, absent when none is (never `null` on the wire): an
 * absent-optional field, so a null re-encodes absent.
 */
@Serializable
public data class RoomPlayback(
    val rev: Int,
    val touchRev: Int,
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val by: String,
    val word: PlaybackWord? = null,
)

/**
 * Move the room's replay (PROTOCOL.md §5, §9a). Presence family: no `commandId`, no `seq`, no error
 * reply, and never re-sent (§9a, "Nothing is re-sent"). A touch (`press`, `scrub`, `release`)
 * carries no `since` and may carry `word` (the step keeps it only on a paused press); a cue always
 * carries `playing` and `since`, the `rev` of the playback it paces, and never `word`. Built through
 * [touch] or [cue]; the constructor refuses a shape the codec would refuse. `nonce` comes back on
 * the sender's own `playback` notice.
 */
@Serializable(with = MovePlaybackSerializer::class)
public data class MovePlaybackMessage(
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val via: PlaybackVia,
    val nonce: String,
    val since: Int? = null,
    val word: PlaybackWord? = null,
) {
    init {
        if (via == PlaybackVia.CUE) {
            require(state == PlaybackState.PLAYING) { "a cue carries playing (PROTOCOL.md §9a)" }
            require(since != null) { "a cue carries since (PROTOCOL.md §9a)" }
            require(word == null) { "a cue carries no word (PROTOCOL.md §9a)" }
        } else {
            require(since == null) { "a touch carries no since (PROTOCOL.md §9a)" }
        }
    }

    public val type: String get() = WIRE_TYPE

    public companion object {
        public const val WIRE_TYPE: String = "movePlayback"

        /** A press, scrub or release. `word` shows a word on the room's screens: a paused press only. */
        public fun touch(
            fp: String,
            row: Int,
            state: PlaybackState,
            via: PlaybackVia,
            nonce: String,
            word: PlaybackWord? = null,
        ): MovePlaybackMessage {
            require(via != PlaybackVia.CUE) { "a touch is a press, scrub or release" }
            return MovePlaybackMessage(fp, row, state, via, nonce, since = null, word = word)
        }

        /** The pacing device's cue: always playing, with `since` its `lastRev`. */
        public fun cue(fp: String, row: Int, since: Int, nonce: String): MovePlaybackMessage =
            MovePlaybackMessage(fp, row, PlaybackState.PLAYING, PlaybackVia.CUE, nonce, since = since)
    }
}

/** The wire shape of `movePlayback`, before the touch-or-cue rules. `since` stays raw JSON until
 *  `via` says whether it is read at all: a touch ignores it whatever it holds. */
@Serializable
private data class MovePlaybackWire(
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val via: PlaybackVia,
    val nonce: String,
    val since: JsonElement? = null,
    val word: PlaybackWord? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = MovePlaybackMessage.WIRE_TYPE,
)

/**
 * The codec's `decodeMovePlayback`, twinned: a touch drops whatever `since` it holds, a cue with
 * `paused`, without `since` or with `word` is malformed. Encoding writes `since` on a cue only and
 * `word` only when present.
 */
public object MovePlaybackSerializer : KSerializer<MovePlaybackMessage> {
    private val wire = MovePlaybackWire.serializer()

    override val descriptor: SerialDescriptor = wire.descriptor

    override fun deserialize(decoder: Decoder): MovePlaybackMessage {
        val w = decoder.decodeSerializableValue(wire)
        if (w.via != PlaybackVia.CUE) {
            return MovePlaybackMessage(w.fp, w.row, w.state, w.via, w.nonce, since = null, word = w.word)
        }
        if (w.state != PlaybackState.PLAYING) throw SerializationException("state: a cue carries \"playing\" (PROTOCOL.md §9a)")
        if (w.word != null) throw SerializationException("word: a cue carries no word (PROTOCOL.md §9a)")
        val since = (w.since as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
            ?: throw SerializationException("since: a cue carries an integer since (PROTOCOL.md §9a)")
        return MovePlaybackMessage(w.fp, w.row, w.state, w.via, w.nonce, since = since)
    }

    override fun serialize(encoder: Encoder, value: MovePlaybackMessage) {
        encoder.encodeSerializableValue(
            wire,
            MovePlaybackWire(value.fp, value.row, value.state, value.via, value.nonce, value.since?.let(::JsonPrimitive), value.word),
        )
    }
}

/**
 * The room's replay moved (PROTOCOL.md §6, §9a): the new state plus the command's `via` and
 * `nonce`. Sent to every connection of the room, the sender's included. Ordered by `rev` alone,
 * never by `seq`: a client applies it iff `rev > lastRev`, and a jump in `rev` never causes a
 * `requestSync` (§7). `word` is present iff the new state carries one.
 */
@Serializable
public data class PlaybackMessage(
    val rev: Int,
    val touchRev: Int,
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val by: String,
    val via: PlaybackVia,
    val nonce: String,
    val word: PlaybackWord? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    /** The room this notice puts the playback in: the notice less `type`, `via` and `nonce`. */
    public val playback: RoomPlayback get() = RoomPlayback(rev, touchRev, fp, row, state, by, word)

    public companion object { public const val WIRE_TYPE: String = "playback" }
}

/**
 * The announced number of connected screen seats with the play-log entitlement changed
 * (PROTOCOL.md §6, §12b): `count` is the new `board.screens`. Pacing goes by it (§9a).
 */
@Serializable
public data class ScreensMessage(
    @Serializable(with = NonNegativeIntSerializer::class) val count: Int,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    public companion object { public const val WIRE_TYPE: String = "screens" }
}

/** A non-negative integer, the twin of the codec's `asNonNegativeInt` (`screens`, `count`). */
public object NonNegativeIntSerializer : KSerializer<Int> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("crossy.protocol.NonNegativeInt", PrimitiveKind.INT)

    override fun deserialize(decoder: Decoder): Int {
        val value = decoder.decodeInt()
        if (value < 0) throw SerializationException("a count must not be negative (PROTOCOL.md §4)")
        return value
    }

    override fun serialize(encoder: Encoder, value: Int): Unit = encoder.encodeInt(value)
}
