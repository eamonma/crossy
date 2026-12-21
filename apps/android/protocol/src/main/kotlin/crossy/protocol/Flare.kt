// The flare (PROTOCOL.md §5, §6, §9): a player saying "I am here, look at me", a call to the room
// to discuss one clue. Twin of packages/protocol/src/flare.ts's two shapes and of apps/ios
// Flare.swift. The codec checks shape only, with moveCursor's rules for `cell` and `direction`;
// every rule past shape (the square, the role, the status, one per person per 5 seconds) is the
// session's, which no phone runs. vectors/flare/receive.json pins the notice; FlareWireTests reads it.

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
import kotlinx.serialization.json.intOrNull

/**
 * Point the room at a square and a direction (PROTOCOL.md §5, §9). Host or solver, ongoing games
 * only. Presence family: no commandId, no seq, no error reply. It moves no cursor.
 */
@Serializable
public data class FlareMessage(
    @Serializable(with = WireIntSerializer::class) val cell: Int,
    val direction: Direction,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    public companion object { public const val WIRE_TYPE: String = "flare" }
}

/**
 * Another member flared (PROTOCOL.md §6, §9). Sent to every connection but the one that flared,
 * screen seats included. Never in a snapshot and never recorded: fan-out, then gone. It carries no
 * letters (INV-6); the word comes from `cell` and `direction` and the puzzle the phone holds.
 */
@Serializable
public data class FlareNotice(
    val userId: String,
    @Serializable(with = WireIntSerializer::class) val cell: Int,
    val direction: Direction,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    public companion object { public const val WIRE_TYPE: String = "flare" }
}

/**
 * A JSON number that is a whole integer, the twin of the codec's `asInt`. kotlinx reads a quoted
 * "7" as 7 when it decodes from a tree, which codec.ts and the Swift decoder both refuse; this
 * refuses it too, so a flare with a string `cell` is malformed on every device
 * (vectors/flare/receive.json).
 */
public object WireIntSerializer : KSerializer<Int> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("crossy.protocol.WireInt", PrimitiveKind.INT)

    override fun deserialize(decoder: Decoder): Int {
        if (decoder !is JsonDecoder) return decoder.decodeInt()
        val primitive = decoder.decodeJsonElement() as? JsonPrimitive
        val value = primitive?.takeIf { !it.isString }?.intOrNull
        return value ?: throw SerializationException("an integer is required (PROTOCOL.md §3)")
    }

    override fun serialize(encoder: Encoder, value: Int): Unit = encoder.encodeInt(value)
}
