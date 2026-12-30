package crossy.floor

import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sin
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Every case of vectors/air-hockey. The numbers there outrank what is here (CLAUDE.md), and packages/air-hockey and the
 *  iPhone pass the same ones. */
class HockeyVectorTests {
    private val module = File(System.getProperty("user.dir"))
    private val folder = File(module, "../../../vectors/air-hockey")
    private fun read(file: String): JsonObject = Json.parseToJsonElement(File(folder, file).readText()).jsonObject

    private fun JsonObject.n(key: String): Double = getValue(key).jsonPrimitive.double
    private fun JsonObject.all(key: String): List<JsonObject> = (getValue(key) as JsonArray).map { it.jsonObject }
    private fun JsonElement.pair(): DoubleArray = jsonArray.map { it.jsonPrimitive.double }.toDoubleArray()
    private fun JsonObject.pair(key: String): DoubleArray = getValue(key).pair()
    private fun side(of: JsonElement?): HockeySide? = if (of == null || of is JsonNull) null else if (of.jsonPrimitive.content == "near") HockeySide.NEAR else HockeySide.FAR

    private fun near(x: Double, y: Double, wanted: DoubleArray, within: Double, what: String) =
        assertTrue(max(abs(x - wanted[0]), abs(y - wanted[1])) <= within, "$what: $x, $y, not ${wanted.toList()}")

    /** A hand that swings to and fro. */
    private class Hand(val at: DoubleArray, val swing: DoubleArray, val rate: DoubleArray) {
        fun x(t: Double) = at[0] + swing[0] * sin(rate[0] * t)
        fun y(t: Double) = at[1] + swing[1] * sin(rate[1] * t)
        fun mallet() = HockeyMallet(x(0.0), y(0.0))
    }
    private fun hand(of: JsonObject) = Hand(of.pair("at"), of.pair("swing"), of.pair("rate"))

    /** Every app reads the same numbers. A change to one of them is a change to that file, copied here whole. */
    @Test
    fun theNumbersAreThePackagesOwnFile() = assertArrayEquals(
        File(module, "../../../packages/air-hockey/air-hockey.json").readBytes(), File(module, "src/main/resources/crossy/floor/air-hockey.json").readBytes(),
        "cp packages/air-hockey/air-hockey.json apps/android/floor/src/main/resources/crossy/floor/",
    )

    @Test
    fun thereIsNoFileThatIsNotRead() =
        assertEquals(listOf("README.md", "glass.json", "mind.json", "rink.json"), folder.list().orEmpty().filter { !it.startsWith(".") }.sorted())

    @Test
    fun theRink_andTheDice() {
        val file = read("rink.json")
        val within = file.n("within")
        val rink = HockeyRink()
        assertEquals(file.n("pace"), rink.pace, within)
        assertEquals(file.n("mouth"), rink.mouth, within)
        val posts = listOf(-1, 1).flatMap { x -> listOf(rink.top, rink.bottom).map { rink.post(x) to it } }
        for ((post, wanted) in posts.zip(file.getValue("posts").jsonArray)) near(post.first, post.second, wanted.pair(), within, "post")
        val serve = file.getValue("serve").jsonObject
        near(rink.middleX, rink.serve(HockeySide.NEAR), serve.pair("near"), within, "serve")
        near(rink.middleX, rink.serve(HockeySide.FAR), serve.pair("far"), within, "serve")
        val wall = HockeyWall()
        for (one in file.all("wall")) {
            val (x, y) = one.pair("at")
            rink.wall(x, y, wall)
            assertEquals(one.n("out"), wall.out, within)
            near(wall.wayX, wall.wayY, one.pair("way"), within, "way out from $x, $y")
            assertEquals(one.getValue("isOpen").jsonPrimitive.boolean, rink.isOpen(x, y))
        }
        for (one in file.all("keep")) {
            val (x, y) = one.pair("at")
            rink.keep(x, y, side(one["side"])!!, wall)
            near(wall.atX, wall.atY, one.pair("then"), within, "kept from $x, $y")
        }
        for (one in file.all("dice")) {
            val dice = HockeyDice(one.getValue("seed").jsonPrimitive.long.toInt())
            for (next in one.getValue("next").jsonArray) assertEquals(next.jsonPrimitive.double, dice.next(), 1e-11)
        }
    }

    @Test
    fun theGlassGoesAsItGoes() {
        val file = read("glass.json")
        val within = file.n("within")
        val every = file.getValue("every").jsonPrimitive.int
        val cases = file.all("glass")
        assertEquals(11, cases.size)
        val rink = HockeyRink()
        for (one in cases) {
            val name = one.getValue("name").jsonPrimitive.content
            val (x, y) = one.pair("at")
            val (dx, dy) = one.pair("speed")
            val puck = HockeyPuck(x, y, dx, dy)
            val hand = (one["hand"] as? JsonObject)?.let(::hand)
            val mallet = hand?.mallet()
            val knocks = HockeyKnocks()
            for ((i, then) in one.all("then").withIndex()) {
                for (k in 1..every) {
                    val t = (i * every + k) * HockeyRink.STEP
                    if (hand != null) mallet!!.move(hand.x(t), hand.y(t), HockeyRink.STEP)
                    puck.step(mallet, null, rink, HockeyRink.STEP, knocks)
                }
                near(puck.x, puck.y, then.pair("at"), within, "$name, $i")
                near(puck.dx, puck.dy, then.pair("speed"), within * 10, "$name, speed $i")
            }
            assertEquals(side(one["goal"]), puck.goal, name)
            val wanted = one.getValue("knocks").jsonObject
            assertEquals(wanted.getValue("side").jsonPrimitive.int, knocks.side, name)
            assertEquals(wanted.n("wall"), knocks.wall, within * 10, name)
            assertEquals(wanted.n("post"), knocks.post, within * 10, name)
            assertEquals(wanted.n("mallet"), knocks.mallet, within * 10, name)
        }
    }

    @Test
    fun theAnimalsPlayAsTheyPlay() {
        val file = read("mind.json")
        val within = file.n("within")
        val every = file.getValue("every").jsonPrimitive.int
        val minds = file.all("minds")
        fun way(of: JsonElement) = HockeyStyle.entries.single { it.key == of.jsonPrimitive.content }
        assertEquals(HockeyStyle.entries.toSet(), minds.map { way(it.getValue("way")) }.toSet())
        val rink = HockeyRink()
        val hand = hand(file.getValue("hand").jsonObject)
        fun shot(key: String) = file.getValue(key).jsonObject.let { val (x, y) = it.pair("at"); val (dx, dy) = it.pair("speed"); HockeyPuck(x, y, dx, dy) }
        for (one in minds) {
            val ahead = one.getValue("ahead").jsonPrimitive.int
            val seed = one.getValue("seed").jsonPrimitive.int
            val what = "${way(one.getValue("way"))} $seed, $ahead ahead"
            val mind = HockeyMind(way(one.getValue("way")), rink, seed)
            mind.ahead = ahead
            val mallet = hand.mallet()
            var puck = shot("serve")
            var far = 0
            var nearer = 0
            val knocks = HockeyKnocks()
            for ((i, then) in one.all("then").withIndex()) {
                for (k in 1..every) {
                    val t = (i * every + k) * HockeyRink.STEP
                    mallet.move(hand.x(t), hand.y(t), HockeyRink.STEP)
                    mind.step(puck, HockeyRink.STEP)
                    puck.step(mind.mallet, mallet, rink, HockeyRink.STEP, knocks)
                    when (puck.goal ?: continue) {
                        HockeySide.FAR -> far++
                        HockeySide.NEAR -> nearer++
                    }
                    puck = shot("again")
                }
                near(puck.x, puck.y, then.pair("glass"), within, "$what: glass at ${i + 1}")
                near(mind.mallet.x, mind.mallet.y, then.pair("mallet"), within, "$what: mallet at ${i + 1}")
            }
            val goals = one.getValue("goals").jsonObject
            assertEquals(goals.getValue("far").jsonPrimitive.int to goals.getValue("near").jsonPrimitive.int, far to nearer, what)
        }
        for ((kind, way) in file.getValue("plays").jsonObject) assertEquals(way(way), HockeyStyle.of(kind), kind)
    }
}
