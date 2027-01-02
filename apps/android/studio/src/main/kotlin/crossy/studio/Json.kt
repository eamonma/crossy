// JSON as it was sent. A puzzle is one JSON document that other versions of Crossy also write, so what this app does not
// know has to go back as it came (INV-S15). kotlinx keeps a number in the text it was written in and an object's fields in
// their order, and these readers never turn a document into anything else.
package crossy.studio

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs

/** Past this a double no longer counts one by one. */
internal const val MOST_WHOLE = 9_007_199_254_740_991L

/** Null for text that is not one JSON value, or that could not be written again as it came. */
fun readJson(text: String): JsonElement? {
    if (isTooDeep(text)) return null
    val value = try {
        Json.parseToJsonElement(text)
    } catch (_: SerializationException) {
        return null
    }
    return value.takeIf(::isWritable)
}

private val number = Regex("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")

/** How far in the values may go. No puzzle comes near it, and a file that does would end the app as it was read. */
private const val DEEPEST = 256

private fun isTooDeep(text: String): Boolean {
    var depth = 0
    var isInString = false
    var i = 0
    while (i < text.length) {
        when (text[i]) {
            '\\' -> if (isInString) i += 1
            '"' -> isInString = !isInString
            '[', '{' -> if (!isInString && ++depth > DEEPEST) return true
            ']', '}' -> if (!isInString) depth -= 1
        }
        i += 1
    }
    return false
}

/** kotlinx reads any bare word as a value, and half of a character's pair is lost as soon as it is written. */
private fun isWritable(value: JsonElement): Boolean = when (value) {
    is JsonNull -> true
    is JsonPrimitive ->
        if (value.isString) isWhole(value.content) else value.flag != null || number.matches(value.content)
    is JsonArray -> value.all(::isWritable)
    is JsonObject -> value.all { (key, field) -> isWhole(key) && isWritable(field) }
}

private fun isWhole(text: String): Boolean {
    var i = 0
    while (i < text.length) {
        val isPair = text[i].isHighSurrogate() && i + 1 < text.length && text[i + 1].isLowSurrogate()
        if (!isPair && text[i].isSurrogate()) return false
        i += if (isPair) 2 else 1
    }
    return true
}

/** The same JSON value, whatever the order of an object's fields. 50 and 50.0 are one number. */
internal fun sameJson(a: JsonElement?, b: JsonElement?): Boolean = when {
    a === b -> true
    a is JsonObject && b is JsonObject -> a.size == b.size && a.all { (key, value) -> key in b && sameJson(value, b[key]) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { sameJson(a[it], b[it]) }
    a is JsonPrimitive && b is JsonPrimitive -> a == b || sameNumber(a, b)
    else -> false
}

/** By value, and never through a double, which would make two long numbers one. */
private fun sameNumber(a: JsonPrimitive, b: JsonPrimitive): Boolean {
    if (a.isString || b.isString) return false
    val one = a.content.toBigDecimalOrNull() ?: return false
    val two = b.content.toBigDecimalOrNull() ?: return false
    return one.compareTo(two) == 0
}

/** JSON with its keys in order, so equal values are equal text. */
internal fun canonical(value: JsonElement): String = when (value) {
    is JsonArray -> value.joinToString(",", "[", "]", transform = ::canonical)
    is JsonObject -> value.entries.sortedBy { it.key }
        .joinToString(",", "{", "}") { (key, field) -> "${JsonPrimitive(key)}:${canonical(field)}" }
    is JsonPrimitive -> value.toString()
}

// Reading a value. Null: it is not there, or is something else.

internal val JsonElement?.obj: JsonObject? get() = this as? JsonObject
internal val JsonElement?.list: JsonArray? get() = this as? JsonArray
internal val JsonElement?.string: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
internal val JsonElement?.flag: Boolean?
    get() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toBooleanStrictOrNull()
internal val JsonElement?.double: Double? get() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toDoubleOrNull()

/** Also null for a number that is not whole, or is past what a double counts exactly. */
internal val JsonElement?.whole: Long?
    get() = double?.takeIf { it % 1.0 == 0.0 && abs(it) <= MOST_WHOLE }?.toLong()
internal val JsonElement?.int: Int? get() = whole?.takeIf { it in Int.MIN_VALUE..Int.MAX_VALUE }?.toInt()

internal fun strings(value: JsonElement?): List<String> = value.list.orEmpty().mapNotNull { it.string }
internal fun JsonObject.isTrue(key: String): Boolean = this[key].flag == true

internal operator fun JsonObject.plus(field: Pair<String, JsonElement>): JsonObject =
    JsonObject(LinkedHashMap(this).apply { put(field.first, field.second) })
internal operator fun JsonObject.minus(key: String): JsonObject = JsonObject(filterKeys { it != key })
