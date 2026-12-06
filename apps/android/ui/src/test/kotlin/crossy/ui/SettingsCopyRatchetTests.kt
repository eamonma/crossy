// The ratchet (docs/design/copy-catalog.md, "What comes next"): Settings wording lives in
// copy/settings.yaml, so a user-facing string literal in a Settings source file is a regression.
// A plain source scan, kept simple on purpose. It finds a literal with a letter in it passed where
// text renders or is spoken: `Text(`, the Settings text slots (`SettingsLabel(`, `SettingsFooter(`,
// `SettingsErrorLine(`, `LegalRow(`), and `text =`, `contentDescription =`, `stateDescription =`,
// `label =`, `title =`, `header =`, `placeholder =`. It misses a literal routed through a local
// val, a helper outside that list, string concatenation after a non-literal first operand, a
// `buildString`, and anything in a file outside [settingsFiles]. Glyph-only literals (the ↗ and ↺
// marks, hidden from assistive tech) carry no letter and pass.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SettingsCopyRatchetTests {
    /** Gradle runs unit tests from the module directory. */
    private val sources = File("src/main/kotlin/crossy/ui")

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
        val found = files.flatMap { file -> literalsIn(file.readText()).map { "${file.name}: \"$it\"" } }
        assertEquals(emptyList<String>(), found, "user-facing literals belong in copy/settings.yaml")
    }

    /** The ArrivalCopy members Settings may still call: each maps a code or a state onto catalog
     *  keys. A wording constant there would dodge the literal scan above, so nothing else is allowed. */
    private val arrivalMappings = setOf(
        "displayNameError", "reactionSetError", "deleteFailure",
        "settingsProviderRowValue", "settingsSignedInLine",
        "settingsSkipFilledExplanation", "settingsEndOfWordExplanation", "settingsBackspaceExplanation",
        "settingsOutlineMarksExplanation", "settingsSwipePresetName", "swipePadVerdictLine",
    )

    @Test
    fun settingsReadsArrivalCopyOnlyThroughItsMappings_copyCatalog() {
        val used = settingsFiles.flatMap { file ->
            Regex("""\bArrivalCopy\.(\w+)""").findAll(file.readText()).map { it.groupValues[1] }.toList()
        }.toSet()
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

    @Test
    fun theScanCatchesEachShape_copyCatalog() {
        val source = """
            Text("Settings", fontSize = 13.sp)
            Text(
                "Two lines",
            )
            SettingsLabel("Sign out", g)
            Icon(icon, contentDescription = "Back")
            Modifier.semantics { stateDescription = "Counts" }
            SegmentOption(false, label = "Next clue")
            SettingsGroup(g, header = "Board")
            Text("↗", modifier = Modifier.clearAndSetSemantics {})
            Text(Copy.settings.title)
            val tween = animateDpAsState(target, label = "lift")
        """.trimIndent()
        assertEquals(
            listOf("Settings", "Two lines", "Sign out", "Back", "Counts", "Next clue", "Board"),
            literalsIn(source),
        )
    }

    private val sink = Regex(
        """(?:\b(?:Text|SettingsLabel|SettingsFooter|SettingsErrorLine|LegalRow)\(\s*|""" +
            """\b(?:text|contentDescription|stateDescription|label|title|header|placeholder)\s*=\s*)""" +
            """"((?:[^"\\]|\\.)*)"""",
    )

    private fun literalsIn(source: String): List<String> =
        sink.findAll(source)
            .map { it.groupValues[1] }
            .filter { literal ->
                // Templates are data, not wording: strip them before looking for a letter.
                val words = literal.replace(Regex("""\$\{[^}]*\}|\$\w+"""), "")
                words.any { it in 'A'..'Z' || it in 'a'..'z' } && literal !in animationLabels
            }
            .toList()
}
