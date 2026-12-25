// Additive fields on bodies older than they are (PROTOCOL.md section 14). A room is there whatever its
// crew is, a refusal keeps its code whatever comes with it, and an account signs in whatever its features
// say: what does not read here is taken for absent.

package crossy.protocol

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

/** Reads with [read], and null for anything that does not read. Written as [written] writes it. */
@OptIn(ExperimentalSerializationApi::class)
internal abstract class AbsentIfUnreadable<T : Any>(
    written: KSerializer<T>,
    private val read: (JsonElement) -> T?,
) : KSerializer<T?> {
    private val whole = written.nullable
    override val descriptor: SerialDescriptor = whole.descriptor

    override fun deserialize(decoder: Decoder): T? {
        val input = decoder as? JsonDecoder ?: throw SerializationException("read from JSON only")
        val value = input.decodeJsonElement()
        return try {
            read(value)
        } catch (_: SerializationException) {
            null
        }
    }

    override fun serialize(encoder: Encoder, value: T?) = whole.serialize(encoder, value)
}

internal object CrewNameOrAbsent :
    AbsentIfUnreadable<CrewName>(CrewName.serializer(), { readCrewName(JsonRead.of(it, "crew")) })

internal object CrewBriefOrAbsent :
    AbsentIfUnreadable<CrewBrief>(CrewBrief.serializer(), { readCrewBrief(JsonRead.of(it, "crew")) })

internal object TextOrAbsent :
    AbsentIfUnreadable<String>(String.serializer(), { value -> (value as? JsonPrimitive)?.takeIf { it.isString }?.content })

/** The names in a list, without whatever in it is not a name. Empty for anything that is not a list. */
internal object NamesOrNone : KSerializer<List<String>> {
    private val whole = ListSerializer(String.serializer())
    override val descriptor: SerialDescriptor = whole.descriptor

    override fun deserialize(decoder: Decoder): List<String> {
        val input = decoder as? JsonDecoder ?: throw SerializationException("read from JSON only")
        val list = input.decodeJsonElement() as? JsonArray ?: return emptyList()
        return list.mapNotNull { name -> (name as? JsonPrimitive)?.takeIf { it.isString }?.content }
    }

    override fun serialize(encoder: Encoder, value: List<String>) = whole.serialize(encoder, value)
}
