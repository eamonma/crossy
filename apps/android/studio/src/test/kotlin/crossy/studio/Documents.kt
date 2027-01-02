// What the tests of this module share.
package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.Assertions.assertTrue

fun opened(json: JsonElement?): StudioDocument = when (val opened = openDocument(json)) {
    is Opened.Document -> opened.document
    is Opened.Damaged -> error("not a sound document: ${opened.broken.map { "${it.rule} ${it.at}" }}")
    Opened.MadeByNewer -> error("a newer document")
}

fun VectorCase.document(): StudioDocument = opened(drawn)

fun assertSame(expected: JsonElement?, actual: JsonElement?) =
    assertTrue(isSame(actual, expected)) { "expected $expected\n     got $actual" }

/** The drawn document with each edit of a case: a value put at a path, or taken out when the edit has none. */
fun edited(document: JsonObject, edits: JsonElement?): JsonElement =
    edits.list.orEmpty().map { it.obj!! }.fold(document as JsonElement) { whole, edit ->
        put(whole, edit["at"].list!!, edit["value"])!!
    }

private fun put(into: JsonElement?, path: List<JsonElement>, value: JsonElement?): JsonElement? {
    val step = path.firstOrNull() as JsonPrimitive? ?: return value
    if (step.isString) {
        val fields = into.obj.orEmpty()
        val next = put(fields[step.content], path.drop(1), value)
        return JsonObject(if (next == null) fields - step.content else fields + (step.content to next))
    }
    val list = into.list!!
    val i = step.int!!
    return JsonArray(list.take(i) + listOfNotNull(put(list[i], path.drop(1), value)) + list.drop(i + 1))
}
