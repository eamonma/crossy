package crossy.longplayer

import java.io.File
import kotlin.math.PI
import kotlin.math.abs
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
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** Every case of vectors/long-player, which outranks what is here (CLAUDE.md). The Kotlin of
 *  packages/long-player/src/long-player.vectors.test.ts. */
class LongPlayerVectorTests {
    private val folder = File(System.getProperty("user.dir"), "../../../vectors/long-player")
    private fun read(file: String): JsonObject = Json.parseToJsonElement(File(folder, file).readText()).jsonObject

    private operator fun JsonElement.get(key: String): JsonElement = jsonObject.getValue(key)
    private operator fun JsonElement.get(i: Int): JsonElement = jsonArray[i]
    private val JsonElement.n: Double get() = jsonPrimitive.double
    private val JsonElement.i: Int get() = jsonPrimitive.int
    private val JsonElement.s: String get() = jsonPrimitive.content
    private val JsonElement.maybe: Int? get() = if (this is JsonNull) null else jsonPrimitive.int
    private fun <T> JsonElement.all(read: (JsonElement) -> T): List<T> = jsonArray.map(read)
    private fun JsonObject.within(key: String): Double = getValue("within")[key].n

    /** The phone's own face, as the vectors have it: as wide as it is high. */
    private val own = OwnWidth { words -> words.codePointCount(0, words.length).toDouble() }

    private fun near(got: Double, wanted: Double, within: Double, what: String) = assertTrue(abs(got - wanted) < within, "$what: $got, not $wanted")

    private fun cases(all: JsonArray, count: Int, name: String = "name", run: (JsonElement) -> Unit): List<DynamicTest> {
        assertEquals(count, all.size)
        return all.map { case -> dynamicTest(case[name].s) { run(case) } }
    }

    @Test
    fun `there is no file here that is not read`() {
        val files = listOf("README.md", "baked.json", "held.json", "label.json", "letters.json", "line.json", "names.json", "winding.json")
        assertEquals(files, folder.list().orEmpty().sorted())
    }

    @TestFactory
    fun letters(): List<DynamicTest> {
        val file = read("letters.json")
        val within = file.within("length")
        return cases(file.getValue("letters").jsonArray, 22, "words") { case ->
            val words = case["words"].s
            assertEquals(case["cut"].jsonPrimitive.boolean, canCut(words))
            if (!canCut(words)) return@cases
            val cut = cutWords(words, 100.0)
            near(cut.width, case["width"].n, within, "wide")
            assertEquals(case["strokes"].i, cut.strokes.size)
            for (end in case["ends"].jsonArray) {
                val line = cut.strokes[end["stroke"].i]
                assertEquals(end["points"].i, line.size)
                for ((point, wanted) in listOf(line.first() to end["first"], line.last() to end["last"])) {
                    near(point.x, wanted[0].n, within, "across")
                    near(point.y, wanted[1].n, within, "down")
                }
            }
        }
    }

    @TestFactory
    fun `words in their room`(): List<DynamicTest> = read("letters.json").getValue("fits").jsonArray.map { case ->
        dynamicTest(case["words"].s) { assertEquals(case["then"].s, fitWords(case["words"].s, case["high"].n, case["room"].n, own)) }
    }

    @TestFactory
    fun names(): List<DynamicTest> {
        val file = read("names.json")
        val (length, degrees) = file.within("length") to file.within("degrees")
        return cases(file.getValue("names").jsonArray, 14) { case ->
            val given = case["given"]
            fun somebody(it: JsonElement) = Somebody(if (it["name"] is JsonNull) null else it["name"].s, it["slot"].maybe)
            val people = given["people"].all(::somebody)
            val others = given["others"].i
            val count = othersOf(people, others)
            val there = There(people, given["there"].all(::somebody), others, "$count other${if (count == 1) "" else "s"}")
            val then = case["then"]
            val got = ringsOf(there, given["half"].n, own)
            assertEquals(then["rings"].i, got.rings)
            assertEquals(
                then["said"].all { Triple(it["words"].s, it["ring"].i, it["foot"].jsonPrimitive.boolean) },
                got.said.map { Triple(it.words, it.ring, it.round.foot) },
            )
            for ((said, wanted) in got.said.zip(then["said"].jsonArray)) {
                near(said.round.r, wanted["r"].n, length, said.words)
                near(said.round.at, wanted["at"].n, degrees, said.words)
                assertEquals(wanted["drops"].all { it["slot"].maybe }, said.drops.map { it.slot })
                for ((drop, at) in said.drops.zip(wanted["drops"].all { it["at"].n })) near(drop.at, at, degrees, "${said.words} drop")
            }
        }
    }

    @TestFactory
    fun winding(): List<DynamicTest> {
        val file = read("winding.json")
        val (length, degrees) = file.within("length") to file.within("degrees")
        return cases(file.getValue("winding").jsonArray, 11) { case ->
            val given = case["given"]
            val then = case["then"]
            val got = Winding(given["half"].n, given["rings"].i, given["placed"].i, given["unknown"].i)
            for ((name, value) in listOf("disc" to got.disc, "outer" to got.outer, "pitch" to got.pitch, "label" to got.label)) {
                near(value, then[name].n, length, name)
            }
            assertEquals(then["n"].i, got.n)
            for (turn in then["turns"].jsonArray) near(got.end(turn["end"].n) * 180 / PI, turn["degrees"].n, degrees, "piece ${turn["end"]}")
            val pin = got.pin
            if (then["pin"] is JsonNull) return@cases assertNull(pin)
            near(pin!!.x, then["pin"][0].n, length, "pin")
            near(pin.y, then["pin"][1].n, length, "pin")
        }
    }

    @TestFactory
    fun line(): List<DynamicTest> = cases(read("line.json").getValue("line").jsonArray, 6) { case ->
        val given = case["given"]
        val got = lineOf(given["people"].all { it.maybe }, given["squares"].all { it.maybe }, given["order"].all { it.i }, given["white"].i)
        assertEquals(case["then"]["pieces"].all { Piece(it["slot"].maybe, it["from"].i, it["to"].i) }, got.pieces)
        assertEquals(case["then"]["unknown"].i, got.unknown)
    }

    @TestFactory
    fun label(): List<DynamicTest> {
        val file = read("label.json")
        val within = file.within("length")
        return cases(file.getValue("label").jsonArray, 11) { case ->
            val given = case["given"]
            val got = labelOf(given["title"].s, given["facts"].all { it.s }, given["r"].n, own)
            assertEquals(case["then"].all { it["words"].s to it["high"].n }, got.map { it.words to it.high })
            for ((line, wanted) in got.zip(case["then"].jsonArray)) near(line.y, wanted["y"].n, within, line.words)
        }
    }

    @TestFactory
    fun held(): List<DynamicTest> {
        val file = read("held.json")
        val (length, side) = file.within("length") to file.within("side")
        return cases(file.getValue("held").jsonArray, 19) { case ->
            val given = case["given"]
            val then = case["then"]
            val eye = given["eye"].n
            val got = sidesOf(rows = given["tall"].n, cols = given["wide"].n)
            val now = heldHalf(got, eye, given["turn"].n * PI / 180)
            val rest = heldHalf(got, eye, PI)
            fun Sides.both() = listOf(wide, tall)
            for (k in 0..1) {
                near(got.both()[k], then["sides"][k].n, side, "side")
                near(now.both()[k], then["half"][k].n, length, "half")
                // On the screen, and as large there as the front.
                val seen = rest.both()[k] * eye / (eye - Numbers.held.middle)
                near(seen, then["back"][k].n, length, "back")
                near(seen, then["front"][k].n, length, "front")
            }
        }
    }

    @Test
    fun `the back changes size with the angle and never at once, and not at all while the front is to the reader`() {
        fun at(turn: Double) = heldHalf(Sides(1000.0, 1000.0), 16.0, turn).wide
        val step = PI / 1800
        var turn = 0.0
        while (turn < PI * 1.25) {
            assertTrue(abs(at(turn + step) - at(turn)) < 0.0005)
            turn += step
        }
        assertEquals(Numbers.held.half, at(PI / 2), 1e-12)
        assertEquals(Numbers.held.half, at(1.2))
        // As far past its back as a hand can turn it, it is as large as at rest.
        assertEquals(at(PI), at(PI + Numbers.hand.past), 1e-12)
    }

    @TestFactory
    fun baked(): List<DynamicTest> {
        val file = read("baked.json")
        return cases(file.getValue("baked").jsonArray, 3) { case ->
            val given = case["given"]
            fun somebody(it: JsonElement) = Somebody(if (it["name"] is JsonNull) null else it["name"].s, it["slot"].maybe)
            val back = BackFacts(
                number = given["number"].s, title = given["title"].s, facts = given["facts"].all { it.s },
                there = given["there"].let { There(it["people"].all(::somebody), it["there"].all(::somebody), it["others"].i, it["othersSaid"].s) },
                rows = given["rows"].i, cols = given["cols"].i, mask = given["mask"].all { it.s }, slots = given["slots"].all { it.maybe },
                squares = given["squares"].all { it.maybe }, order = given["order"].all { it.i },
            )
            val got = bake(planOf(back, own), given["dark"].jsonPrimitive.boolean)
            val numbers = Numbers.baked
            for (point in case["then"]["points"].jsonArray) {
                val x = (point["x"].n * Numbers.points / 1000).toInt()
                val y = (point["y"].n * Numbers.points / 1000).toInt()
                assertTrue(x < got.wide && y < got.tall)
                val at = (y * got.wide + x) * 4
                fun shape(k: Int) = (got.shape[at + k].toInt() and 255).toDouble()
                fun coat(k: Int) = (got.coat[at + k].toInt() and 255).toDouble()
                val where = "at ${point["x"]}, ${point["y"]}"
                near(shape(2) / numbers.high.times - numbers.high.under, point["high"].n, file.within("high"), "high $where")
                near(shape(3) / numbers.open.times, point["open"].n, file.within("open"), "open $where")
                for (k in 0..1) near((shape(k) - 128) / numbers.facing, point["facing"][k].n, file.within("facing"), "facing $where")
                for (k in 0..2) near(coat(k), point["colour"][k].n, file.within("colour"), "colour $where")
                near(coat(3) / 255, point["sheen"].n, file.within("sheen"), "sheen $where")
            }
        }
    }
}
