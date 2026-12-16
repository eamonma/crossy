package crossy.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// vectors/party/seat.json's code cases (PROTOCOL.md §12b, "Reading a code") against
// ScreenCode.read, one dynamic test per case: a typed or scanned code reads as its canonical six,
// or as no code. The file's gate, handshake, screens and reads cases belong to the session and the
// API; this reader takes the cases named `§12b code: ` and fails on any shape it does not know.
class ScreenCodeVectorTests {
    @Test
    fun everyCodeCaseIsBoundToThisSuite_INV1() {
        // A case addition updates this count deliberately, so an empty or partial load cannot pass.
        assertEquals(17, codeCases().size, "vectors/party/seat.json code cases")
    }

    @TestFactory
    fun codeCasesRunIndividually_INV1(): List<DynamicTest> =
        codeCases().map { case ->
            val name = case.getValue("name").jsonPrimitive.content
            dynamicTest(name) {
                val input = case.getValue("when").jsonObject.getValue("code").jsonPrimitive.content
                val then = case.getValue("then").jsonObject
                when {
                    then.keys == setOf("code") ->
                        assertEquals(then.getValue("code").jsonPrimitive.content, ScreenCode.read(input), name)
                    then.keys == setOf("invalid") && then.getValue("invalid").jsonPrimitive.booleanOrNull == true ->
                        assertNull(ScreenCode.read(input), name)
                    else -> error("$name: unknown `then` shape ${then.keys}")
                }
            }
        }

    private fun codeCases(): List<JsonObject> {
        val array = Json.parseToJsonElement(vectorFile().readText()) as? JsonArray
            ?: error("vectors/party/seat.json must be a JSON array")
        return array.map { it.jsonObject }
            .filter { it.getValue("name").jsonPrimitive.content.startsWith("§12b code: ") }
    }

    /** Walk up from the test working directory to the repo's vectors, as the other readers do. */
    private fun vectorFile(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir, "vectors/party/seat.json")
            if (candidate.isFile) return candidate
            dir = dir.parentFile
        }
        error("could not locate vectors/party/seat.json by walking up from ${System.getProperty("user.dir")}")
    }
}
