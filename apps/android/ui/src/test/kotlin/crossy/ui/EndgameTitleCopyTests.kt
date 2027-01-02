// The titles in English through the real catalog (copy/endgame.yaml, endgame.title and
// endgame.reveal, generated into Copy.kt and copy_endgame.xml): every key of the title table is bound
// to its accessor, numerals under ten are words, and spans and moments read in rounded prose
// (design/post-game/ENDGAME.md section 5.9; vectors/endgame/titles/durations.json).

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameWire
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import crossy.store.endgame.TitleValue
import crossy.store.endgame.TitleWords
import crossy.ui.copy.EnglishCopy
import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class EndgameTitleCopyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun say(key: String, vararg args: Pair<String, WireValue>) =
        TitleWords.say(WireSentence(key, args.toMap()), EndgameTitleCatalog)

    @Test
    fun everyKeyOfTheTitleTableSaysThroughTheCatalog() {
        for ((key, args) in TitleWords.KEYS) {
            val text = EndgameTitleCatalog.format(key, args.mapValues { (_, type) ->
                if (type == TitleValue.COUNT || type == TitleValue.NUMBER) 3 else "X"
            })
            assertNotNull(text, key)
            assertTrue(text!!.isNotBlank(), key)
            assertFalse(text.contains("{") || text.contains("%"), "$key left an argument unformatted: $text")
        }
        assertNull(EndgameTitleCatalog.format("comet.name", emptyMap()))
    }

    @Test
    fun theLinesReadAsTheDesignSaysThemAloud() {
        assertEquals("The sprinter", say("sprinter.name"))
        assertEquals(
            "For rattling off 14 squares in 28 seconds.",
            say("sprinter.line", "count" to WireValue.Count(14), "amount" to WireValue.Numeral(14), "span" to WireValue.Duration(28.4)),
        )
        assertEquals(
            "For calling a check 19 minutes in. The check caught three wrong squares.",
            say("referee.line", "time" to WireValue.Time(1115.0), "count" to WireValue.Count(3), "amount" to WireValue.Numeral(3)),
        )
        assertEquals(
            "For getting the very last square, in 14 Across. That square held out for two minutes.",
            say("closer.line", "clue" to WireValue.Clue(ClueRef(14, Direction.ACROSS)), "span" to WireValue.Duration(120.0)),
        )
        assertEquals(
            "All 186 squares in nine minutes.",
            say("blitz.line", "squares" to WireValue.Number(186), "span" to WireValue.Duration(540.0)),
        )
        assertEquals("We came back 44 hours later and finished the puzzle.", say("secondWind.line", "span" to WireValue.Duration(158400.0)))
        assertEquals("For chipping in on 33 Across, one letter each.", say("potluck.lineOneEach", "clue" to WireValue.Clue(ClueRef(33, Direction.ACROSS))))
    }

    @Test
    fun aSpanReadsInRoundedProse_durationsJson() {
        val cases = mapOf(
            0.4 to "under a second", 1.0 to "one second", 9.5 to "10 seconds", 59.5 to "one minute",
            241.0 to "four minutes", 3570.0 to "one hour", 74448.0 to "21 hours", 216000.0 to "three days",
        )
        for ((seconds, text) in cases) assertEquals(text, TitleWords.duration(seconds, EndgameTitleCatalog), "$seconds s")
        assertEquals("19 minutes in", EndgameTitleCatalog.moment(TitleWords.duration(1115.0, EndgameTitleCatalog)))
    }

    @Test
    fun theClosingLineIsTheRoomsOrTheSolversAlone() {
        assertEquals("We solved the puzzle.", EndgameTitleCatalog.closing(solo = false))
        assertEquals("You solved the puzzle.", EndgameTitleCatalog.closing(solo = true))
    }

    @Test
    fun everyTitleOfLinesJsonIsSaidInEnglish() {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/titles").isDirectory) at = at.parentFile
        val cases = kotlinx.serialization.json.Json.parseToJsonElement(File(at!!, "vectors/endgame/titles/lines.json").readText())
        for (c in (cases as kotlinx.serialization.json.JsonArray)) {
            val then = (c as kotlinx.serialization.json.JsonObject).getValue("then")
            val titles = EndgameWire.readPicksResponse("""{ "picks": [], "titles": $then }""")!!.titles!!
            val said = TitleWords.sayAll(titles, EndgameTitleCatalog)
            assertEquals(titles.reveal.size, said.size)
            for (s in said) {
                assertFalse(s.name.isBlank() || s.line.isBlank(), s.title.kind)
                assertFalse(Regex("[{}%]").containsMatchIn(s.name + s.line), "${s.title.kind}: ${s.name} / ${s.line}")
            }
        }
    }
}
