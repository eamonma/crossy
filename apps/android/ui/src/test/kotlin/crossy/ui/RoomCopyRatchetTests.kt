// The room ratchet (docs/design/copy-catalog.md §9): the room's chrome, the clues and keys, the check
// control and the vote, the roster, sharing, the facts sheet and reactions read copy/room.yaml,
// copy/solve.yaml, copy/check.yaml and common, so a user-facing literal in their sources is a
// regression. Two scans. CopyRatchet's sink scan holds the sources whole, ClueBar.kt with its analysis
// door included, and CrossyApp.kt's RoomHost by name. The strict scan (every literal with a letter,
// wherever it sits) holds the :ui sources too, since the sink scan misses `const val` tables, `when`
// branches and positional labels: the wording tables these files kept (RoomFactsCopy, RosterCopy,
// VoteCopy, RoomTerminal's sentences, ShareRow's titles) are gone, and the only literals left are the
// select codes and debug labels named below. Nothing is left for later: the sealed pill, the solved
// line and the analysis door read copy/room.yaml, copy/completion.yaml and copy/analysis.yaml, and
// PostGameCopyRatchetTests holds the post-game sources.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class RoomCopyRatchetTests {
    private val wholeFiles = listOf(
        "RoomScreen.kt", "RoomBar.kt", "RoomWeather.kt", "TerminalChrome.kt", "ShareSheet.kt",
        "RosterMenu.kt", "RosterPuck.kt", "RoomFactsSheet.kt", "CrossyGrid.kt", "ClueBrowser.kt",
        "KeyDeck.kt", "RebusField.kt", "WordLoupe.kt", "CheckVoteBenchModel.kt", "CheckVoteCard.kt",
        "ReactionFan.kt", "ReactionStickerLayer.kt", "AmbientClock.kt", "CopyLists.kt", "ClueBar.kt",
        "RoomNotice.kt", "HomeRow.kt",
    )

    /** CrossyApp.kt's room host: the room, its share sheet and the clipboard label. */
    private val appFunctions = listOf("RoomHost")

    /** Compose debug labels name an animation for tooling; nobody reads or hears them. */
    private val animationLabels = setOf("weather-breath", "weather-breath-alpha", "key-press", "puckScale", "puckAlpha", "loupeLens", "loupeFocus", "verbRowWalk", "verbRowFaces", "verbRowHighlight")

    /** Select codes the code passes to the catalog, and a wire outcome it compares. Data, not wording. */
    private val codes = setOf(
        "live", "resyncing", "reconnecting", "connecting", "rejected", "expired", "gridBroken", "across", "down", "passed",
        "solo", "together",
    )

    private fun uiSources(): List<Pair<String, String>> =
        wholeFiles.map { it to File(CopyRatchet.uiSources, it).readText() }

    private fun scanned(): List<Pair<String, String>> {
        val app = File(CopyRatchet.appSources, "CrossyApp.kt").readText()
        return uiSources() + appFunctions.map { "CrossyApp.kt $it" to CopyRatchet.functionIn(app, it) }
    }

    @Test
    fun noRoomSourceRendersAStringLiteral_copyCatalog() {
        val found = scanned().flatMap { (where, source) ->
            CopyRatchet.literalsIn(source, animationLabels + codes).map { "$where: \"$it\"" }
        }
        assertEquals(
            emptyList<String>(),
            found,
            "user-facing literals belong in copy/room.yaml, copy/solve.yaml or copy/check.yaml",
        )
    }

    @Test
    fun theRoomsUiSourcesHoldNoWordingAnywhere_copyCatalog() {
        val found = uiSources().flatMap { (where, source) ->
            CopyRatchet.wordingIn(source).filterNot { it in animationLabels + codes }.map { "$where: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "room wording reads Copy; a select code or a debug label is named in this test")
    }

    @Test
    fun theWordingTablesAreGone_copyCatalog() {
        val sources = CopyRatchet.uiSources.listFiles().orEmpty().filter { it.name.endsWith(".kt") }.joinToString("\n") { it.readText() }
        for (table in listOf("RoomFactsCopy", "RosterCopy", "VoteCopy", "RoomTerminal")) {
            assertFalse(Regex("""\bobject $table\b""").containsMatchIn(sources), "$table holds wording; read Copy")
        }
    }

    @Test
    fun theClipboardLabelReadsTheCatalog_copyCatalog() {
        val host = CopyRatchet.functionIn(File(CopyRatchet.appSources, "CrossyApp.kt").readText(), "RoomHost")
        assertFalse(Regex("""ClipData\.newPlainText\(\s*"""").containsMatchIn(host), "the clip's label is room.share.clipboardLabel")
    }
}
