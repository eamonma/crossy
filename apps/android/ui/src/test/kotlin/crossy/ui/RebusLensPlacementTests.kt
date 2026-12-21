// Where the rebus lens stands (design/solve/REBUS.md R6), twin of apps/web/src/ui/lensPlacement.ts in
// the board's on-screen space, so it holds when the board is zoomed or panned: above an across word's
// square (below when there is no room above), beside a down word's square on the roomier side, flush
// with the square's own side near the board's edges and centred on it elsewhere. It never covers the
// word being solved and never hangs off the board.

package crossy.ui

import crossy.ui.RebusLensPlacement.Side
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RebusLensPlacementTests {
    private val view = 390f
    private val cell = 26f
    private val gap = 6f
    private val lensW = 120f
    private val lensH = 52f

    private fun place(col: Int, row: Int, isAcross: Boolean, w: Float = lensW, h: Float = lensH) =
        RebusLensPlacement.place(
            squareLeft = col * cell, squareTop = row * cell, squareSize = cell,
            lensWidth = w, lensHeight = h, viewWidth = view, viewHeight = view,
            isAcross = isAcross, gap = gap,
        )

    @Test
    fun `an across word's lens stands above its square, centred on it, R6`() {
        val p = place(col = 7, row = 8, isAcross = true)
        assertEquals(Side.ABOVE, p.side)
        assertEquals(8 * cell - gap - lensH, p.y)
        assertEquals(7 * cell + cell / 2 - lensW / 2, p.x)
    }

    @Test
    fun `with no room above, it stands below, R6`() {
        assertEquals(Side.BELOW, place(col = 7, row = 0, isAcross = true).side)
        val p = place(col = 7, row = 1, isAcross = true)
        assertEquals(Side.BELOW, p.side)
        assertEquals(2 * cell + gap, p.y)
    }

    @Test
    fun `near the board's edges it is flush with the square's own side, R6`() {
        assertEquals(0f, place(col = 0, row = 8, isAcross = true).x, "flush start")
        assertEquals(cell, place(col = 1, row = 8, isAcross = true).x, "flush with the square's start")
        assertEquals(15 * cell - lensW, place(col = 14, row = 8, isAcross = true).x, "flush end")
    }

    @Test
    fun `a down word's lens stands beside its square on the roomier side, R6`() {
        val after = place(col = 3, row = 7, isAcross = false)
        assertEquals(Side.AFTER, after.side)
        assertEquals(4 * cell + gap, after.x)
        assertEquals(7 * cell + cell / 2 - lensH / 2, after.y)
        val before = place(col = 11, row = 7, isAcross = false)
        assertEquals(Side.BEFORE, before.side)
        assertEquals(11 * cell - gap - lensW, before.x)
        assertEquals(0f, place(col = 3, row = 0, isAcross = false).y, "flush top")
        assertEquals(15 * cell - lensH, place(col = 3, row = 14, isAcross = false).y, "flush bottom")
    }

    @Test
    fun `it never covers the word in hand and never hangs off the board, R6`() {
        for (isAcross in listOf(true, false)) for (row in 0 until 15) for (col in 0 until 15) {
            val p = place(col, row, isAcross)
            val left = p.x
            val top = p.y
            assertTrue(left >= 0f && left + lensW <= view, "x at $col,$row")
            assertTrue(top >= 0f && top + lensH <= view, "y at $col,$row")
            if (isAcross) {
                val wordTop = row * cell
                assertTrue(top + lensH <= wordTop || top >= wordTop + cell, "covers the across word at $col,$row")
            } else {
                val wordLeft = col * cell
                assertTrue(left + lensW <= wordLeft || left >= wordLeft + cell, "covers the down word at $col,$row")
            }
        }
    }

    @Test
    fun `a square panned off the view still keeps the lens on the board`() {
        val p = RebusLensPlacement.place(
            squareLeft = -40f, squareTop = 200f, squareSize = 60f,
            lensWidth = lensW, lensHeight = lensH, viewWidth = view, viewHeight = view,
            isAcross = true, gap = gap,
        )
        assertTrue(p.x >= 0f)
    }
}
