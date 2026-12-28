// The personalities in English through the real catalog (copy/personality.yaml): every key of the table is
// bound to its accessor, every line of vectors/endgame/personalities/lines.json is said, and no name is also
// a title's (names.json).

package crossy.ui.personalities

import crossy.protocol.EndgameWire
import crossy.protocol.WireSentence
import crossy.store.endgame.PersonalityWords
import crossy.store.endgame.TitleValue
import crossy.store.endgame.TitleWords
import crossy.ui.CopyRatchet
import crossy.ui.EndgameTitleCatalog
import crossy.ui.copy.EnglishCopy
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class PersonalityCopyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun vector(name: String): JsonObject {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/personalities").isDirectory) at = at.parentFile
        return Json.parseToJsonElement(File(at!!, "vectors/endgame/personalities/$name").readText()).jsonObject
    }

    @Test
    fun everyKeyOfTheTableSaysThroughTheCatalog() {
        for ((key, args) in PersonalityWords.KEYS) {
            val text = PersonalityCatalog.format(key, args.mapValues { (_, type) -> if (type == TitleValue.COUNT || type == TitleValue.NUMBER) 3 else "X" })
            assertNotNull(text, key)
            assertFalse(text!!.isBlank() || text.contains("{") || text.contains("%"), "$key: $text")
        }
    }

    /** lines.json's lines in its order, as this phone says them. */
    private val said = listOf(
        "Dropped in for one square, in 23 Across.",
        "Showed up both times we sat down.",
        "Showed up all three times we sat down.",
        "Put 11 of 15 squares in the same corner.",
        "Put all 8 squares in the same corner.",
        "Placed 12 squares, each one right first time.",
        "Placed at least four squares in every tenth of the solve.",
        "Typed 61 letters, do-overs included.",
        "Placed 10 of 16 squares after the grid was two thirds done.",
        "Placed all 9 squares after the grid was two thirds done.",
        "Placed 9 of 14 squares before the grid was a third done.",
        "Placed all 9 squares before the grid was a third done.",
        "Placed 62 squares.",
        "Put the first letter in six answers someone else finished.",
        "Finished five answers someone else started.",
        "Left squares in 13 of the grid's 15 rows.",
        "Left squares in every row of the grid.",
        "Placed more than half the squares in each of three long answers.",
        "Put letters in 12 different answers.",
    )

    @Test
    fun linesJson_everyLineOnTheWireIsReadAndSaid() {
        val people = vector("lines.json").getValue("cases").jsonArray.map { it.jsonObject.getValue("then") }
        val read = EndgameWire.readPicksResponse("""{ "picks": [], "personalities": $people }""")!!.personalities
        assertEquals(said, PersonalityWords.sayAll(read, PersonalityCatalog).map { it.line })
    }

    @Test
    fun namesJson_everyKindsNameIsTheCatalogs_andNoTitleSharesOne() {
        val names = vector("names.json").getValue("personalities").jsonObject.mapValues { it.value.jsonPrimitive.content }
        val kinds = vector("keys.json").getValue("kinds").jsonObject
        assertEquals(kinds.keys, names.keys)
        for ((kind, name) in names) {
            val key = kinds.getValue(kind).jsonObject.getValue("name").jsonPrimitive.content
            assertEquals(name, PersonalityWords.say(WireSentence(key, emptyMap()), PersonalityCatalog), kind)
        }
        val bare = names.values.map { it.substringAfter(" ") }.toSet()
        for (key in TitleWords.KEYS.keys.filter { it.endsWith(".name") }) {
            val title = EndgameTitleCatalog.format(key, emptyMap())!!
            assertFalse(title.removePrefix("The ").lowercase() in bare, title)
        }
    }

    @Test
    fun theSourcesHoldNoWording_copyCatalog() {
        val data = PersonalityWords.KEYS.keys + PersonalityWords.KEYS.values.flatMap { it.keys }
        val found = File(CopyRatchet.uiSources, "personalities").listFiles { f -> f.extension == "kt" }!!.sorted().flatMap { file ->
            val source = file.readText()
            (CopyRatchet.literalsIn(source, data) + CopyRatchet.wordingIn(source).filterNot { it in data }).distinct().map { "${file.name}: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "the personalities' wording belongs in copy/personality.yaml")
    }
}
