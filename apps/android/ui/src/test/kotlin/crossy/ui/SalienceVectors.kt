// The salience family (vectors/salience/; design/solve/SALIENCE.md), read off disk by path as the other
// vector readers here do. A file in the folder this reader does not know fails.

package crossy.ui

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import java.io.File

internal object SalienceVectors {
    val folder: File by lazy {
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/salience") }
            .firstOrNull { it.isDirectory }
            ?: error("could not locate vectors/salience by walking up from ${System.getProperty("user.dir")}")
    }

    fun load(file: String): JsonArray = Json.parseToJsonElement(File(folder, file).readText()).jsonArray

    /** One test a case, named as the vector names it. A folder that lost its cases fails. */
    fun cases(file: String, run: (JsonObject) -> Unit): List<DynamicTest> {
        val cases = load(file).map { it.jsonObject }
        check(cases.isNotEmpty()) { "$file must carry cases" }
        return cases.map { c -> DynamicTest.dynamicTest(c.text("name")) { run(c) } }
    }

    /** Every key of [this] is one of [known], so a field this reader does not read fails. */
    fun JsonObject.only(vararg known: String): JsonObject = also {
        assertEquals(emptySet<String>(), keys - known.toSet(), "a key this reader does not know")
    }

    fun JsonObject.text(key: String): String = getValue(key).jsonPrimitive.content
    fun JsonObject.flag(key: String): Boolean = getValue(key).jsonPrimitive.boolean
    fun JsonObject.int(key: String): Int = getValue(key).jsonPrimitive.int
    fun JsonElement.ints(): List<Int> = jsonArray.map { it.jsonPrimitive.int }
    fun JsonElement.texts(): List<String> = jsonArray.map { it.jsonPrimitive.content }
}
