package crossy.hand

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File
import kotlin.math.abs

/** Every case of vectors/hand. They outrank what is here (CLAUDE.md). */
class HandVectorTests {
    private val folder = File(System.getProperty("user.dir"), "../../../vectors/hand")

    private fun read(file: String): JsonElement = Json.parseToJsonElement(File(folder, file).readText())
    private fun cases(file: String): List<JsonObject> = read(file).jsonArray.map { it.jsonObject }
    private fun JsonObject.string(key: String): String? = get(key)?.jsonPrimitive?.contentOrNull
    private fun numbers(list: JsonElement): List<Double> = list.jsonArray.map { it.jsonPrimitive.double }

    private fun hand(lines: JsonElement) = Hand(
        lines.jsonArray.map { line ->
            line.jsonArray.map { point ->
                val (x, y, width, time) = numbers(point)
                HandPoint(x, y, width, time)
            }
        },
    )
    private fun bytes(hex: String) = hex.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    private fun hex(bytes: ByteArray?) = bytes?.joinToString("") { "%02x".format(it) }

    @Test
    fun thereIsNoFileThatIsNotRead() {
        assertEquals(
            listOf("README.md", "outline.json", "read.json", "refused.json", "write.json"),
            folder.list()!!.filterNot { it.startsWith(".") }.sorted(),
        )
    }

    @Test
    fun read() {
        val cases = cases("read.json")
        for (one in cases) {
            val name = one.string("name")
            val wanted = hand(one.getValue("lines"))
            val (bytes, text) = one.string("bytes")!! to one.string("text")!!
            assertEquals(HandRead.Read(wanted), Hand.read(bytes(bytes)), name)
            assertEquals(HandRead.Read(wanted), Hand.read(text), name)
            assertEquals(bytes, hex(wanted.bytes()), name)
            assertEquals(text, wanted.text(), name)
            assertEquals(wanted.lines.last().last().time, wanted.seconds, name)
        }
        assertEquals(Hand.LONGEST_BYTES, cases.maxOf { it.string("bytes")!!.length / 2 })
        assertEquals(LONGEST_TEXT, cases.maxOf { it.string("text")!!.length })
    }

    @Test
    fun write() {
        for (one in cases("write.json")) {
            val wanted = one.string("bytes")
            val hand = hand(one.getValue("lines"))
            assertEquals(wanted, hex(hand.bytes()), one.string("name"))
            if (wanted == null) assertNull(hand.text(), one.string("name"))
        }
    }

    @Test
    fun aNumberThatIsNoneIsTheLeastThereIs() {
        val none = Hand(listOf(listOf(HandPoint(Double.NaN, Double.NaN, Double.NaN, Double.NaN))))
        assertEquals("01010100000000", hex(none.bytes()))
    }

    @Test
    fun refused() {
        for (one in cases("refused.json")) {
            val got = one.string("bytes")?.let { Hand.read(bytes(it)) } ?: Hand.read(one.string("text")!!)
            val why = HandRefusal.entries.single { it.name.equals(one.string("why"), ignoreCase = true) }
            assertEquals(HandRead.Refused(why), got, one.string("name"))
        }
    }

    @Test
    fun outline() {
        val file = read("outline.json").jsonObject
        val within = file.getValue("within").jsonPrimitive.double
        for (one in file.getValue("hands").jsonArray.map { it.jsonObject }) {
            val hand = (Hand.read(one.string("text")!!) as HandRead.Read).hand
            for (shown in one.getValue("shown").jsonArray.map { it.jsonObject }) {
                val until = shown.getValue("until").jsonPrimitive.doubleOrNull ?: Double.POSITIVE_INFINITY
                val what = "${one.string("name")}, until $until"
                val drawn = hand.outline(until, shown.getValue("least").jsonPrimitive.double).map { part ->
                    when (part) {
                        is HandPart.Round -> "round" to listOf(part.at.x, part.at.y, part.radius)
                        is HandPart.Ribbon -> "ribbon" to part.places.flatMap { listOf(it.x, it.y) }
                    }
                }
                val wanted = (shown.getValue("parts") as JsonArray).map { part ->
                    part.jsonObject.entries.single().let { (kind, list) -> kind to numbers(list) }
                }
                assertEquals(wanted.map { (kind, list) -> kind to list.size }, drawn.map { (kind, list) -> kind to list.size }, what)
                val far = drawn.flatMap { it.second }.zip(wanted.flatMap { it.second }) { a, b -> abs(a - b) }
                assertTrue((far.maxOrNull() ?: 0.0) <= within, what)
            }
        }
    }
}
