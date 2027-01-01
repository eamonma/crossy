package crossy.protocol

import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive

/**
 * An optional hand (PROTOCOL.md §4, §5, §6; D54), the TS codec's readHand: what is not text reads as
 * absent rather than failing the frame, because a bad hand never costs the letter.
 */
internal object HandSerializer : KSerializer<String?> {
    private val text = String.serializer().nullable
    override val descriptor: SerialDescriptor = text.descriptor

    override fun serialize(encoder: Encoder, value: String?): Unit = text.serialize(encoder, value)

    override fun deserialize(decoder: Decoder): String? =
        ((decoder as JsonDecoder).decodeJsonElement() as? JsonPrimitive)?.takeIf { it.isString }?.content
}
