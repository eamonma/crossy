// The ratchet's source scan (docs/design/copy-catalog.md §9), shared by the per-surface ratchets:
// interface copy lives in copy/*.yaml, so a user-facing string literal in a migrated source is a
// regression. Kept simple on purpose. It finds a literal with a letter in it passed where text
// renders or is spoken: `Text(`, the Settings text slots (`SettingsLabel(`, `SettingsFooter(`,
// `SettingsErrorLine(`, `LegalRow(`), a tab label (`ShellTabItem(`, any positional slot), and
// `text =`, `contentDescription =`, `stateDescription =`, `label =`, `title =`, `header =`,
// `placeholder =`, `error =`, `message =`, either branch of an `if` that picks a literal
// (`Text(if (isBusy) "Joining..." else "Join")`), and an elvis fallback (`title ?: "Untitled"`).
// It misses a literal routed through a local val, a helper
// outside that list, string concatenation after a non-literal first operand, a `buildString`, and
// anything outside the sources a ratchet names. Glyph-only literals (the ↗ and ↺ marks, hidden from
// assistive tech) carry no letter and pass. For a source that should hold no wording at all,
// `wordingIn` is the strict scan: every literal with a letter, wherever it sits.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal object CopyRatchet {
    /** Gradle runs unit tests from the module directory. */
    val uiSources = File("src/main/kotlin/crossy/ui")

    /** :app's composition root, read as text only (the scan never links against :app). */
    val appSources = File("../app/src/main/kotlin/crossy/app")

    private val sink = Regex(
        """(?:\b(?:Text|SettingsLabel|SettingsFooter|SettingsErrorLine|LegalRow)\(\s*|""" +
            """\bShellTabItem\([^"()\n]*|""" +
            """\b(?:text|contentDescription|stateDescription|label|title|header|placeholder|error|message)\s*=\s*|""" +
            """\bif\s*\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)\s*|\belse\s+|\?:\s*)""" +
            """"((?:[^"\\]|\\.)*)"""",
    )

    /** The user-facing literals in [source]. [ignored] names literals nobody reads or hears, such as
     *  a Compose animation's debug label. */
    fun literalsIn(source: String, ignored: Set<String> = emptySet()): List<String> =
        sink.findAll(source)
            .map { it.groupValues[1] }
            .filter { literal ->
                // Templates are data, not wording: strip them before looking for a letter.
                val words = literal.replace(Regex("""\$\{[^}]*\}|\$\w+"""), "")
                words.any { it in 'A'..'Z' || it in 'a'..'z' } && literal !in ignored
            }
            .toList()

    /** The text of the top-level function [name] in [source], from its `fun` to the closing brace
     *  at column 0, so a ratchet can hold part of a file that also carries copy left for later. */
    fun functionIn(source: String, name: String): String {
        val start = Regex("""(?m)^(?:private |internal )?fun (?:[\w.]+\.)?$name\(""").find(source)
            ?: error("no top-level fun $name")
        val end = source.indexOf("\n}\n", start.range.first)
        check(end > 0) { "fun $name has no closing brace at column 0" }
        return source.substring(start.range.first, end + 2)
    }

    /** [source] with the top-level function [name] cut out, so a ratchet can hold a whole file but
     *  the one function that carries copy left for later. */
    fun withoutFunction(source: String, name: String): String = source.replace(functionIn(source, name), "")

    /** Every string literal with a letter in [source] outside comments, wherever it sits: the strict
     *  scan for sources that should hold no wording at all, which catches what [literalsIn] misses (a
     *  `const val` table, a `when` branch, a positional argument such as `Chevron("‹", "Next clue")`
     *  or `ClipData.newPlainText("Crossy invite", link)`). A wire or enum code in capitals
     *  (`GRID_BROKEN`) is data and passes; anything else a source may keep (a select code, an
     *  animation's debug label, copy left for later) its ratchet names. */
    fun wordingIn(source: String): List<String> =
        source.lines()
            .filterNot { line -> line.trimStart().let { it.startsWith("//") || it.startsWith("*") || it.startsWith("/*") } }
            .flatMap { line -> literal.findAll(line.substringBefore(" // ")).map { it.groupValues[1] } }
            .filter { literal ->
                val words = literal.replace(Regex("""\$\{[^}]*\}|\$\w+"""), "")
                words.any { it in 'A'..'Z' || it in 'a'..'z' } && !literal.matches(Regex("[A-Z][A-Z0-9_]*"))
            }

    private val literal = Regex(""""((?:[^"\\]|\\.)*)"""")

    /** The ArrivalCopy members [source] reads. */
    fun arrivalCopyMembersIn(source: String): Set<String> =
        Regex("""\bArrivalCopy\.(\w+)""").findAll(source).map { it.groupValues[1] }.toSet()
}

class CopyRatchetTests {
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
            ShellTabItem(tab, ShellTab.ROOMS, "Rooms", onTabChange) {
            error = "Couldn't open a browser."
            Text("↗", modifier = Modifier.clearAndSetSemantics {})
            Text(Copy.settings.title)
            ShellTabItem(tab, ShellTab.PUZZLES, Copy.shell.nav.puzzles, onTabChange) {
            Text("Resend code in ${'$'}seconds")
            val tween = animateDpAsState(target, label = "lift")
            Text(if (isBusy) "Joining..." else "Join")
            Text(if (count(members) > 1) Copy.puzzles.starting else "Start")
            Text(if (starting) Copy.puzzles.starting else Copy.puzzles.start)
            val prefix = if (empty) "" else "+"
            get() = title ?: "${'$'}{rows}×${'$'}{cols} crossword"
            get() = title ?: Copy.puzzles.untitled(cols = cols, rows = rows)
        """.trimIndent()
        assertEquals(
            listOf(
                "Settings", "Two lines", "Sign out", "Back", "Counts", "Next clue", "Board", "Rooms",
                "Couldn't open a browser.", "Resend code in ${'$'}seconds", "Joining...", "Join", "Start",
                "${'$'}{rows}×${'$'}{cols} crossword",
            ),
            CopyRatchet.literalsIn(source, ignored = setOf("lift")),
        )
    }

    @Test
    fun theStrictScanFindsWordingWhereverItSits_copyCatalog() {
        val source = """
            // A comment says "Not wording" and passes.
            const val title = "In this room"
            COPY_LINK -> "Copy link"
            Chevron("‹", "Next clue", tint, onNext)
            clipboard.setPrimaryClip(ClipData.newPlainText("Crossy invite", link))
            "GRID_BROKEN" -> "gridBroken"
            Chevron("‹", Copy.solve.nextClue, tint, onNext)
            val key = "${'$'}{n}${'$'}{'A'}"
            Text(Copy.room.overflow(count = n)) // "a trailing comment" passes
        """.trimIndent()
        assertEquals(listOf("In this room", "Copy link", "Next clue", "Crossy invite", "gridBroken"), CopyRatchet.wordingIn(source))
    }

    @Test
    fun theScanHoldsOneFunctionOfAMixedFile_copyCatalog() {
        val source = """
            private fun Kept() {
                Text("In scope")
            }

            @Composable
            private fun RowScope.Other(label: String) {
                Text("Left for later")
            }
        """.trimIndent() + "\n"
        assertEquals(listOf("In scope"), CopyRatchet.literalsIn(CopyRatchet.functionIn(source, "Kept")))
        assertEquals(listOf("Left for later"), CopyRatchet.literalsIn(CopyRatchet.functionIn(source, "Other")))
        assertEquals(listOf("In scope"), CopyRatchet.literalsIn(CopyRatchet.withoutFunction(source, "Other")))
    }
}
