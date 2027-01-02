// The window a board is seen through. A board that is larger than its frame (zoomed in, or panned in its band
// because it would not be read any smaller) is cut off at the frame, and so is everything that lies on it. A board
// that is all there is not cut, so a sticker on its edge stays whole. As the board steps back (around/) the window
// opens with it, until the whole board is in sight.

package crossy.ui

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.drawscope.clipRect
import crossy.ui.pictures.BoardReach

internal object BoardWindow {
    /** What is seen of the board in a frame [width] by [height], in dp from the frame's corner: null for all of it.
     *  [away] is how far the board has stepped back, from 0 to 1. */
    fun of(camera: GridCamera?, width: Float, height: Float, rows: Int, cols: Int, away: Float = 0f, reach: BoardReach = BoardReach.NONE): Rect? {
        if (width <= 0f || height <= 0f) return null
        val limits = BoardLimits(width, height, rows, cols, reach = reach)
        val seen = limits.clamped(camera ?: limits.opening)
        val cell = GridModule.UNIT * seen.scale
        val board = Rect(seen.offsetX, seen.offsetY, seen.offsetX + cols * cell, seen.offsetY + rows * cell)
        if (board.width <= width + EXACT && board.height <= height + EXACT) return null
        val frame = Rect(0f, 0f, width, height)
        val far = away.coerceIn(0f, 1f)
        if (far == 0f) return frame
        val whole = board.spanning(frame).inflate(cell)
        fun between(a: Float, b: Float) = a + (b - a) * far
        return Rect(between(frame.left, whole.left), between(frame.top, whole.top), between(frame.right, whole.right), between(frame.bottom, whole.bottom))
    }

    /** Less than this over is a board that fits. */
    private const val EXACT = 0.5f
}

/** Draws what is on the board through its [BoardWindow]. On the grid's own frame, or on one laid out as it is. */
internal fun Modifier.throughBoardWindow(
    geometry: GridGeometry, camera: () -> GridCamera?, away: () -> Float = { 0f }, reach: BoardReach = BoardReach.NONE,
): Modifier = drawWithContent {
    val window = BoardWindow.of(camera(), size.width / density, size.height / density, geometry.rows, geometry.cols, away(), reach)
    if (window == null) {
        drawContent()
    } else {
        clipRect(window.left * density, window.top * density, window.right * density, window.bottom * density) { this@drawWithContent.drawContent() }
    }
}
