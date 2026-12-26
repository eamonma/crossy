// The post-game ratchet (docs/design/copy-catalog.md section 9): the completion moment and what a finished
// board reads hold no wording, so a user-facing literal in their sources is a regression. The endgame's
// sources are held by EndgameCopyRatchetTests, the room's chrome by RoomCopyRatchetTests. Two scans, as
// the room's: CopyRatchet's sink scan, and the strict scan that catches `const val` tables and `when`
// branches. The only literals left are data: the select codes passed to the catalog.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class PostGameCopyRatchetTests {
    private val wholeFiles = listOf(
        "CompletionMoment.kt", "ConfettiOverlay.kt", "AnalysisPalette.kt", "RoomAnalysis.kt",
    )

    /** Data, not wording: the company select codes. */
    private val data = setOf("solo", "together")

    private fun sources(): List<Pair<String, String>> =
        wholeFiles.map { it to File(CopyRatchet.uiSources, it).readText() }

    @Test
    fun noPostGameSourceRendersAStringLiteral_copyCatalog() {
        val found = sources().flatMap { (where, source) -> CopyRatchet.literalsIn(source, data).map { "$where: \"$it\"" } }
        assertEquals(
            emptyList<String>(),
            found,
            "user-facing literals belong in copy/",
        )
    }

    @Test
    fun thePostGameSourcesHoldNoWordingAnywhere_copyCatalog() {
        val found = sources().flatMap { (where, source) ->
            CopyRatchet.wordingIn(source).filterNot { it in data }.map { "$where: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "post-game wording reads Copy; a select code is named in this test")
    }

    @Test
    fun thePostGameWordingTableIsGone_copyCatalog() {
        val sources = CopyRatchet.uiSources.listFiles().orEmpty().filter { it.name.endsWith(".kt") }.joinToString("\n") { it.readText() }
        assertFalse(Regex("""\bobject AnalysisCopy\b""").containsMatchIn(sources), "AnalysisCopy holds wording; read Copy")
    }

    @Test
    fun theAllowedLiteralsAreDataTheCodeStillUses_copyCatalog() {
        // Each allowed literal is still where it is named, so a stale allowance is found.
        val wording = sources().flatMap { (_, source) -> CopyRatchet.wordingIn(source) }.toSet() +
            CopyRatchet.wordingIn(File(CopyRatchet.uiSources, "TerminalChrome.kt").readText())
        for (literal in data) assertEquals(true, literal in wording, "\"$literal\" is still read")
    }
}
