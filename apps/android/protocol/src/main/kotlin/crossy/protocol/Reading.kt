// Reading a body this app only ever receives (PROTOCOL.md section 14). A newer server may send a field,
// a row or a word this build has never heard of: the field is dropped, the row is dropped alone, and the
// rest is read. A required field that is missing or of the wrong kind is a row that does not read.
//
// The bodies are read by hand and not by generated serializers for two reasons: a generated list fails
// whole for one bad row, and the error of a generated one quotes the body, which may hold a crew's link
// or what somebody typed (INV-S11). Nothing thrown here quotes a value.

package crossy.protocol

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull

/** What a body does not say. Names the field, never its value. */
internal fun unreadable(at: String, why: String): Nothing = throw SerializationException("$at: $why")

/** One JSON object being read, and where it is in the body. */
internal class JsonRead(private val body: JsonObject, private val at: String) {
    /** The value, or null for a null and for a key that is not there. */
    private fun value(key: String): JsonElement? = body[key]?.takeUnless { it is JsonNull }

    private fun needed(key: String): JsonElement = value(key) ?: wrong(key, "missing")

    fun wrong(key: String, why: String): Nothing = unreadable("$at.$key", why)

    /** The key is there, null included. */
    fun has(key: String): Boolean = key in body

    fun string(key: String): String = needed(key).text() ?: wrong(key, "not text")
    fun stringOrNull(key: String): String? = value(key)?.let { it.text() ?: wrong(key, "not text") }

    /** For a field a newer server may send in another shape: null for anything that is not text. */
    fun textIfAny(key: String): String? = value(key)?.text()
    fun int(key: String): Int = needed(key).number { intOrNull } ?: wrong(key, "not a whole number")
    fun intOrNull(key: String): Int? = value(key)?.let { it.number { intOrNull } ?: wrong(key, "not a whole number") }
    fun doubleOrNull(key: String): Double? = value(key)?.let { it.number { doubleOrNull } ?: wrong(key, "not a number") }
    fun bool(key: String): Boolean = needed(key).number { booleanOrNull } ?: wrong(key, "not true or false")

    fun boolOrNull(key: String): Boolean? = value(key)?.let { bool(key) }

    /** A time as its wire string, once it is known to be one. */
    fun time(key: String): String = string(key).also { if (WireTime.milliseconds(it) == null) wrong(key, "not a time") }
    fun timeOrNull(key: String): String? = value(key)?.let { time(key) }

    fun strings(key: String): List<String> =
        (needed(key) as? JsonArray ?: wrong(key, "not a list")).map { it.text() ?: wrong(key, "not text") }
    /** A list of texts, some of which may be null. */
    fun stringsWithNulls(key: String): List<String?> =
        (needed(key) as? JsonArray ?: wrong(key, "not a list")).map { row -> if (row is JsonNull) null else row.text() ?: wrong(key, "not text") }
    fun stringsOrNull(key: String): List<String>? = value(key)?.let { strings(key) }

    fun ints(key: String): List<Int> =
        (needed(key) as? JsonArray ?: wrong(key, "not a list")).map { it.number { intOrNull } ?: wrong(key, "not a whole number") }

    /** A list of numbers, some of which may be null. */
    fun intsWithNulls(key: String): List<Int?> =
        (needed(key) as? JsonArray ?: wrong(key, "not a list")).map { row -> if (row is JsonNull) null else row.number { intOrNull } ?: wrong(key, "not a whole number") }

    /** As it was sent, for what this module does not read itself. */
    fun json(key: String): JsonElement = needed(key)

    fun <T> body(key: String, read: (JsonRead) -> T): T = read(of(needed(key), "$at.$key"))
    fun <T> bodyOrNull(key: String, read: (JsonRead) -> T): T? = value(key)?.let { read(of(it, "$at.$key")) }

    /** Every row that reads. A list that is missing or is not a list is still an error. */
    fun <T> rows(key: String, read: (JsonRead) -> T): List<T> {
        val rows = needed(key) as? JsonArray ?: wrong(key, "not a list")
        return rows.mapNotNull { row ->
            try {
                read(of(row, "$at.$key"))
            } catch (_: SerializationException) {
                null
            }
        }
    }

    /** Every row, for a list that something else counts into: one that does not read is the whole list's error. */
    fun <T> all(key: String, read: (JsonRead) -> T): List<T> =
        (needed(key) as? JsonArray ?: wrong(key, "not a list")).map { read(of(it, "$at.$key")) }

    /** As [rows], or null for a null. */
    fun <T> rowsOrNull(key: String, read: (JsonRead) -> T): List<T>? = value(key)?.let { rows(key, read) }

    companion object {
        fun of(value: JsonElement, at: String): JsonRead =
            JsonRead(value as? JsonObject ?: unreadable(at, "not an object"), at)

        private fun JsonElement.text(): String? = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

        /** A primitive that is not text: `"9"` is no number. */
        private inline fun <T> JsonElement.number(read: JsonPrimitive.() -> T?): T? =
            (this as? JsonPrimitive)?.takeUnless { it.isString || it is JsonNull }?.read()
    }
}

/** A body that is only received. Its companion object is one, so `CrewPage` is what a route decodes with. */
public abstract class ReceivedBody<T> internal constructor(
    private val name: String,
    private val read: (JsonRead) -> T,
) : DeserializationStrategy<T> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("crossy.protocol.$name")

    override fun deserialize(decoder: Decoder): T {
        val input = decoder as? JsonDecoder ?: throw SerializationException("$name is read from JSON only")
        return read(JsonRead.of(input.decodeJsonElement(), name))
    }
}

/** A pattern as it is allowed in: `#` a black square and `.` a white one, and nothing else (INV-6). */
internal fun isMask(mask: List<String>, rows: Int, cols: Int): Boolean =
    mask.size == rows && mask.all { row -> row.length == cols && row.all { it == '#' || it == '.' } }
