package crossy.studio.ui

import androidx.compose.ui.geometry.Rect
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class StudioLayoutTests {
    private class Screen(val name: String, val width: Float, val height: Float, val insets: ScreenInsets)

    private val standing = ScreenInsets(top = 24f, bottom = 24f)
    private val phones = listOf(
        320f to 640f, 360f to 640f, 360f to 780f, 393f to 852f, 411f to 891f, 448f to 998f,
    ).map { (width, height) -> Screen("phone", width, height, standing) }
    private val wide = listOf(
        Screen("phone on its side", 914f, 411f, ScreenInsets(left = 48f, top = 24f, bottom = 24f)),
        Screen("small phone on its side", 780f, 360f, ScreenInsets(top = 24f, right = 48f)),
        Screen("unfolded", 673f, 841f, standing),
        Screen("unfolded on its side", 841f, 673f, standing),
        Screen("tablet", 1280f, 800f, standing),
        Screen("tablet standing", 800f, 1280f, standing),
    )
    private val split = listOf(
        Screen("the upper half", 411f, 440f, ScreenInsets(top = 24f)),
        Screen("the lower half", 411f, 440f, ScreenInsets(bottom = 24f)),
        Screen("half of a phone on its side", 430f, 411f, ScreenInsets(top = 24f, bottom = 24f)),
        Screen("a third of a tablet", 400f, 800f, standing),
    )
    private val scales = listOf(0.85f, 1f, 1.3f, 2f)
    private fun every(screens: List<Screen> = phones + wide + split, check: (StudioLayout, Screen, String) -> Unit) {
        for (screen in screens) for (scale in scales) {
            val layout = StudioLayout.of(screen.width, screen.height, screen.insets, scale)
            check(layout, screen, "${screen.name}, ${screen.width} by ${screen.height}, text at $scale")
        }
    }
    private fun rows(grid: Rect) = grid.height / (GridCamera.legibilityFloorScale * GridModule.UNIT)

    @Test
    fun theGridIsAlwaysThere() = every { layout, screen, name ->
        val least = if (screen in split || screen.height <= 640f) 3.5f else if (layout.isBeside) 12f else 15f
        assertTrue(rows(layout.grid) >= least, "$name: ${rows(layout.grid)} rows of it")
        assertTrue(layout.grid.width >= 280f, "$name: ${layout.grid}")
    }

    /** One line under the bar, and nothing but the grid gives way. */
    @Test
    fun theSignHasALineOfItsOwn() = every { layout, screen, name ->
        for (scale in scales) {
            val signed = layout.withSign(scale)
            assertEquals(layout.bar.bottom, signed.sign.top, name)
            assertEquals(signed.sign.bottom, signed.grid.top, name)
            assertTrue(signed.sign.height in 24f..32f, "$name: ${signed.sign}")
            assertEquals(layout, signed.copy(sign = layout.sign, grid = layout.grid), name)
            assertTrue(rows(signed.grid) >= if (screen in split || screen.height <= 640f) 2.5f else 11f, "$name: ${rows(signed.grid)} rows of the grid")
        }
    }

    /** Where a hand that solves here has learned them, on a phone that stands. */
    @Test
    fun theLettersAreWhereTheRoomHasThem() = every(phones) { layout, screen, name ->
        val room = SolveLayout.make(screen.width, screen.height, SolveSafeArea(24f + layout.bar.height, 24f))
        assertEquals(room.letterDeck, layout.letters, name)
        assertEquals(room.verbRow.top, layout.black.top, name)
        assertEquals(room.clueSlot.bottom, layout.card.bottom, name)
    }

    @Test
    fun nothingStandsOnAnythingElse_andAllOfItIsOnTheScreen() = every { layout, screen, name ->
        val keys = listOf(layout.card, layout.letters, layout.black)
        val down = if (layout.isBeside) listOf(layout.bar) + keys else listOf(layout.bar, layout.grid) + keys
        down.zipWithNext { above, below -> assertTrue(above.bottom <= below.top + 0.01f, "$name: $above is over $below") }
        if (layout.isBeside) {
            assertTrue(layout.grid.right <= layout.panel.left && layout.grid.top >= layout.bar.bottom, "$name: $layout")
            assertTrue(layout.letters.left >= layout.panel.left && layout.letters.right <= layout.panel.right, name)
        } else {
            assertTrue(layout.panel.top >= layout.grid.bottom, name)
        }
        val (insets, all) = screen.insets to down + layout.grid + layout.panel + layout.autofill
        for (one in all) {
            assertTrue(one.left >= insets.left && one.right <= screen.width - insets.right + 0.01f, "$name: $one goes off a side")
            assertTrue(one.top >= insets.top && one.bottom <= screen.height - insets.bottom + 0.01f, "$name: $one goes off an end")
        }
        val across = listOf(layout.black, layout.previous, layout.direction, layout.next, layout.autofill)
        across.zipWithNext { left, right -> assertEquals(6f, right.left - left.right, 0.01f, name) }
        assertEquals(layout.letters.right, across.last().right, 0.01f, name)
        assertTrue(layout.direction.width >= 78f, "$name: ${layout.direction.width} for a word and an arrow")
    }

    @Test
    fun theWordsHaveAPlaceOfTheirOwn() = every { layout, screen, name ->
        val words = layout.words
        assertTrue(words.height >= 150f, "$name: $words")
        if (layout.wordsAreBeside) assertTrue(words.bottom <= layout.card.top && words.left >= layout.grid.right, name)
        else assertTrue(words.top >= layout.card.bottom && words.bottom <= screen.height - screen.insets.bottom, name)
    }

    /** A sentence of two lines fits over the keys at any text size, and so do two lines over that. */
    @Test
    fun theCardGrowsWithTheText() {
        every(phones.filter { it.height >= 780f }) { layout, _, name ->
            // Lines of 16 in the type's own measure, which grows with the text.
            val lines = 2 * 16f * name.substringAfterLast(' ').toFloat()
            assertTrue(layout.cardRow >= maxOf(42f, lines), "$name: ${layout.cardRow}")
            assertTrue(layout.card.height - layout.cardRow >= lines, "$name: ${layout.card}")
        }
    }

    @Test
    fun aKeyCanBePressed() = every { layout, _, name ->
        assertTrue(layout.keyHeight >= 34f && layout.rowPitch - layout.keyHeight >= 4f, "$name: ${layout.keyHeight} in ${layout.rowPitch}")
    }

    /** What is written needs its head and its field, and the grid still has a strip. */
    @Test
    fun overAKeyboardALowScreenGivesUpItsBar() {
        every(wide + split) { layout, screen, name ->
            val low = layout.overKeyboard(StudioLayout.isLow(screen.height))
            if (screen.height >= 480f) return@every assertEquals(layout, low, name)
            assertEquals(screen.insets.top, low.grid.top, name)
            assertEquals(0f, low.bar.height, name)
            assertTrue(low.grid.bottom == layout.grid.bottom && low.card == layout.card, name)
        }
    }

    @Test
    fun besideItsPanelAGridStartsAtTheTop() {
        every(wide) { layout, _, name ->
            val grid = layout.gridAtTheTop(rows = 15, cols = 15).grid
            assertTrue(grid.top == layout.grid.top && grid.height <= grid.width + 0.01f, "$name: $grid")
        }
    }

    /** Two panes where there is the width for them, and never on a phone that stands. */
    @Test
    fun theGridIsBesideThePanelWhereThereIsRoom() {
        every(wide) { layout, _, name -> assertTrue(layout.isBeside, name) }
        every(phones + split) { layout, _, name -> assertTrue(!layout.isBeside, name) }
    }
}
