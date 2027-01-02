// Reading vectors/boards, and what its README says of how a case is read.
package crossy.boards

import java.io.File
import kotlin.math.abs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest

object BoardVectors {
    val folder: File = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
        .map { File(it, "vectors/boards") }.first { it.isDirectory }

    class Case(val name: String, val all: JsonObject) {
        val given get() = all.getValue("given")
        val then get() = all.getValue("then")
    }

    /** A test for every case of a file. [count] is pinned, so that none is passed over without a word. */
    fun tests(file: String, count: Int, run: (Case) -> Unit): List<DynamicTest> {
        val cases = Json.parseToJsonElement(File(folder, "$file.json").readText()).jsonArray
            .map { Case(it.jsonObject.getValue("name").jsonPrimitive.content, it.jsonObject) }
        assertEquals(count, cases.map { it.name }.distinct().size, file)
        assertEquals(count, cases.size, file)
        return cases.map { DynamicTest.dynamicTest(it.name) { run(it) } }
    }
}

operator fun JsonElement.get(key: String): JsonElement = jsonObject.getValue(key)
val JsonElement.number: Double get() = jsonPrimitive.double
val JsonElement.numbers: List<Double> get() = jsonArray.map { it.number }
val JsonElement.text: String get() = jsonPrimitive.content

/** [near] is how far apart two numbers may be. */
fun assertLike(wanted: JsonElement, actual: JsonElement?, near: Double = 0.001, what: String = "it") {
    assertEquals(emptyList<String>(), unlike(actual, wanted, near, what).take(5))
}

/** What is wrong: an object constrains what it lists, and null is also what is not there. A colour's parts agree within
 *  1, and a path's numbers within 0.1. */
private fun unlike(actual: JsonElement?, wanted: JsonElement, near: Double, at: String): List<String> {
    val isLike = when (wanted) {
        is JsonNull -> actual == null || actual is JsonNull
        is JsonObject -> return if (actual !is JsonObject) listOf("$at: $actual, not $wanted") else {
            wanted.flatMap { (key, value) -> unlike(actual[key], value, near, "$at.$key") }
        }
        is JsonArray -> return if (actual !is JsonArray || actual.size != wanted.size) listOf("$at: $actual, not $wanted") else {
            wanted.flatMapIndexed { i, value -> unlike(actual[i], value, near, "$at[$i]") }
        }
        is JsonPrimitive -> actual is JsonPrimitive && actual.isString == wanted.isString &&
            if (wanted.isString) isLike(actual.content, wanted.content) else isLike(actual, wanted, near)
    }
    return if (isLike) emptyList() else listOf("$at: $actual, not $wanted")
}

private fun isNear(a: Double, b: Double, by: Double): Boolean = abs(a - b) <= by + 1e-9

private fun isLike(actual: JsonPrimitive, wanted: JsonPrimitive, near: Double): Boolean {
    val number = wanted.doubleOrNull ?: return actual.contentOrNull == wanted.contentOrNull
    return actual.doubleOrNull?.let { isNear(it, number, near) } == true
}

private val COLOR = Regex("#[0-9a-fA-F]{6}")

private fun isLike(actual: String, wanted: String): Boolean {
    if (COLOR.matches(actual) && COLOR.matches(wanted)) {
        fun parts(color: String) = color.drop(1).chunked(2).map { it.toInt(16) }
        return parts(actual).zip(parts(wanted)).all { (a, b) -> abs(a - b) <= 1 }
    }
    val path = BoardPath.of(wanted) ?: return actual == wanted
    val made = BoardPath.of(actual) ?: return false
    return made.words.map { it.letter } == path.words.map { it.letter } &&
        made.words.flatMap { it.numbers }.zip(path.words.flatMap { it.numbers }).all { (a, b) -> isNear(a, b, 0.1) }
}
