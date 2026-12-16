// The lobby copy logic: which catalog key each code, each in-flight state and each untitled grid
// reads (copy/rooms.yaml, copy/join.yaml, copy/create.yaml, copy/puzzles.yaml,
// docs/design/copy-catalog.md). The wording is the catalog's, held to it by `pnpm copy:check`;
// these tests pin the mapping, never the English, so they compare against the accessors.

package crossy.ui

import crossy.protocol.GameSummary
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.protocol.Role
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class LobbyCopyLogicTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun game(name: String? = null, title: String? = null, cols: Int = 15, rows: Int = 15) = GameSummary(
        gameId = "g1",
        name = name,
        role = Role.SOLVER,
        createdAt = "2026-07-01T00:00:00.000Z",
        createdBy = "u1",
        memberCount = 1,
        puzzle = GameSummary.PuzzleRef(puzzleId = "p1", rows = rows, cols = cols, title = title),
    )

    private fun puzzle(title: String? = null, cols: Int = 15, rows: Int = 15) = PuzzleSummary(
        puzzleId = "p1",
        createdAt = "2026-07-01T00:00:00.000Z",
        rows = rows,
        cols = cols,
        features = PuzzleFeatures(rebus = false, circles = false, shadedCircles = false),
        title = title,
        author = null,
    )

    @Test
    fun theCodeKeyedSentenceReadsOneKeyPerCode_PROTOCOL12() {
        assertEquals(Copy.common.errors.network, ArrivalCopy.sentence(null))
        assertEquals(Copy.join.error.notFound, ArrivalCopy.sentence("GAME_NOT_FOUND"))
        assertEquals(Copy.common.removedByHost, ArrivalCopy.sentence("DENIED"))
        assertEquals(Copy.common.errors.unauthorized, ArrivalCopy.sentence("UNAUTHORIZED"))
        assertEquals(Copy.common.errors.fullAccountRequired, ArrivalCopy.sentence("FULL_ACCOUNT_REQUIRED"))
        assertEquals(Copy.join.error.invalidCode, ArrivalCopy.sentence("VALIDATION"))
        for (other in listOf("PUZZLE_NOT_FOUND", "RATE_LIMITED", "SOME_FUTURE_CODE", "")) {
            assertEquals(Copy.common.errors.unknown, ArrivalCopy.sentence(other), other)
        }
    }

    @Test
    fun startingAGameHasOneFailureMap_PROTOCOL12() {
        assertEquals(Copy.common.errors.network, ArrivalCopy.puzzleStartFailure(null))
        assertEquals(Copy.create.error.fullAccountRequired, ArrivalCopy.puzzleStartFailure("FULL_ACCOUNT_REQUIRED"))
        assertEquals(Copy.create.error.unauthorized, ArrivalCopy.puzzleStartFailure("UNAUTHORIZED"))
        assertEquals(Copy.create.error.puzzleNotFound, ArrivalCopy.puzzleStartFailure("PUZZLE_NOT_FOUND"))
        for (other in listOf("GAME_NOT_FOUND", "DENIED", "VALIDATION", "RATE_LIMITED", "SOME_FUTURE_CODE")) {
            assertEquals(Copy.create.error.unknown, ArrivalCopy.puzzleStartFailure(other), other)
        }
    }

    @Test
    fun theInFlightLabelsSwapThroughTheirProgressKeys_copyCatalog() {
        assertEquals(Copy.puzzles.start, puzzleStartButtonLabel(starting = false))
        assertEquals(Copy.puzzles.starting, puzzleStartButtonLabel(starting = true))
        assertEquals(Copy.create.submit, createButtonLabel(isBusy = false))
        assertEquals(Copy.create.creating, createButtonLabel(isBusy = true))
    }

    @Test
    fun theSheetsOneLineSaysWhatIsHappeningOrWhyNot_copyCatalog() {
        val words = CodeSheetWords.join
        // At rest it points at the other way in: typing under a live camera, the camera being off.
        assertEquals(LineSaid(Copy.join.typeInstead, loud = false), codeSheetLine(CodePhase.Entering, CodeCameraStanding.LIVE, typing = false, words))
        assertEquals(LineSaid(null, loud = false), codeSheetLine(CodePhase.Entering, CodeCameraStanding.LIVE, typing = true, words))
        assertEquals(LineSaid(Copy.join.scanDenied, loud = false), codeSheetLine(CodePhase.Entering, CodeCameraStanding.DENIED, typing = true, words))
        assertEquals(LineSaid(null, loud = false), codeSheetLine(CodePhase.Entering, CodeCameraStanding.NONE, typing = false, words))
        assertEquals(LineSaid(Copy.join.joining, loud = false), codeSheetLine(CodePhase.Sending, CodeCameraStanding.LIVE, typing = false, words))
        assertEquals(LineSaid("No.", loud = true), codeSheetLine(CodePhase.Refused("No."), CodeCameraStanding.LIVE, typing = false, words))
        // A join's confirmation is the room itself; a TV's says what happens next.
        assertEquals(LineSaid(null, loud = true), codeSheetLine(CodePhase.Done, CodeCameraStanding.LIVE, typing = false, words))
        assertEquals(LineSaid(Copy.remote.tv.connected, loud = true), codeSheetLine(CodePhase.Done, CodeCameraStanding.LIVE, typing = false, CodeSheetWords.screen))
        assertEquals(Copy.remote.tv.show, CodeSheetWords.screen.title)
        assertEquals(Copy.join.title, CodeSheetWords.join.title)
    }

    @Test
    fun anUntitledRoomReadsItsGridWidthFirst_copyCatalog() {
        assertEquals(Copy.common.untitledRoom(cols = 21, rows = 15), game(cols = 21, rows = 15).headline)
        assertNotEquals(Copy.common.untitledRoom(cols = 15, rows = 21), game(cols = 21, rows = 15).headline)
        // The room's own name leads, then the puzzle's title; the grid is the last resort.
        assertEquals("Ada's room", game(name = "Ada's room", title = "Monday Mini").headline)
        assertEquals("Monday Mini", game(name = " ", title = "Monday Mini").headline)
    }

    @Test
    fun anUntitledPuzzleReadsItsGridWidthFirst_copyCatalog() {
        assertEquals(Copy.puzzles.untitled(cols = 21, rows = 15), puzzle(cols = 21, rows = 15).headline)
        assertNotEquals(Copy.puzzles.untitled(cols = 15, rows = 21), puzzle(cols = 21, rows = 15).headline)
        assertEquals("Monday Mini", puzzle(title = "Monday Mini").headline)
    }

    @Test
    fun theStartButtonNamesThePuzzleItStarts_copyCatalog() {
        assertEquals(Copy.puzzles.startLabel(title = "Monday Mini"), puzzleStartSpokenLabel(puzzle(title = "Monday Mini")))
        val untitled = puzzle(cols = 21, rows = 15)
        assertEquals(Copy.puzzles.startLabel(title = untitled.headline), puzzleStartSpokenLabel(untitled))
    }

    @Test
    fun theCreateScreensPuzzleRowReadsItsGridWidthFirst_copyCatalog() {
        assertEquals(Copy.common.geometry(cols = 21, rows = 15), puzzle(cols = 21, rows = 15).geometryLine)
        assertNotEquals(Copy.common.geometry(cols = 15, rows = 21), puzzle(cols = 21, rows = 15).geometryLine)
    }
}
