package crossy.studio.ui

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import crossy.design.RGBColor
import crossy.ui.GridGround
import crossy.ui.toColor

/**
 * The Studio's colours, on whichever ground the app has. Gray is the Studio's and black is the maker's, for letters and black
 * squares alike. Gold is where the maker is, and green is a theme entry.
 */
@Immutable
data class StudioPaint(val ground: GridGround) {
    private fun either(light: Long, dark: Long) = Color(if (ground.isDark) dark else light)
    private fun coat(color: Color, alpha: Float) = color.copy(alpha = alpha).compositeOver(square)

    val canvas = ground.tokens.canvas.toColor()
    val surface = ground.tokens.cell.toColor()
    val ink = ground.tokens.ink.toColor()
    val quiet = ground.tokens.ink.mixed(ground.tokens.canvas, if (ground.isDark) 0.34 else 0.36).toColor()
    val line = ground.tokens.gridLine.toColor()

    /** A button that is not the next thing to press. */
    val button = ink.copy(alpha = if (ground.isDark) 0.16f else 0.08f).compositeOver(canvas)

    val square = ground.board.cell.toColor()
    val block = ground.board.block.toColor()
    val lattice = ground.board.gridLine.toColor()
    val number = ground.board.number.toColor()

    /** A letter or a black square that autofill put in, until the maker accepts it. */
    val suggested = ground.board.graphite.toColor()

    private val gold = Color(GOLD.argb)
    val cursor = coat(gold, if (ground.isDark) 0.7f else 0.78f)
    val entry = coat(gold, if (ground.isDark) 0.24f else 0.2f)
    val crossing = coat(ink, 0.05f)
    val shade = coat(ink, 0.16f)
    val onCursor = Color.Black

    /** A theme entry over the grid, and an area. */
    val held = coat(gold, 0.55f)
    val area = gold.copy(alpha = 0.3f)

    /** Gold dark enough to read as words on paper. */
    val attention = either(0xFF7A570D, 0xFFD9A43A)
    val theme = either(0xFFD9EBE3, 0xFF33524F)

    /** On an entry that autofill has just filled. */
    val light = gold.copy(alpha = if (ground.isDark) 0.34f else 0.4f)

    /** An entry no word fits. */
    val stuck = ground.board.check.toColor()
    val trouble = either(0xFFB82921, 0xFFFF8F87)
    val works = either(0xFF216B4F, 0xFF8FCCAD)

    private companion object {
        val GOLD = RGBColor(0xD9A43A)
    }
}
