// The Settings ratchet (docs/design/copy-catalog.md §9): Settings wording lives in
// copy/settings.yaml, so a user-facing string literal in a Settings source file is a regression.
// The scan and what it misses are CopyRatchet's; this file names the Settings sources and holds
// their ArrivalCopy reads to the code-to-key mappings.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SettingsCopyRatchetTests {
    private val sources = CopyRatchet.uiSources

    /** The Settings tree's sources: the pages, their joinery, and the pieces only they draw. */
    private val settingsFiles: List<File>
        get() {
            val pieces = setOf("SwipeTestPad.kt", "SwipePadVerdict.kt", "SolvingTraceView.kt", "ReactionSetEdit.kt")
            return sources.listFiles().orEmpty()
                .filter { it.name.endsWith(".kt") && (it.name.startsWith("Settings") || it.name in pieces) }
                .sortedBy { it.name }
        }

    /** Compose debug labels name an animation for tooling; nobody reads or hears them. */
    private val animationLabels = setOf("lift", "settings")

    @Test
    fun noSettingsSourceRendersAStringLiteral_copyCatalog() {
        val files = settingsFiles
        assertTrue(files.size >= 9, "the scan sees the Settings sources: ${files.map { it.name }}")
        val found = files.flatMap { file ->
            CopyRatchet.literalsIn(file.readText(), animationLabels).map { "${file.name}: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "user-facing literals belong in copy/settings.yaml")
    }

    /** The ArrivalCopy members Settings may still call: each maps a code or a state onto catalog
     *  keys. A wording constant there would dodge the literal scan above, so nothing else is allowed. */
    private val arrivalMappings = setOf(
        "displayNameError", "reactionSetError", "deleteFailure",
        "settingsProviderRowValue", "settingsSignedInLine",
        "settingsSkipFilledExplanation", "settingsEndOfWordExplanation", "settingsBackspaceExplanation",
        "settingsOutlineMarksExplanation", "settingsSpaceExplanation", "settingsSwipePresetName", "swipePadVerdictLine",
    )

    @Test
    fun settingsReadsArrivalCopyOnlyThroughItsMappings_copyCatalog() {
        val used = settingsFiles.flatMap { CopyRatchet.arrivalCopyMembersIn(it.readText()) }.toSet()
        assertEquals(emptySet<String>(), used - arrivalMappings, "Settings wording reads Copy.settings")
    }

    @Test
    fun theMappingsHoldNoWording_copyCatalog() {
        val arrival = File(sources, "ArrivalCopy.kt").readText()
        for (name in arrivalMappings) {
            val start = arrival.indexOf("fun $name(")
            assertTrue(start >= 0, "ArrivalCopy.$name exists")
            val end = arrival.indexOf("\n\n", start).let { if (it < 0) arrival.length else it }
            val body = arrival.substring(start, end)
            // A when-branch key ("NAME_TOO_LONG" ->) is a §12 code, not wording.
            val wording = Regex(""""((?:[^"\\]|\\.)*)"""").findAll(body)
                .filterNot { body.substring(it.range.last + 1).trimStart().startsWith("->") }
                .map { it.groupValues[1] }
                .filter { lit -> lit.any { it in 'A'..'Z' || it in 'a'..'z' } }
                .toList()
            assertEquals(emptyList<String>(), wording, "ArrivalCopy.$name reads the catalog")
        }
    }
}
