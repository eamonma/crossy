package crossy.studio

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** Check D12 where the cases do not go: at its limits, and with every part wrong, as the program the app ships with has it. */
class KeptFileTests {
    private fun kept(text: String) = draw("""{"grid":["CAT"],"kept":$text}""")

    private fun isSound(text: String): Boolean {
        val document = kept(text)
        val here = validate(document).map { it.rule to it.at }
        val there = StudioRules.ask("validate", "document" to document).list!!.map { it.obj!!["rule"].string to it.obj!!["at"].string }
        assertEquals(there, here, text.take(80))
        return here.isEmpty()
    }

    @Test
    fun itsLimitsAreTheWebsites() {
        fun long(length: Int) = """{"from":"ipuz","fields":{"a":"${"é".repeat(length)}"}}"""
        val most = Limits.KEPT - long(0).length
        fun deep(levels: Int) = """{"from":"ipuz","fields":{"a":${"[".repeat(levels)}${"]".repeat(levels)}}}"""
        val asked = listOf(
            """{"from":"ipuz"}""", """{"from":"puz"}""", "null", long(most), long(most + 1), deep(10), deep(11),
            """{"from":"ipuz","fields":[]}""", """{"from":"ipuz","fields":null}""", """{"from":"ipuz","clues":{"c":1}}""",
            """{"from":"ipuz","headings":{"across":"Side to side"}}""", """{"from":"ipuz","headings":{"across":1}}""",
            """{"from":"ipuz","was":{"puzzle":null}}""", """{"from":"ipuz","extensions":{"a":{"goesWith":"*"}}}""",
        )
        val sound = listOf(true, false, false, true, false, true, false, false, false, false, true, false, false, true)
        assertEquals(sound, asked.map(::isSound))
    }
}
