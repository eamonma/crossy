// vectors/endgame/titles/rest-spots.json and marquee.json, read whole: where each title's animal
// stands at rest, and the Marquee's order. Both are shared ground the web writes; until they are on
// this branch's main the runners stand aside (an assumption, not a pass), and AnimalsTests and
// MarqueeTests carry their cases ported.

package crossy.store.endgame

import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File

class SharedTitlesVectorTests {
    private fun vector(name: String): JsonElement? {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/titles").isDirectory) at = at.parentFile
        val f = File(at ?: return null, "vectors/endgame/titles/$name")
        return if (f.exists()) Json.parseToJsonElement(f.readText()) else null
    }

    @TestFactory
    fun restSpots(): List<DynamicTest> {
        val v = vector("rest-spots.json")
        assumeTrue(v != null, "rest-spots.json is not on this branch yet")
        return v!!.jsonObject.getValue("cases").jsonArray.map { case ->
            val c = case.jsonObject
            DynamicTest.dynamicTest(c.getValue("name").jsonPrimitive.content) {
                val given = c.getValue("given").jsonObject
                val grid = given.getValue("grid").jsonArray.map { it.jsonPrimitive.content }
                val board = Kiln.Board(
                    grid[0].length, grid.size,
                    grid.joinToString("").withIndex().filter { it.value == '#' }.map { it.index }.toSet(),
                )
                val titles = given.getValue("titles").jsonArray.map { t ->
                    val o = t.jsonObject
                    o.getValue("kind").jsonPrimitive.content to o.getValue("cells").jsonArray.map { it.jsonPrimitive.int }
                }
                val want = c.getValue("then").jsonArray.map { spot ->
                    if (spot is JsonNull) null else spot.jsonObject.let { o ->
                        o["block"]?.jsonPrimitive?.intOrNull?.let { Animals.Place.Block(it) }
                            ?: Animals.Place.Shelf(o.getValue("shelf").jsonPrimitive.int)
                    }
                }
                assertEquals(want, Animals.rest(titles, board))
            }
        }
    }

    @TestFactory
    fun marquee(): List<DynamicTest> {
        val v = vector("marquee.json")
        assumeTrue(v != null, "marquee.json is not on this branch yet")
        return v!!.jsonObject.getValue("cases").jsonArray.map { case ->
            val c = case.jsonObject
            DynamicTest.dynamicTest(c.getValue("name").jsonPrimitive.content) {
                val reveal = c.getValue("given").jsonObject.getValue("reveal").jsonArray.map { t ->
                    val o = t.jsonObject
                    val kind = o.getValue("kind").jsonPrimitive.content
                    SaidTitle(
                        WireTitle(kind, o.getValue("userIds").jsonArray.map { it.jsonPrimitive.content }, 0.0, emptyList(), WireSentence("", emptyMap()), WireSentence("", emptyMap())),
                        kind, kind,
                    )
                }
                val then = c.getValue("then").jsonObject
                val credits = Marquee.credits(reveal)
                assertEquals(then.getValue("order").jsonArray.map { it.jsonPrimitive.int }, credits.map { it.index })
                assertEquals(then.getValue("who").jsonArray.map { w -> w.jsonArray.map { it.jsonPrimitive.content } }, credits.map { it.userIds })
                val phone = Marquee.phone(credits)
                assertEquals(then["lead"]?.jsonPrimitive?.intOrNull, phone?.lead?.index)
                assertEquals(then.getValue("more").jsonPrimitive.int, phone?.more ?: 0)
            }
        }
    }
}
