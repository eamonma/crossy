// Which entries a clue names (DESIGN.md D26), from the vectors all three platforms run
// (vectors/salience/links.json). A phone's regex engine is ICU and these tests' is the JVM's, so the
// last test holds the patterns to parts the two read alike.

package crossy.ui

import crossy.protocol.Clue
import crossy.ui.SalienceVectors.only
import crossy.ui.SalienceVectors.text
import crossy.ui.SalienceVectors.texts
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

class SalienceLinksTests {
    @Test
    fun `the reader knows every file in the family`() {
        assertEquals(
            listOf("README.md", "board.json", "clock.json", "layers.json", "links.json"),
            SalienceVectors.folder.list()!!.sorted(),
        )
    }

    @TestFactory
    fun `links json, D26`() = SalienceVectors.cases("links.json") { c ->
        val given = c.getValue("given").jsonObject.only("clues", "active")
        val across = mutableListOf<Clue>()
        val down = mutableListOf<Clue>()
        for ((entry, text) in given.getValue("clues").jsonObject) {
            val list = when (entry.last()) {
                'A' -> across
                'D' -> down
                else -> error("not an entry: $entry")
            }
            list += Clue(entry.dropLast(1).toInt(), if (text is JsonNull) "" else text.jsonPrimitive.content, emptyList())
        }
        val active = given.getValue("active").takeUnless { it is JsonNull }?.jsonPrimitive?.content
        val isAcross = active?.last() == 'A'
        val clue = active?.let { id -> (if (isAcross) across else down).single { "${it.number}" == id.dropLast(1) } }
        val names = c.getValue("then").jsonObject.only("names").getValue("names").texts()
        assertEquals(names.toSet(), referencedKeys(clue, isAcross, across, down), c.text("name"))
    }

    @Test
    fun `INV-1 the patterns say nothing the JVM and ICU read differently`() {
        // \s, \w and \b are ASCII on one engine and Unicode on the other, and Kotlin's IGNORE_CASE folds
        // letters outside ASCII. The patterns spell out what they mean instead.
        for (pattern in CLUE_REF_PATTERNS) {
            assertFalse(Regex("""\\[sSwWbBdD]""").containsMatchIn(pattern.pattern), pattern.pattern)
            assertEquals(emptySet<RegexOption>(), pattern.options, pattern.pattern)
        }
    }
}
