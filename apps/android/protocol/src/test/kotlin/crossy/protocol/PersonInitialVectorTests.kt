package crossy.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// The letter on a person's face, pinned to vectors/crews/names.json (`initial`) as the web's, the
// session's and the iPhone's are.
class PersonInitialVectorTests {
    private val cases =
        Json.parseToJsonElement(vectorFile().readText()).jsonObject.getValue("initial").jsonArray.map { it.jsonObject }

    private fun Map<String, kotlinx.serialization.json.JsonElement>.text(key: String): String =
        getValue(key).jsonPrimitive.content

    @Test
    fun everyCaseIsBoundToThisSuite() {
        assertEquals(14, cases.size, "vectors/crews/names.json initial case count")
    }

    @TestFactory
    fun theInitialOnAFace_INV1(): List<DynamicTest> =
        cases.map { case ->
            dynamicTest(case.text("name")) {
                assertEquals(case.text("then"), DisplayName.initialOf(case.text("input")))
            }
        }

    private fun vectorFile(): File =
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/crews/names.json") }
            .first { it.isFile }
}
