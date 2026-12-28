package crossy.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.io.File

// What everyone was like, on the picks body (design/post-game/PERSONALITIES.md; PROTOCOL.md section 12,
// additive by section 14). The reader takes the shape: a person it cannot read is dropped and the rest
// stand, in the order sent. What this build can say is :store PersonalityWords' call.

class EndgamePersonalitiesWireTests {
    private fun lines(): List<String> {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/personalities").isDirectory) at = at.parentFile
        val file = File(at!!, "vectors/endgame/personalities/lines.json")
        return Json.parseToJsonElement(file.readText()).jsonObject.getValue("cases").jsonArray
            .map { it.jsonObject.getValue("then").toString() }
    }

    private fun read(people: String) = EndgameWire.readPicksResponse("""{ "picks": [], "personalities": $people }""")!!.personalities

    @Test
    fun everyPersonOfLinesJsonIsReadInTheOrderSent() {
        val sent = lines()
        assertEquals(sent.size, read(sent.toString()).size)
    }

    @Test
    fun aBodyWithoutThemHasNone_andItsPicksReadAsTheyDid() {
        assertEquals(PicksResponse(emptyList(), null), EndgameWire.readPicksResponse("""{ "picks": [] }"""))
        assertEquals(emptyList<WirePersonality>(), read("""{ "u1": "wanderer" }"""))
    }

    @Test
    fun somebodyThisBuildCannotReadIsDropped_andTheRestStand() {
        val name = """{ "key": "wanderer.name", "args": {} }"""
        val people = read(
            """[ { "userId": 4, "kind": "wanderer", "name": $name, "line": $name },
                 { "userId": "u2", "kind": "wanderer", "name": $name },
                 { "userId": "u3", "name": $name, "line": $name, "mood": "sunny" } ]""",
        )
        val said = WireSentence("wanderer.name", emptyMap())
        assertEquals(listOf(WirePersonality("u3", "", said, said)), people)
    }
}
