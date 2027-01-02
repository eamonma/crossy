// Reading vectors/studio (its README).
package crossy.studio

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

class VectorCase(val name: String, val json: JsonObject) {
    val then: JsonElement get() = json.getValue("then")

    /** The document its `given` draws. */
    val drawn: JsonObject by lazy { draw(json.getValue("given").jsonObject) }
    operator fun get(key: String): JsonElement? = json[key]
    override fun toString(): String = name
}

object StudioVectors {
    private val repository: File =
        generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "vectors/studio").isDirectory }
    val folder: File = File(repository, "vectors/studio")
    val notPorted: File = File(repository, "apps/android/studio/vectors.skip.json")

    /** Every file of cases but the desk's scenarios, as "check.json" and "look/check.json". */
    val files: List<String> = folder.walkTopDown()
        .filter { it.extension == "json" }
        .map { it.relativeTo(folder).invariantSeparatorsPath }
        .filterNot { it.startsWith("desk/") }
        .sorted()
        .toList()

    fun cases(file: String): List<VectorCase> = casesIn(File(folder, file).readText())
}

/** The cases of one file. There are some, and each has a name of its own. */
fun casesIn(text: String): List<VectorCase> {
    val cases = Json.parseToJsonElement(text).jsonArray
        .map { VectorCase(it.jsonObject.getValue("name").jsonPrimitive.content, it.jsonObject) }
    check(cases.isNotEmpty() && cases.distinctBy { it.name }.size == cases.size) { "no cases, or two of one name" }
    return cases
}

/** A document as vectors/studio/README.md draws one. */
fun draw(drawn: JsonObject): JsonObject {
    fun fields(key: String, defaults: String) =
        JsonObject(Json.parseToJsonElement(defaults).jsonObject + drawn[key]?.jsonObject.orEmpty())
    val rows = drawn.getValue("grid").jsonArray.map { it.jsonPrimitive.content }
    val over = drawn["squares"]?.jsonObject.orEmpty()
    val squares = rows.joinToString("").mapIndexed { i, c ->
        val square = when (c) {
            '#' -> mapOf("kind" to JsonPrimitive("block"))
            '_' -> mapOf("kind" to JsonPrimitive("void"))
            '.' -> mapOf("kind" to JsonPrimitive("open"))
            else -> mapOf("kind" to JsonPrimitive("open"), "fill" to JsonPrimitive("$c"))
        }
        JsonObject(square + over["$i"]?.jsonObject.orEmpty())
    }
    return JsonObject(
        mapOf(
            "schemaVersion" to JsonPrimitive(2),
            "type" to JsonPrimitive("crossword"),
            "rules" to fields(
                "rules",
                """{"preset":"custom","symmetry":"none","minEntryLength":2,"uncheckedAllowed":true,"connected":false,
                    "maxWordCount":null,"enumerations":false}""",
            ),
            "grid" to JsonObject(
                mapOf(
                    "rows" to JsonPrimitive(rows.size),
                    "cols" to JsonPrimitive(rows.firstOrNull().orEmpty().length),
                    "squares" to JsonArray(squares),
                ),
            ),
            "answers" to (drawn["answers"] ?: JsonObject(emptyMap())),
            "meta" to fields("meta", """{"title":"","byline":""}"""),
            "autofill" to fields("autofill", """{"wordLists":[],"minScore":50,"excluded":[],"runs":{}}"""),
        ) + drawn.filterKeys { it == "look" || it == "notes" || it == "kept" },
    )
}

fun draw(text: String): JsonObject = draw(Json.parseToJsonElement(text).jsonObject)

/** A sound document, or a failure that says what is wrong with it: a test may print what the app may not. */
fun opened(json: JsonElement?): StudioDocument = when (val opened = openDocument(json)) {
    is Opened.Document -> opened.document
    is Opened.Damaged -> error("not a sound document: ${opened.broken.map { "${it.rule} ${it.at}" }}")
    Opened.MadeByNewer -> error("a newer document")
}

/** The document's grid as `draw` reads it. A rebus shows its first letter. */
fun drawing(document: JsonObject): List<String> {
    val grid = document.getValue("grid").jsonObject
    val squares = grid.getValue("squares").jsonArray.joinToString("") { square ->
        when (square.jsonObject.getValue("kind").jsonPrimitive.content) {
            "block" -> "#"
            "void" -> "_"
            else -> square.jsonObject["fill"]?.jsonPrimitive?.content?.take(1) ?: "."
        }
    }
    return squares.chunked(grid.getValue("cols").jsonPrimitive.content.toInt())
}

/** Where a value is not what a case expects: an object constrains the fields it lists, and a list is exact. */
fun mismatches(actual: JsonElement?, expected: JsonElement, at: String = ""): List<String> = when {
    expected is JsonObject && actual is JsonObject ->
        expected.flatMap { (key, value) -> mismatches(actual[key], value, "$at.$key") }
    expected is JsonArray && actual is JsonArray && actual.size == expected.size ->
        expected.flatMapIndexed { i, value -> mismatches(actual[i], value, "$at[$i]") }
    isSame(actual, expected) -> emptyList()
    else -> listOf("$at: expected $expected, got $actual")
}

/** What a case says of the document it ends with, and where the document is not that. */
fun outcomeMismatches(document: JsonObject, then: JsonObject): List<String> {
    fun part(key: String) = document.getValue(key).jsonObject
    fun exact(at: String, actual: JsonElement?, expected: JsonElement) =
        if (isSame(actual, expected)) emptyList() else listOf("$at: expected $expected, got $actual")
    return then.flatMap { (key, expected) ->
        when (key) {
            "grid" -> exact(key, JsonArray(drawing(document).map(::JsonPrimitive)), expected)
            "squares" -> expected.jsonObject.flatMap { (i, square) ->
                exact("square $i", part("grid").getValue("squares").jsonArray[i.toInt()], square)
            }
            "answers", "meta" -> exact(key, part(key), expected)
            "rules" -> mismatches(part(key), expected, key)
            "autofill" -> expected.jsonObject.flatMap { (field, value) -> exact("autofill.$field", part(key)[field], value) }
            // Null: there is none.
            "look", "notes" -> exact(key, document[key] ?: Json.parseToJsonElement("null"), expected)
            "status", "changes", "unchanged" -> emptyList()
            else -> listOf("a case says $key, which nobody reads")
        }
    }
}

/** JSON compared as JSON: an object's fields in any order, and 1 as 1.0. */
fun isSame(a: JsonElement?, b: JsonElement?): Boolean = when {
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.all { (key, value) -> isSame(value, b[key]) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { isSame(a[it], b[it]) }
    a is JsonPrimitive && b is JsonPrimitive ->
        a == b || !a.isString && !b.isString && a.content.toDoubleOrNull()?.equals(b.content.toDoubleOrNull()) == true
    else -> a == null && b == null
}
