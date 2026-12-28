// The files of vectors/endgame/personalities a device runs that need no words: the keys with their value
// types, and when a person's own sentence may say tonight. What each line reads as is :ui's
// PersonalityCopyTests. The rest of the folder pins the rules, which only the server runs.

package crossy.store.endgame

import java.io.File
import java.time.LocalDateTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

class PersonalityVectorTests {
    private fun vector(name: String): JsonObject {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/personalities").isDirectory) at = at.parentFile
        return Json.parseToJsonElement(File(at!!, "vectors/endgame/personalities/$name").readText()).jsonObject
    }

    @Test
    fun keysJson_theTableHoldsEveryKeyWithItsTypes_andNoOther() {
        val want = vector("keys.json").getValue("keys").jsonArray.map { it.jsonObject }.associate { k ->
            k.getValue("key").jsonPrimitive.content to k.getValue("args").jsonObject.mapValues { (_, type) ->
                TitleValue.valueOf(type.jsonPrimitive.content.uppercase())
            }
        }
        assertEquals(want, PersonalityWords.KEYS)
    }

    @TestFactory
    fun tonightJson_onThePhonesOwnClock(): List<DynamicTest> {
        val cases = vector("tonight.json").getValue("cases").jsonArray.map { it.jsonObject }
        assertTrue(cases.size > 10)
        return cases.map { c ->
            DynamicTest.dynamicTest(c.getValue("name").jsonPrimitive.content) {
                val given = c.getValue("given").jsonObject
                fun time(name: String) = given[name]?.jsonPrimitive?.contentOrNull?.let { runCatching { LocalDateTime.parse(it) }.getOrNull() }
                val tonight = PersonalityTonight.isTonight(time("finishedAt"), time("now")!!)
                assertEquals(c.getValue("then").jsonPrimitive.content, if (tonight) "yours" else "yoursAnyTime")
            }
        }
    }
}
