package crossy.protocol

import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** A field that is on the wire only as `true` (PROTOCOL.md §6, `fullButWrong`). Anything but a yes reads as absent, so
 * that it never costs the letter it came with. */
internal object YesSerializer : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor = Boolean.serializer().descriptor

    override fun serialize(encoder: Encoder, value: Boolean): Unit = encoder.encodeBoolean(value)

    override fun deserialize(decoder: Decoder): Boolean =
        ((decoder as JsonDecoder).decodeJsonElement() as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull == true
}
