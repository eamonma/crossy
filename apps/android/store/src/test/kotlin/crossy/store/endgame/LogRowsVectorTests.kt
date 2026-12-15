// The reader of vectors/endgame/log-rows.json: every case through the real rows code, from the two
// route bodies as sent, through the same strict readers the live routes use. `says` stands in for a
// copy catalog that lacks a key, and never changes the rows (the vector's README, "The log's rows").

package crossy.store.endgame

import crossy.protocol.EndgameWire
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File

class LogRowsVectorTests {
    private fun cases(): List<JsonObject> {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame").isDirectory) at = at.parentFile
        return Json.parseToJsonElement(File(at!!, "vectors/endgame/log-rows.json").readText()).jsonArray.map { it.jsonObject }
    }

    /** [PlainCatalog] cut down to the keys of the picks whose slot is in `says`: a build whose
     *  catalog lacks the rest. */
    private class Says(private val keys: Set<String>) : SentenceCatalog by PlainCatalog {
        override fun format(key: String, args: Map<String, Any>): String? =
            if (key in keys) PlainCatalog.format(key, args) else null
    }

    @TestFactory
    fun everyPickTheServerSentKeepsARowAndEveryDeviceBuildsTheSameKeysAndFingerprint(): List<DynamicTest> =
        cases().map { case ->
            val name = case.getValue("name").jsonPrimitive.content
            DynamicTest.dynamicTest(name) {
                val given = case.getValue("given").jsonObject
                val then = case.getValue("then").jsonObject
                val keystrokes = EndgameWire.readKeystrokes(given.getValue("keystrokes").toString()) ?: error("$name: the keystrokes reader refused it")
                val picks = EndgameWire.readPicks(given.getValue("picks").toString()) ?: error("$name: the picks reader refused it")
                val says = given.getValue("says").jsonArray.map { it.jsonPrimitive.content }.toSet()
                val catalog = Says(picks.filter { it.slot in says }.flatMap { p -> p.sentences.map { it.key } }.toSet())

                val rendered = renderPicks(picks, { it }, catalog)
                // The stand-in did its work: this build says no pick outside `says`.
                assertTrue(rendered.filter { it.said }.all { it.pick.slot in says }, "$name: said outside says")

                val log = PlayLog(keystrokes)
                val rows = logRows(log, keystrokes.rows, rendered, emptyMap())
                val shared = sharedRows(rows)
                assertEquals(then.getValue("rows").jsonArray.map { it.jsonPrimitive.content }, shared.keys, "$name: rows")
                assertEquals(then.getValue("fingerprint").jsonPrimitive.content, shared.fingerprint, "$name: fingerprint")
            }
        }
}
