package crossy.studio.ui

import androidx.compose.ui.geometry.Rect
import crossy.ui.GridCamera
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class StudioLayoutTests {
    private val screens = listOf(320f to 640f, 360f to 640f, 360f to 780f, 393f to 852f, 411f to 891f, 448f to 998f)
    private val scales = listOf(0.85f, 1f, 1.3f, 2f)
    private fun every(check: (StudioLayout, Float, Float) -> Unit) {
        for ((width, height) in screens) for (scale in scales) check(StudioLayout.of(width, height, 24f, 24f, scale), width, height)
    }

    @Test
    fun theLettersAreWhereTheRoomHasThem() = every { layout, width, height ->
        val room = SolveLayout.make(width, height, SolveSafeArea(24f + 56f, 24f))
        assertEquals(room.letterRows, layout.room.letterRows)
        assertEquals(room.verbRow.top, layout.black.top)
        assertEquals(room.clueSlot.bottom, layout.card.bottom)
    }

    @Test
    fun nothingStandsOnAnythingElse() = every { layout, width, _ ->
        val down = listOf(layout.bar, layout.grid, layout.card) + layout.room.letterRows + layout.black
        down.zipWithNext { above, below -> assertTrue(above.bottom <= below.top, "$above is over $below") }
        val across = listOf(layout.black, layout.previous, layout.direction, layout.next, layout.autofill)
        across.zipWithNext { left, right -> assertEquals(6f, right.left - left.right, 0.01f) }
        assertEquals(layout.room.verbRow.right, across.last().right, 0.01f)
        assertTrue(layout.direction.width >= 84f, "${layout.direction.width} for a word and an arrow, on $width")
    }

    /** A 15 is whole on a phone of today, and its squares can be read. */
    @Test
    fun aFifteenIsWholeOnAPhoneOfToday() {
        for ((width, height) in screens.filter { it.second >= 780f }) {
            val grid: Rect = StudioLayout.of(width, height, 24f, 24f, 1f).grid
            assertTrue(GridCamera.fitScale(grid.width, grid.height, 15, 15) >= GridCamera.legibilityFloorScale, "$width by $height: $grid")
        }
    }
}
