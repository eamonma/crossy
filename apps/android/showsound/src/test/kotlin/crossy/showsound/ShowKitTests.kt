package crossy.showsound

import crossy.stage.StageSound
import java.io.File
import kotlin.math.abs
import kotlin.math.sqrt
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** The fourteen sounds and their room, held to the numbers that the website keeps of its own (heard.json, which its
 *  heard.test.ts writes): the same length to the sample, and the same samples. The twin of iOS ShowKitTests. */
class ShowKitTests {
    private operator fun JsonElement.get(key: String): JsonElement = jsonObject.getValue(key)
    private val website = Json.parseToJsonElement(
        File(System.getProperty("user.dir"), "../../web/src/art/ending/sound/heard.json").readText(),
    )
    private val rate = website["rate"].jsonPrimitive.double

    private fun compare(made: ShowTone, kept: JsonElement) {
        assertEquals(kept.jsonArray.size, made.sides.size)
        made.sides.zip(kept.jsonArray).forEach { (side, was) ->
            assertEquals(was["length"].jsonPrimitive.int, side.size)
            assertEquals(was["rms"].jsonPrimitive.double, sqrt(side.sumOf { it.toDouble() * it } / side.size), 1e-6)
            val some = was["some"].jsonArray.map { it.jsonPrimitive.double }
            val farthest = some.withIndex().maxOf { (i, v) -> abs(side[(i.toLong() * side.size / some.size).toInt()] - v) }
            assertEquals(0.0, farthest, 2e-6, "the farthest sample")
        }
    }

    @Test
    fun `the website has all fourteen`() {
        assertEquals(StageSound.entries.map { it.word }.toSet(), website["sounds"].jsonArray.map { it["sound"].jsonPrimitive.content }.toSet())
    }

    @TestFactory
    fun `each sound is the website's, sample for sample`(): List<DynamicTest> = website["sounds"].jsonArray.map { kept ->
        val name = kept["sound"].jsonPrimitive.content
        val note = kept["note"].jsonPrimitive.intOrNull
        dynamicTest("$name ${note ?: "as it is"}") {
            compare(ShowKit.sound(StageSound.entries.single { it.word == name }, note, rate), kept["sides"])
        }
    }

    @Test
    fun `the room is the website's`() = compare(ShowRoom.response(rate), website["room"])
}
