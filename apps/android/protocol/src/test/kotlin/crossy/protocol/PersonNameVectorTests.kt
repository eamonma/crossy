package crossy.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// A person's name as every screen says it, pinned to vectors/crews/names.json (`whole`).
class PersonNameVectorTests {
    private val cases =
        Json.parseToJsonElement(vectorFile().readText()).jsonObject.getValue("whole").jsonArray.map { it.jsonObject }

    private fun JsonObject.textOrNull(key: String): String? = (get(key) ?: JsonNull).jsonPrimitive.contentOrNull

    @Test
    fun everyCaseIsBoundToThisSuite() {
        assertEquals(15, cases.size, "vectors/crews/names.json whole case count")
    }

    @TestFactory
    fun aNameIsWhole_PROTOCOL12d(): List<DynamicTest> =
        cases.map { case ->
            dynamicTest(case.textOrNull("name")) {
                assertEquals(case.textOrNull("then"), DisplayName.whole(case.textOrNull("input")))
            }
        }

    private fun vectorFile(): File =
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/crews/names.json") }
            .first { it.isFile }
}
