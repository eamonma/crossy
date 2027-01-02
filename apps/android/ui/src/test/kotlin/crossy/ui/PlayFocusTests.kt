// A crossy://play link or an opened file lands the library on its puzzle (iOS PuzzlesScreen.show): the
// list scrolls to that card and rings it briefly. The start stays a manual tap; a play link never
// creates a game (D22). An id the library does not hold (foreign, deleted, stale) focuses nothing.

package crossy.ui

import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class PlayFocusTests {
    private fun puzzle(id: String) = PuzzleSummary(
        puzzleId = id,
        createdAt = "2026-07-01T00:00:00.000Z",
        rows = 15,
        cols = 15,
        features = PuzzleFeatures(rebus = false, circles = false, shadedCircles = false),
        title = null,
        author = null,
    )

    private val library = listOf(puzzle("p-1"), puzzle("p-2"), puzzle("p-3"))

    @Test
    fun `the named upload's card is the list item after the header`() {
        assertEquals(1, playFocusItem(library, "p-1", above = 1))
        assertEquals(3, playFocusItem(library, "p-3", above = 1))
        assertEquals(5, playFocusItem(library, "p-3", above = 3), "Open a file and Slop's row stand before the cards")
    }

    @Test
    fun `an upload the library does not hold focuses nothing`() {
        assertNull(playFocusItem(library, "p-9", above = 1))
        assertNull(playFocusItem(emptyList(), "p-1", above = 1))
    }
}
