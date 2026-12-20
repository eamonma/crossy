// Screen options (PROTOCOL.md §9b): what the room's TV shows on demand, the open clues and the join
// code. One presence-family command (`setScreenOptions`), one notice (`screenOptions`) and one
// snapshot field (`board.screenOptions`). Twin of packages/protocol/src/screen-options.ts and its
// codec, and of apps/ios ScreenOptions.swift: shape only. A flag present and not a boolean (a
// string "true", a number, a null) is malformed; a command with neither flag still decodes, for the
// session's step to drop.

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
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * `board.screenOptions` (PROTOCOL.md §4, §9b): the room's two switches, plus its invite code while
 * the join code is on, so a TV that never saw the lobby can draw the QR. `inviteCode` is absent
 * whenever `joinCode` is false, never null.
 */
@Serializable
public data class BoardScreenOptions(
    /** The TV hands its screen to the clues that still have an empty square. */
    @Serializable(with = StrictBooleanSerializer::class) val openClues: Boolean,
    /** The TV shows the room's join QR and its code. */
    @Serializable(with = StrictBooleanSerializer::class) val joinCode: Boolean,
    val inviteCode: String? = null,
) {
    public companion object {
        /** Both off: where every room starts, what an older server's absent field reads as, and
         *  what a game that is not ongoing reports (§9b). */
        public val OFF: BoardScreenOptions = BoardScreenOptions(openClues = false, joinCode = false)
    }
}

/**
 * Turn what the room's TV shows on or off (PROTOCOL.md §5, §9b). Presence family: no `commandId`,
 * no `seq`, no error reply. Each flag is optional and one left out keeps its value, so two members
 * flipping different switches never undo each other. A flag left out is never sent.
 */
@Serializable(with = SetScreenOptionsSerializer::class)
public data class SetScreenOptionsMessage(
    val openClues: Boolean? = null,
    val joinCode: Boolean? = null,
) {
    public companion object { public const val WIRE_TYPE: String = "setScreenOptions" }
}

/**
 * A member changed the room's screen options (PROTOCOL.md §6, §9b): the new `board.screenOptions`.
 * Sent to every connection of the room, the sender's included, and applied as it arrives: there is
 * no ordering number.
 */
@Serializable
public data class ScreenOptionsMessage(
    @Serializable(with = StrictBooleanSerializer::class) val openClues: Boolean,
    @Serializable(with = StrictBooleanSerializer::class) val joinCode: Boolean,
    val inviteCode: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val type: String = WIRE_TYPE,
) {
    /** The room's options this notice sets: the notice less `type`. */
    public val options: BoardScreenOptions get() = BoardScreenOptions(openClues, joinCode, inviteCode)

    public companion object { public const val WIRE_TYPE: String = "screenOptions" }
}

/** A JSON `true` or `false`, and nothing else: the codec's `asBoolean`. kotlinx reads a quoted
 *  "true" as a boolean on its own, which the wire calls malformed. */
public object StrictBooleanSerializer : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("crossy.protocol.StrictBoolean", PrimitiveKind.BOOLEAN)

    override fun deserialize(decoder: Decoder): Boolean {
        val input = decoder as? JsonDecoder ?: return decoder.decodeBoolean()
        return strictBoolean(input.decodeJsonElement() as? JsonPrimitive, "a flag")
    }

    override fun serialize(encoder: Encoder, value: Boolean): Unit = encoder.encodeBoolean(value)
}

private fun strictBoolean(p: JsonPrimitive?, what: String): Boolean {
    if (p == null || p.isString) throw SerializationException("$what must be a boolean (PROTOCOL.md §9b)")
    return p.booleanOrNull ?: throw SerializationException("$what must be a boolean (PROTOCOL.md §9b)")
}

/** The codec's `decodeSetScreenOptions`, twinned: each flag, when present, is a boolean; unknown
 *  fields are not carried; a flag left out is absent on the wire, never null. */
public object SetScreenOptionsSerializer : KSerializer<SetScreenOptionsMessage> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("crossy.protocol.SetScreenOptionsMessage")

    override fun deserialize(decoder: Decoder): SetScreenOptionsMessage {
        val input = decoder as? JsonDecoder
            ?: throw SerializationException("SetScreenOptionsMessage decodes from JSON only")
        val obj = input.decodeJsonElement() as? JsonObject
            ?: throw SerializationException("setScreenOptions must be a JSON object (PROTOCOL.md §3)")
        fun flag(key: String): Boolean? =
            if (key !in obj) null else strictBoolean(obj[key] as? JsonPrimitive, key)
        return SetScreenOptionsMessage(openClues = flag("openClues"), joinCode = flag("joinCode"))
    }

    override fun serialize(encoder: Encoder, value: SetScreenOptionsMessage) {
        val output = encoder as? JsonEncoder
            ?: throw SerializationException("SetScreenOptionsMessage encodes to JSON only")
        output.encodeJsonElement(
            buildJsonObject {
                put("type", SetScreenOptionsMessage.WIRE_TYPE)
                value.openClues?.let { put("openClues", it) }
                value.joinCode?.let { put("joinCode", it) }
            },
        )
    }
}
