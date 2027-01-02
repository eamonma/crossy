// The facts sheet's pure derivations pinned against apps/ios RoomFactsSheet.swift (owner ruling
// 2026-07-10: the time pill is the room's facts): the headline clock rule (the ambient clock's freeze
// arithmetic; the sheet stands only while the game is on, so no completion stat reaches it), the
// words (room name, puzzle facts joined by the middot, dropped when absent), and the operations (End
// game for the host alone, PROTOCOL.md §12).
package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class RoomFactsTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun `ID2 the headline is the ambient clock, ticking then frozen`() {
        assertEquals(
            "0:05",
            RoomFactsClock.headline(firstFillAt = "1970-01-01T00:00:00Z", freezeAt = null, nowMillis = 5_000),
        )
        assertEquals(
            "0:03",
            RoomFactsClock.headline(
                firstFillAt = "1970-01-01T00:00:00Z",
                freezeAt = "1970-01-01T00:00:03Z",
                nowMillis = 999_000,
            ),
        )
    }

    @Test
    fun `ID5 the words are the room name and the puzzle facts joined plainly, absent facts dropped`() {
        val bare = RoomFactsContent.make("Sunday crew")
        assertEquals("Sunday crew", bare.label)
        assertNull(bare.detail)

        val full = RoomFactsContent.make("Sunday crew", RoomPuzzleFacts("Themeless 12", "A. Setter"))
        assertEquals("Themeless 12 · A. Setter", full.detail)

        val partial = RoomFactsContent.make("Sunday crew", RoomPuzzleFacts("", "A. Setter"))
        assertEquals("A. Setter", partial.detail)

        val called = RoomFactsContent.make("Themeless 12", RoomPuzzleFacts("Themeless 12", "A. Setter"))
        assertEquals("A. Setter", called.detail, "a room called by its puzzle's title does not say it twice")
    }

    @Test
    fun `PROTOCOL12 end game is the host's operation alone`() {
        val host = FactsOperations.make(isHost = true, isSpectator = false, supportsCheck = false, emptyCells = 0)
        val nonHost = FactsOperations.make(isHost = false, isSpectator = false, supportsCheck = false, emptyCells = 0)
        assertTrue(host.canEndGame)
        assertFalse(nonHost.canEndGame)
        assertFalse(FactsOperations.none.hasAny)
        assertTrue(host.hasAny)
    }

    // --- The room check (PROTOCOL.md §5, §10; D27), mirrored from iOS FactsOperations/RoomFactsContent ---

    @Test
    fun `D27 host sees the check above end game`() {
        val ops = FactsOperations.make(isHost = true, isSpectator = false, supportsCheck = true, emptyCells = 0)
        assertTrue(ops.canEndGame)
        assertTrue(ops.check != null)
        assertTrue(ops.hasAny)
        assertEquals(2, ops.rowCount)
    }

    // A non-host solver checks but never ends: end-game stays host-only (§12), the check is any
    // host or solver (§5).
    @Test
    fun `PROTOCOL5 a solver sees the check row only`() {
        val ops = FactsOperations.make(isHost = false, isSpectator = false, supportsCheck = true, emptyCells = 3)
        assertFalse(ops.canEndGame)
        assertTrue(ops.check != null)
        assertEquals(1, ops.rowCount)
    }

    // Spectators never see the check row (§5: checkPuzzle is host|solver; the server enforces it).
    @Test
    fun `PROTOCOL5 a spectator never sees the check`() {
        val ops = FactsOperations.make(isHost = false, isSpectator = true, supportsCheck = true, emptyCells = 0)
        assertNull(ops.check)
        assertFalse(ops.hasAny)
    }

    // Without a check-capable transport the row does not exist at all (design R8): the demo's
    // loopback drops checkPuzzle, so the demo sheet must not grow a row that confirms into a void.
    @Test
    fun `R8 no live transport excludes the check row entirely`() {
        val ops = FactsOperations.make(isHost = true, isSpectator = false, supportsCheck = false, emptyCells = 0)
        assertNull(ops.check)
        assertEquals(1, ops.rowCount)
    }

    // The grid-full gate (§5, §10): enabled at zero empty, disabled below full with the quiet
    // remaining-cells hint (check.emptySquares); a negative input clamps to zero (R9).
    @Test
    fun `PROTOCOL10 the check enables only on a full grid and hints below it`() {
        val full = FactsOperations.Check(emptyCells = 0)
        assertTrue(full.isEnabled)
        assertNull(full.hint)
        val three = FactsOperations.Check(emptyCells = 3)
        assertFalse(three.isEnabled)
        assertEquals(Copy.check.emptySquares(count = 3), three.hint)
        val one = FactsOperations.Check(emptyCells = 1)
        assertFalse(one.isEnabled)
        assertEquals(Copy.check.emptySquares(count = 1), one.hint)
        val negative = FactsOperations.Check(emptyCells = -2)
        assertTrue(negative.isEnabled)
        assertNull(negative.hint)
    }

    // The check record among the facts (§10, D27; R10): quiet and neutral (check.count), absent
    // before the first accepted check (no zeros).
    @Test
    fun `D27 the checked line counts checks and is absent before the first`() {
        assertNull(RoomFactsContent.checkedLine(0))
        assertEquals(Copy.check.count(count = 1), RoomFactsContent.checkedLine(1))
        assertEquals(Copy.check.count(count = 2), RoomFactsContent.checkedLine(2))
        assertEquals(Copy.check.count(count = 7), RoomFactsContent.checkedLine(7))
    }

    @Test
    fun `R10 make carries the checked line from the count`() {
        assertEquals(Copy.check.count(count = 3), RoomFactsContent.make("Tuesday", checkCount = 3).checkedLine)
        assertNull(RoomFactsContent.make("Tuesday").checkedLine)
    }
}
