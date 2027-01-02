// A clue's styles as a reader sees them (PROTOCOL.md section 12, apps/ios ClueRunTextTests, apps/web
// ClueText.test): what each style looks like, that the words stay the clue's own, and every clue of
// vectors/v1/clue-runs drawn. The raw markup in those vectors is the server's to read; Android draws
// what the server answers.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import crossy.protocol.Clue
import crossy.protocol.ClueRef
import crossy.protocol.ClueRun
import crossy.protocol.Direction
import crossy.protocol.ProtocolJson
import crossy.store.endgame.GridWord
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

class ClueProseTests {
    /** How one letter is drawn. */
    private data class Look(val italic: Boolean = false, val bold: Boolean = false, val small: Boolean = false, val lift: Int = 0) {
        companion object {
            fun of(styles: List<String>) = Look(
                italic = "i" in styles,
                bold = "b" in styles,
                small = "sub" in styles || "sup" in styles,
                lift = if ("sup" in styles) 1 else if ("sub" in styles) -1 else 0,
            )
        }
    }

    private fun AnnotatedString.looks(): List<Look> = text.indices.map { at ->
        spanStyles.filter { at in it.start until it.end }.fold(Look()) { look, (style) ->
            Look(
                look.italic || style.fontStyle == FontStyle.Italic,
                look.bold || style.fontWeight == FontWeight.Bold,
                look.small || (style.fontSize.isEm && style.fontSize.value < 1f),
                look.lift + (style.baselineShift?.multiplier ?: 0f).let { if (it > 0) 1 else if (it < 0) -1 else 0 },
            )
        }
    }

    private fun looksOf(vararg styles: String) = clueProse("x", listOf(ClueRun("x", styles.toList()))).looks().single()

    @Test
    fun `each style has its look, and two together have both`() {
        assertEquals(Look(italic = true), looksOf("i"))
        assertEquals(Look(bold = true), looksOf("b"))
        assertEquals(Look(small = true, lift = -1), looksOf("sub"))
        assertEquals(Look(small = true, lift = 1), looksOf("sup"))
        assertEquals(Look(italic = true, bold = true), looksOf("b", "i"))
        assertEquals(Look(italic = true, small = true, lift = 1), looksOf("i", "sup"))
    }

    @Test
    fun `a style this build does not know is left out, and the ones it knows stay`() {
        assertEquals(Look(), looksOf("strike"))
        assertEquals(Look(bold = true, italic = true), looksOf("b", "strike", "i"))
    }

    @Test
    fun `a clue with no runs is its own words and nothing else`() {
        assertEquals(AnnotatedString("Pet"), clueProse("Pet", null))
        assertEquals(AnnotatedString("Pet"), clueProse("Pet", emptyList()))
    }

    @Test
    fun `the clue on the wire and the word of a finished grid read the same`() {
        val runs = listOf(ClueRun("The "), ClueRun("wet", listOf("i")), ClueRun(" one"))
        val prose = Clue(1, "The wet one", listOf(0), runs).prose
        assertEquals(3, prose.looks().count { it.italic })
        val word = GridWord(ClueRef(1, Direction.ACROSS), listOf(0), "The wet one", runs)
        assertEquals(prose, mapOf("1-a" to word).proseOf(word.clue))
        assertEquals(AnnotatedString(""), emptyMap<String, GridWord>().proseOf(word.clue))
    }

    @Test
    fun `every clue in the clue-runs vectors is drawn in its own words and styles, PROTOCOL 12`() {
        val files = File(vectors(), "v1/clue-runs").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
        var drawn = 0
        for (file in files) for (case in Json.parseToJsonElement(file.readText()).jsonArray) {
            val name = "${file.name}: ${case.jsonObject.getValue("name").jsonPrimitive.content}"
            val then = case.jsonObject.getValue("then").jsonObject
            val text = then.getValue("text").jsonPrimitive.content
            val runs = then["runs"]?.let { ProtocolJson.decodeFromJsonElement(ListSerializer(ClueRun.serializer()), it) }
            val prose = clueProse(text, runs)
            assertEquals(text, prose.text, name)
            assertEquals(runs?.flatMap { run -> run.t.map { Look.of(run.s) } } ?: text.map { Look() }, prose.looks(), name)
            drawn++
        }
        assertTrue(drawn > 0, "no clue-runs vectors found")
    }

    private fun vectors(): File =
        generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "vectors") }.first { File(it, "v1/clue-runs").isDirectory }
}
