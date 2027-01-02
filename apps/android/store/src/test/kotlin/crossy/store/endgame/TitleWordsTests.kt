// A title's words (design/post-game/ENDGAME.md sections 5.9 and 7.2). The server chooses each key; the
// device looks it up under endgame.title, formats each value by its type and drops a title it cannot
// say whole: a key, a value type or an argument it does not know, or an argument missing. It never
// reads `kind` to choose words. Spans and moments read in rounded prose by
// vectors/endgame/titles/durations.json. The English wording itself is :ui's EndgameTitleCopyTests.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameWire
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.protocol.WireValue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/** A catalog that shows what it was handed: the key and its arguments, in name order. */
object PlainTitleCatalog : TitleCatalog {
    override fun format(key: String, args: Map<String, Any>): String? =
        if (key.endsWith(".missing")) null else "$key(" + args.toSortedMap().entries.joinToString(", ") { "${it.key}=${it.value}" } + ")"
    override fun digit(n: Int): String = listOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")[n]
    override fun span(unit: SpanUnit, count: Int, amount: String): String = "$amount ${unit.wire}"
    override fun moment(span: String): String = "$span in"
    override fun clueName(clue: ClueRef): String = "${clue.number} ${clue.direction.name.lowercase()}"
    override fun closing(solo: Boolean): String = if (solo) "You solved the puzzle." else "We solved the puzzle."
}

class TitleWordsTests {
    private fun vectors(): File {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/titles").isDirectory) at = at.parentFile
        return File(at!!, "vectors/endgame/titles")
    }

    private fun read(name: String): JsonElement = Json.parseToJsonElement(File(vectors(), name).readText())

    @Test
    fun theTableKnowsEveryKeyOfKeysJsonWithItsArgumentNamesAndTypes() {
        val root = read("keys.json").jsonObject
        val keys = root.getValue("keys").jsonArray.associate { entry ->
            val o = entry.jsonObject
            o.getValue("key").jsonPrimitive.content to o.getValue("args").jsonObject.mapValues { (_, v) ->
                TitleValue.valueOf(v.jsonPrimitive.content.uppercase())
            }
        }
        assertEquals(keys, TitleWords.KEYS)
        // Every kind's name and lines are keys the table holds.
        for ((kind, k) in root.getValue("kinds").jsonObject) {
            val o = k.jsonObject
            assertTrue(o.getValue("name").jsonPrimitive.content in TitleWords.KEYS, kind)
            for (line in o.getValue("lines").jsonArray) assertTrue(line.jsonPrimitive.content in TitleWords.KEYS, kind)
        }
        assertEquals(TitleValue.entries.map { it.name.lowercase() }, root.getValue("valueTypes").jsonArray.map { it.jsonPrimitive.content })
    }

    @Test
    fun aSpanReadsInTheLargestUnitItReachesRoundedTiesUp_durationsJson() {
        for (c in read("durations.json").jsonObject.getValue("cases").jsonArray) {
            val o = c.jsonObject
            val seconds = o.getValue("seconds").jsonPrimitive.double
            val expected = Span(SpanUnit.entries.first { it.wire == o.getValue("unit").jsonPrimitive.content }, o.getValue("amount").jsonPrimitive.int)
            assertEquals(expected, TitleWords.span(seconds), "$seconds s")
        }
    }

    @Test
    fun aSpanIsSaidInItsUnitWithItsAmountWrittenOut() {
        assertEquals("under a second", TitleWords.duration(0.4, object : TitleCatalog by PlainTitleCatalog {
            override fun span(unit: SpanUnit, count: Int, amount: String) = if (unit == SpanUnit.UNDER_SECOND) "under a second" else "?"
        }))
        assertEquals("four minute", TitleWords.duration(241.0, PlainTitleCatalog))
        assertEquals("28 second", TitleWords.duration(28.4, PlainTitleCatalog))
        assertEquals("21 hour", TitleWords.duration(74448.0, PlainTitleCatalog))
    }

    @Test
    fun aNumeralIsAWordUnderTenAndDigitsFromTen() {
        assertEquals("zero", TitleWords.numeral(0, PlainTitleCatalog))
        assertEquals("nine", TitleWords.numeral(9, PlainTitleCatalog))
        assertEquals("10", TitleWords.numeral(10, PlainTitleCatalog))
        assertEquals("186", TitleWords.numeral(186, PlainTitleCatalog))
    }

    @Test
    fun everyTitleOfLinesJsonIsSaid() {
        for (c in read("lines.json").jsonArray) {
            val name = c.jsonObject.getValue("name").jsonPrimitive.content
            val body = """{ "picks": [], "titles": ${c.jsonObject.getValue("then")} }"""
            val titles = EndgameWire.readPicksResponse(body)!!.titles!!
            val said = TitleWords.sayAll(titles, PlainTitleCatalog)
            assertEquals(titles.reveal, said.map { it.title }, name)
        }
    }

    private fun title(name: WireSentence, line: WireSentence, kind: String = "sprinter") =
        WireTitle(kind, listOf("u1"), 16.0, listOf(0, 1, 2), name, line)

    private val sprinterName = WireSentence("sprinter.name", emptyMap())
    private val sprinterLine = WireSentence(
        "sprinter.line",
        mapOf("count" to WireValue.Count(14), "amount" to WireValue.Numeral(14), "span" to WireValue.Duration(28.4)),
    )

    @Test
    fun eachValueIsFormattedByItsType() {
        val said = TitleWords.say(title(sprinterName, sprinterLine), PlainTitleCatalog)!!
        assertEquals("sprinter.name()", said.name)
        // A count selects the plural and travels as a number; the numeral is printed, written out.
        assertEquals("sprinter.line(amount=14, count=14, span=28 second)", said.line)
        val referee = WireSentence(
            "referee.line",
            mapOf("time" to WireValue.Time(1115.0), "count" to WireValue.Count(3), "amount" to WireValue.Numeral(3)),
        )
        assertEquals("referee.line(amount=three, count=3, time=19 minute in)", TitleWords.say(referee, PlainTitleCatalog))
        val hinge = WireSentence(
            "hinge.line",
            mapOf("clue" to WireValue.Clue(ClueRef(17, Direction.ACROSS)), "other" to WireValue.Clue(ClueRef(4, Direction.DOWN))),
        )
        assertEquals("hinge.line(clue=17 across, other=4 down)", TitleWords.say(hinge, PlainTitleCatalog))
        val blitz = WireSentence("blitz.line", mapOf("squares" to WireValue.Number(186), "span" to WireValue.Duration(540.0)))
        assertEquals("blitz.line(span=nine minute, squares=186)", TitleWords.say(blitz, PlainTitleCatalog))
    }

    @Test
    fun aTitleWithAKeyItDoesNotKnowIsDropped() {
        assertNull(TitleWords.say(title(WireSentence("comet.name", emptyMap()), sprinterLine), PlainTitleCatalog))
        assertNull(TitleWords.say(title(sprinterName, WireSentence("sprinter.lineNew", sprinterLine.args)), PlainTitleCatalog))
    }

    @Test
    fun aTitleWithAnArgumentItDoesNotKnowIsDropped() {
        val extra = WireSentence("sprinter.line", sprinterLine.args + ("pace" to WireValue.Count(2)))
        assertNull(TitleWords.say(title(sprinterName, extra), PlainTitleCatalog))
        val extraOnName = WireSentence("sprinter.name", mapOf("count" to WireValue.Count(2)))
        assertNull(TitleWords.say(title(extraOnName, sprinterLine), PlainTitleCatalog))
    }

    @Test
    fun aTitleMissingAnArgumentIsDropped() {
        val missing = WireSentence("sprinter.line", sprinterLine.args - "span")
        assertNull(TitleWords.say(title(sprinterName, missing), PlainTitleCatalog))
    }

    @Test
    fun aTitleWithAValueOfTheWrongOrAnUnknownTypeIsDropped() {
        val wrong = listOf(
            "amount" to WireValue.Count(14),
            "count" to WireValue.Numeral(14),
            "span" to WireValue.Time(28.4),
            "span" to WireValue.Unreadable,
        )
        for ((arg, value) in wrong) {
            val line = WireSentence("sprinter.line", sprinterLine.args + (arg to value))
            assertNull(TitleWords.say(title(sprinterName, line), PlainTitleCatalog), "$arg=$value")
        }
    }

    @Test
    fun aTitleTheCatalogCannotSayIsDropped() {
        val name = WireSentence("sprinter.name", emptyMap())
        val catalog = object : TitleCatalog by PlainTitleCatalog {
            override fun format(key: String, args: Map<String, Any>): String? = if (key == "sprinter.line") null else PlainTitleCatalog.format(key, args)
        }
        assertNull(TitleWords.say(title(name, sprinterLine), catalog))
    }

    @Test
    fun theWordsComeFromTheKeysNeverTheKind() {
        // A kind this build has never heard of, with keys it knows, is said by its keys.
        val said = TitleWords.say(title(WireSentence("closer.name", emptyMap()), sprinterLine, kind = "comet"), PlainTitleCatalog)
        assertNotNull(said)
        assertEquals("closer.name()", said!!.name)
    }

    @Test
    fun theTitlesAreSaidInTheOrderSentWithTheUnsayableDropped() {
        val bad = title(WireSentence("comet.name", emptyMap()), sprinterLine, kind = "comet")
        val a = title(sprinterName, sprinterLine)
        val b = title(WireSentence("closer.name", emptyMap()), WireSentence("closer.line", mapOf(
            "clue" to WireValue.Clue(ClueRef(14, Direction.ACROSS)), "span" to WireValue.Duration(120.0),
        )), kind = "closer")
        assertEquals(listOf(a, b), TitleWords.sayAll(WireTitles(listOf(a, bad, b)), PlainTitleCatalog).map { it.title })
        assertEquals(emptyList<SaidTitle>(), TitleWords.sayAll(null, PlainTitleCatalog))
        assertEquals(emptyList<SaidTitle>(), TitleWords.sayAll(WireTitles(emptyList()), PlainTitleCatalog))
    }
}
