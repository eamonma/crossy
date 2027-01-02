package crossy.ui

import androidx.compose.ui.geometry.Rect
import crossy.ui.pictures.BoardReach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

// How far a board zooms and pans (BoardLimits). With nothing past its grid it is GridCamera's own rules. With something,
// all of it can be brought into the window (PROTOCOL.md section 12, "A picture on the board").
class BoardLimitsTests {
    private val unit = GridModule.UNIT

    /** Four squares and more past the grid, more on some sides than on others. */
    private val far = BoardReach(4 * unit, 4.5f * unit, 5 * unit, 4 * unit)
    private val near = BoardReach(0.3f * unit, 0.35f * unit, 0.2f * unit, 0.3f * unit)
    private val sizes = listOf(2, 5, 15, 21, 25)

    /** The room's own window for a board, on a small phone and a large one. */
    private fun each(check: (size: Int, width: Float, height: Float) -> Unit) {
        for ((width, height) in listOf(360f to 560f, 411f to 780f, 448f to 900f)) for (size in sizes) {
            val frame = SolveLayout.make(width, height, SolveSafeArea(0f, 0f), SlotTextSize.LARGE).boardFrame(size, size)
            check(size, width, frame.height)
        }
    }

    private fun limits(size: Int, width: Float, height: Float, reach: BoardReach) = BoardLimits(width, height, size, size, reach = reach)
    private fun BoardLimits.allTheWayOut() = pinched(opening, 0.1f, 40f, 200f, 40f, 200f)
    private fun BoardLimits.closeUp() = pinched(opening, 2f, 0f, 0f, 0f, 0f)

    private fun assertSame(wanted: GridCamera, camera: GridCamera?, what: String) {
        assertNotNull(camera, what)
        assertEquals(wanted.scale, camera!!.scale, 1e-4f, what)
        assertEquals(wanted.offsetX, camera.offsetX, 0.01f, what)
        assertEquals(wanted.offsetY, camera.offsetY, 0.01f, what)
    }

    /** Where all of it lies. */
    private fun BoardLimits.all(camera: GridCamera): Rect {
        val (x, y, s) = Triple(camera.offsetX, camera.offsetY, camera.scale)
        return Rect(x - reach.left * s, y - reach.top * s, x + (cols * unit + reach.right) * s, y + (rows * unit + reach.bottom) * s)
    }

    private fun BoardLimits.isWhole(camera: GridCamera) =
        all(camera).let { it.left >= -0.02f && it.top >= -0.02f && it.right <= viewportWidth + 0.02f && it.bottom <= viewportHeight + 0.02f }

    @Test
    fun aBoardWithNothingPastItsGridHasGridCamerasOwnRules() = each { size, width, height ->
        val now = limits(size, width, height, BoardReach.NONE)
        val opened = GridCamera.initial(width, height, size, size)
        assertEquals(opened, now.opening)
        assertEquals(GridCamera.minScale(width, height, size, size), now.minScale)
        for (by in listOf(0.2f, 0.9f, 1.7f, 9f)) {
            val pinched = opened.pinched(by, 90f, 300f, 130f, 260f, width, height, size, size)
            assertEquals(pinched, now.pinched(opened, by, 90f, 300f, 130f, 260f))
            val panned = pinched.panned(-900f, -900f, width, height, size, size)
            assertEquals(panned, now.panned(pinched, -900f, -900f))
            for (cell in listOf(0, size * size / 2, size * size - 1)) {
                assertEquals(panned.following(listOf(cell), cell, width, height, size, size), now.following(panned, listOf(cell), cell, null))
            }
        }
        assertTrue(now.canPress(now.opening))
        assertNull(now.comingIn(now.allTheWayOut(), 100f, 200f))
    }

    @Test
    fun whatPassesByALittleIsWholeAsTheBoardOpens_PROTOCOL12() = each { size, width, height ->
        if (size != 15) return@each
        val now = limits(size, width, height, near)
        val plain = limits(size, width, height, BoardReach.NONE).opening
        assertTrue(now.opening.scale >= plain.scale * 0.95f && now.opening.scale <= plain.scale)
        assertTrue(now.isWhole(now.opening), "${now.all(now.opening)}")
        assertEquals(now.opening.scale, now.minScale, 1e-4f, "nothing is left to pinch out to")
    }

    @Test
    fun whatPassesByMoreOpensFittedToTheGrid_andPinchingOutBringsAllOfIt_PROTOCOL12() = each { size, width, height ->
        if (size == 2) return@each
        val now = limits(size, width, height, far)
        assertSame(limits(size, width, height, BoardReach.NONE).opening, now.opening, "$size")
        val out = now.allTheWayOut()
        assertTrue(out.scale < now.opening.scale)
        assertTrue(now.isWhole(out), "$size ${now.all(out)}")
    }

    @Test
    fun panningReachesItsEdges_andNoFarther_PROTOCOL12() = each { size, width, height ->
        if (size != 15) return@each
        val now = limits(size, width, height, far)
        val start = now.all(now.panned(now.closeUp(), 9_999f, 9_999f))
        assertEquals(0f, start.left, 0.05f)
        assertEquals(0f, start.top, 0.05f)
        val end = now.all(now.panned(now.closeUp(), -9_999f, -9_999f))
        assertEquals(width, end.right, 0.05f)
        assertEquals(height, end.bottom, 0.05f)
    }

    @Test
    fun theBoardAsItOpenedHoldsStill_forASwipeAndForTheCursor() = each { size, width, height ->
        if (size != 15) return@each
        for (reach in listOf(near, far)) {
            val now = limits(size, width, height, reach)
            assertEquals(now.opening, now.panned(now.opening, -60f, 20f))
            for (cell in 0 until size * size) assertNull(now.following(now.opening, listOf(cell), cell, null), "$cell")
        }
    }

    @Test
    fun aHiddenSquareIsBroughtIn_onAZoomedBoard() {
        val now = limits(15, 411f, 411f, far)
        val moved = now.following(now.closeUp(), listOf(224), 224, null)!!
        val (right, bottom) = moved.offsetX + 15 * unit * moved.scale to moved.offsetY + 15 * unit * moved.scale
        assertTrue(right <= 411.1f && bottom <= 411.1f, "$right, $bottom")
    }

    /** Below the legibility floor a square is too small to press. */
    @Test
    fun aTapOnSquaresTooSmallToPressComesBackIn_andNoOtherDoes() = each { size, width, height ->
        for (reach in listOf(near, far)) {
            val now = limits(size, width, height, reach)
            assertNull(now.comingIn(now.opening, 100f, 200f), "$size")
            val out = now.allTheWayOut()
            val isTooSmall = out.scale < GridCamera.legibilityFloorScale - 1e-3f
            val back = now.comingIn(out, 100f, 200f)
            if (abs(out.scale - GridCamera.legibilityFloorScale) > 1e-3f) assertEquals(isTooSmall, back != null, "$size")
            if (back != null) assertTrue(now.canPress(back))
        }
    }

    /** Plain grid, or a picture that never came: the limits are a plain board's again. */
    @Test
    fun withoutItsPictureTheBoardLandsWhereItWouldHaveOpened_orStaysWhereItIs() = each { size, width, height ->
        if (size != 15) return@each
        val plain = limits(size, width, height, BoardReach.NONE)
        for (reach in listOf(near, far)) {
            val now = limits(size, width, height, reach)
            assertSame(plain.opening, now.landing(now.opening, plain), "at rest")
            assertSame(plain.opening, now.landing(now.allTheWayOut(), plain), "far out")
            assertSame(now.opening, plain.landing(plain.opening, now), "and back")
            val close = plain.panned(plain.closeUp(), -50f, -60f)
            assertSame(close, now.landing(close, plain), "close up it does not move")
        }
    }

    /** What is past the grid is there where there is room for most of it, and else not at all. */
    @Test
    fun whatPassesTheGridShowsOnlyWhereMostOfItIsInTheWindow_PROTOCOL12() {
        val now = limits(15, 390f, 390f, BoardReach(top = 5 * unit))
        assertEquals(PastSeen(top = 0f), now.pastSeen(now.opening))
        assertEquals(PastSeen(), now.pastSeen(now.clamped(GridCamera(now.minScale, 0f, 0f))))
        // Close up, and panned to the flowers.
        assertEquals(1f, now.pastSeen(now.clamped(GridCamera(1f, -60f, 400f))).top)
    }
}
