package crossy.studio

import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test

class PrintTests {
    /** What `printOf` in apps/web/src/studio/publishing/print.ts gives for the same puzzles. */
    @Test
    fun theStringIsTheWebsites() {
        val website = mapOf(
            "across and down, each numbered as a room numbers them" to "2bulq8llfb",
            "black squares and voids are both black in a room, with no solution" to "12e2z72hwwh",
            "a rebus is one square's solution" to "wrvrc0kodg",
            "clue-runs laws 1 to 5: a styled clue has runs, and a plain one has none" to "yfm5jqpaz0",
            "counts: plain after a styled clue" to "1ldnxeoeug2",
        )
        val here = StudioVectors.cases("publish.json").filter { it.name in website }.associate { it.name to printOf(it.document()) }
        assertEquals(website, here)
    }

    /** As the program says it, which the server does too: a difference here would call a published puzzle changed for ever. */
    @Test
    fun theNoteAndTheCopyrightLineAreTheWebsites() {
        val notes = listOf("", " \n\n ", "one", "\n\none\r\n\r\n\r\ntwo\rthree \n", "a\u3000b\u00a0 c", "a\n \n\t\nb", "a\nb\n\nc")
        for (note in notes) {
            val (blurb, copyright) = JsonPrimitive(note) to JsonPrimitive(note.take(5))
            val puzzle = draw(
                """{"grid":["CAT"],"meta":{"title":"Pets","blurb":$blurb,"copyright":$copyright},
                    "answers":{"CAT":{"clues":[{"id":"c","parts":[{"t":"Pet"}],"source":"maker","accepted":true}]}}}""",
            )
            assertSame(StudioRules.ask("compile", "document" to puzzle), compiled(opened(puzzle)))
        }
    }

    @Test
    fun aNoteIsNotAChange_andAClueOrATitleIs_INVS12() {
        val puzzle = draw(
            """{"grid":["CAT"],"meta":{"title":"Pets"},"answers":{"CAT":{"clues":
                [{"id":"c","parts":[{"t":"Pet"}],"source":"maker","accepted":true}]}}}""",
        )
        fun after(command: String) = printOf(opened(StudioRules.after(puzzle, readJson("[$command]")!!)))
        val print = printOf(opened(puzzle))
        assertNotNull(print)
        assertEquals(print, after("""{"type":"setNotes","notes":"Too easy?"}"""))
        assertEquals(print, after("""{"type":"setAnswer","letters":"CAT","fields":{"note":"private"}}"""))
        assertNotEquals(print, after("""{"type":"editClue","letters":"CAT","clueId":"c","parts":[{"t":"Moggy"}]}"""))
        assertNotEquals(print, after("""{"type":"setMeta","meta":{"title":"Cats"}}"""))
        assertNotEquals(print, after("""{"type":"setMeta","meta":{"copyright":"© 2026 A. Maker"}}"""))
        assertNotEquals(print, after("""{"type":"setMeta","meta":{"blurb":"Mind the gap."}}"""))
        assertEquals(null, after("""{"type":"clear","squares":[0]}"""))
    }
}
