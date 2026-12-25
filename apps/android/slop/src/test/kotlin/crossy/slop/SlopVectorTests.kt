package crossy.slop

import crossy.protocol.ProtocolJson
import crossy.protocol.SlopAsk
import java.io.File
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

// vectors/slop, read by path (vectors/slop/README.md): what a screen draws for each answer, and what may be
// typed. The API and the maker own the rest of the family. An ask is given to the app's own reader, whole, so
// the wire twin is held to the same cases. Strict: a key this reader does not know fails by name.
class SlopVectorTests {
    private val folder = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
        .map { File(it, "vectors/slop") }.first { it.isDirectory }

    private fun cases(file: String, list: String): List<JsonObject> =
        ProtocolJson.parseToJsonElement(File(folder, file).readText()).jsonObject.getValue(list).jsonArray.map { it.jsonObject }

    private fun JsonObject.text(key: String): String? = get(key)?.jsonPrimitive?.content

    /** A key absent from a `given` is null, false, 0 or an empty list (README.md). */
    private val nothing = ProtocolJson.parseToJsonElement(
        """{"askId":"a1","size":9,"level":"medium","askedAt":"2026-12-22T20:00:00.000Z","usuallySeconds":null,"state":"queued",
        "why":null,"ahead":0,"words":null,"wordsPrivate":false,"namesSomeone":false,"title":null,"idea":null,"turned":null,
        "tries":[],"mask":null,"entries":null}""",
    ).jsonObject

    @Test
    fun theFamilyIsWhatThisReaderKnows() {
        assertEquals(setOf("README.md", "level.json", "wait.json", "words.json"), folder.list()!!.toSet())
    }

    @TestFactory
    fun whatAScreenDraws_vectorsSlopWait(): List<DynamicTest> {
        val cases = cases("wait.json", "screen")
        assertTrue(cases.size > 20)
        return cases.map { one ->
            dynamicTest(one.text("name")!!) {
                val given = one.getValue("given").jsonObject
                val then = one.getValue("then").jsonObject
                assertTrue(setOf("ask", "gameId", "yours").containsAll(given.keys), "${given.keys}")
                assertTrue(setOf("stage", "line", "may", "open").containsAll(then.keys), "${then.keys}")
                val ask = ProtocolJson.decodeFromJsonElement(SlopAsk, JsonObject(nothing + given.getValue("ask").jsonObject))
                val screen = WaitScreen.of(ask, gameId = given.text("gameId"), yours = given["yours"]?.jsonPrimitive?.boolean ?: false)
                assertEquals(then.text("stage"), screen.stage.key)
                assertEquals(then.text("line"), screen.line.key)
                assertEquals(then.text("open"), screen.open)
                assertEquals(then["may"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content }.toSet(), screen.may.map { it.key }.toSet())
            }
        }
    }

    @TestFactory
    fun whatMayBeTyped_vectorsSlopWords(): List<DynamicTest> {
        val cases = cases("words.json", "asked")
        assertTrue(cases.size > 15)
        return cases.map { one ->
            dynamicTest(one.text("name")!!) {
                val typed = one.text("given")!!
                val then = one.getValue("then").jsonObject
                when (val asked = AskedWords.read(typed)) {
                    is AskedWords.Taken -> {
                        assertEquals(then.text("words"), asked.words)
                        assertEquals(asked.words.codePointCount(0, asked.words.length), AskedWords.count(typed))
                    }
                    is AskedWords.Not -> assertEquals(then.text("no"), asked.no.key)
                }
            }
        }
    }

    @Test
    fun oneOrTwoWordsAreVague() {
        assertTrue(AskedWords.isVague("cheese"))
        assertTrue(AskedWords.isVague(" shrimp  law "))
        assertFalse(AskedWords.isVague("a pigeon's five year plan"))
        assertFalse(AskedWords.isVague("ok"), "too short is said, and is not vague")
    }
}
