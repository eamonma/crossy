// The post-game ratchet (docs/design/copy-catalog.md §9): the completion moment, the analysis panel
// and its parts, the titles, the momentum ribbon and the Share card button read copy/completion.yaml,
// copy/analysis.yaml, copy/titles.yaml and copy/share.yaml, so a user-facing literal in their sources
// is a regression. The room's chrome around them (the sealed pill, the solved line, the analysis door
// in ClueBar.kt) is held by RoomCopyRatchetTests. Two scans, as the room's: CopyRatchet's sink scan,
// and the strict scan that catches `const val` tables and `when` branches. The only literals left are
// data: the wire's title keys (TitleKey), the select codes passed to the catalog, and a format pattern.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class PostGameCopyRatchetTests {
    private val wholeFiles = listOf(
        "CompletionMoment.kt", "ConfettiOverlay.kt", "AnalysisPanel.kt", "AnalysisTabPicker.kt",
        "AnalysisPalette.kt", "MomentumRibbon.kt", "TitleLadder.kt", "RoomAnalysis.kt",
    )

    /** Data, not wording: the wire's lowercase-kebab title keys, the company select codes, and the
     *  clock digits' zero-padding pattern (RoomAnalysis.formatMSS). */
    private val data = TitleLadder.keys.toSet() + setOf("solo", "together", "%02d")

    private fun sources(): List<Pair<String, String>> =
        wholeFiles.map { it to File(CopyRatchet.uiSources, it).readText() }

    @Test
    fun noPostGameSourceRendersAStringLiteral_copyCatalog() {
        val found = sources().flatMap { (where, source) -> CopyRatchet.literalsIn(source, data).map { "$where: \"$it\"" } }
        assertEquals(
            emptyList<String>(),
            found,
            "user-facing literals belong in copy/completion.yaml, analysis.yaml, titles.yaml or share.yaml",
        )
    }

    @Test
    fun thePostGameSourcesHoldNoWordingAnywhere_copyCatalog() {
        val found = sources().flatMap { (where, source) ->
            CopyRatchet.wordingIn(source).filterNot { it in data }.map { "$where: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "post-game wording reads Copy; a wire key or a select code is named in this test")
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
