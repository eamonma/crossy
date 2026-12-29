package crossy.ui.asks

import crossy.ui.GridCamera
import crossy.ui.GridModule
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Where the menu of a held square comes from (design/solve/ASKING.md A1): the word it is about stays in sight.

class AskMenuAnchorTests {
    private val side = GridModule.UNIT
    private val camera = GridCamera(scale = 1f, offsetX = 0f, offsetY = 0f)
    private fun at(cell: Int, isAcross: Boolean, camera: GridCamera = this.camera) =
        askMenuAnchor(cell, isAcross, camera, cols = 9, width = side * 9, height = side * 9)

    @Test
    fun `under an across word's row, at the square`() {
        // Three squares along, or as far along as leaves room for the widest menu.
        val wide = askMenuAnchor(12, isAcross = true, camera, cols = 9, width = side * 9 + 400, height = side * 9)
        assertEquals(side * 3, wide.left)
        val anchor = at(12, isAcross = true)
        assertTrue(anchor.left in 1f..side * 3 && anchor.left + 280 <= maxOf(side * 9, 286f), "$anchor")
        assertTrue(anchor.top < side && anchor.bottom > side * 2)
    }

    @Test
    fun `beside a down word, on the side with the room`() {
        val left = at(1 * 9 + 2, isAcross = false)
        assertTrue(left.left > side * 3, "$left")
        assertEquals(side, left.top)
        val right = at(1 * 9 + 7, isAcross = false)
        assertTrue(right.left < side * 7, "$right")
        assertEquals(0f, right.width)
    }

    @Test
    fun `never off the board, however far it is zoomed`() {
        val anchor = at(0, isAcross = true, GridCamera(4f, -500f, -500f))
        assertEquals(0f, anchor.top)
        assertEquals(0f, anchor.bottom)
        assertTrue(anchor.left >= 0f)
    }
}
