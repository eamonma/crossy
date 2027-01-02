// The lobby ratchet (docs/design/copy-catalog.md §9): the rooms list, the library, joining and
// creating read copy/rooms.yaml, copy/puzzles.yaml, copy/join.yaml, copy/create.yaml (and
// shell.nav, common), so a user-facing literal in their sources is a regression. The scan and what
// it misses are CopyRatchet's. The screens and cards are held whole, except RoomsListScreen's
// DemoRoomButton: the demo room is left for later (an owner call whether it stays), so that one
// function is cut out by name and the rest of the file is held. CrossyApp.kt carries the room and
// the demo room's title, so only its lobby hosts are held, by name.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class LobbyCopyRatchetTests {
    private val wholeFiles = listOf(
        "PuzzlesScreen.kt", "PuzzleCard.kt", "JoinCodeScreen.kt", "CreateGameScreen.kt", "Skeleton.kt", "LoadingPlan.kt",
        "RoomsHome.kt", "CodeSheet.kt", "CodeSheetModel.kt", "CodeZoom.kt",
        "files/FileRefusal.kt", "files/FileNews.kt", "files/OpenFile.kt",
    )

    /** RoomsListScreen.kt's left-for-later function. */
    private val roomsLeftForLater = "DemoRoomButton"

    /** CrossyApp.kt's lobby hosts: the rooms list, the library and its start, joining, creating. */
    private val appFunctions = listOf("RoomsHost", "PuzzlesHost", "JoinHost", "CreateHost")

    private fun scanned(): List<Pair<String, String>> {
        val rooms = File(CopyRatchet.uiSources, "RoomsListScreen.kt").readText()
        val app = File(CopyRatchet.appSources, "CrossyApp.kt").readText()
        return wholeFiles.map { it to File(CopyRatchet.uiSources, it).readText() } +
            ("RoomsListScreen.kt without $roomsLeftForLater" to CopyRatchet.withoutFunction(rooms, roomsLeftForLater)) +
            appFunctions.map { "CrossyApp.kt $it" to CopyRatchet.functionIn(app, it) }
    }

    @Test
    fun noLobbySourceRendersAStringLiteral_copyCatalog() {
        val found = scanned().flatMap { (where, source) ->
            CopyRatchet.literalsIn(source).map { "$where: \"$it\"" }
        }
        assertEquals(
            emptyList<String>(),
            found,
            "user-facing literals belong in copy/rooms.yaml, copy/puzzles.yaml, copy/join.yaml or copy/create.yaml",
        )
    }

    /** The ArrivalCopy members the lobby may still call: each maps a §12 code onto catalog keys. A
     *  wording constant read from there would dodge the literal scan, so nothing else is allowed. */
    private val arrivalMappings = setOf("sentence", "puzzleStartFailure")

    @Test
    fun theLobbyReadsArrivalCopyOnlyThroughItsMaps_copyCatalog() {
        val used = scanned().flatMap { (_, source) -> CopyRatchet.arrivalCopyMembersIn(source) }.toSet()
        assertEquals(emptySet<String>(), used - arrivalMappings, "lobby wording reads Copy.rooms, Copy.join, Copy.create, Copy.puzzles")
    }

    /** ArrivalCopy keeps the OTP length and the code-keyed maps; with the lobby moved, none of it is
     *  wording. A §12 code (`"DENIED"`) is data, not wording. */
    @Test
    fun arrivalCopyHoldsNoWording_copyCatalog() {
        val source = File(CopyRatchet.uiSources, "ArrivalCopy.kt").readText()
            .lines().filterNot { it.trimStart().startsWith("//") || it.trimStart().startsWith("*") || it.trimStart().startsWith("/**") }
            .joinToString("\n")
        val wording = Regex(""""((?:[^"\\]|\\.)*)"""").findAll(source)
            .map { it.groupValues[1] }
            .filterNot { it.matches(Regex("[A-Z][A-Z0-9_]*")) }
            .filter { lit -> lit.any { it in 'A'..'Z' || it in 'a'..'z' } }
            .toList()
        assertEquals(emptyList<String>(), wording, "ArrivalCopy reads the catalog")
    }

    @Test
    fun theDemoRoomIsCutOutByNameAndNothingElse_copyCatalog() {
        val rooms = File(CopyRatchet.uiSources, "RoomsListScreen.kt").readText()
        val cut = CopyRatchet.functionIn(rooms, roomsLeftForLater)
        assertEquals(1, CopyRatchet.literalsIn(cut).size, "the demo room button holds its one left-for-later label")
        assertEquals(rooms.length - cut.length, CopyRatchet.withoutFunction(rooms, roomsLeftForLater).length)
    }
}
