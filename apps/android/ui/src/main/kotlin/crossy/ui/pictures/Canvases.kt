// What every part of a dressed board does to a platform canvas.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import crossy.design.RGBColor
import crossy.ui.GridModule
import kotlin.math.roundToInt

/** The canvas is left as it was found. */
internal inline fun Canvas.saved(draw: Canvas.() -> Unit) {
    val count = save()
    try {
        draw()
    } finally {
        restoreToCount(count)
    }
}

/** What is drawn is one picture, [see] solid, however much of it lies on itself. */
internal inline fun Canvas.asOne(see: Double, within: RectF, draw: Canvas.() -> Unit) {
    if (see >= 1) return draw()
    val count = saveLayerAlpha(within, alpha(see))
    try {
        draw()
    } finally {
        restoreToCount(count)
    }
}

internal fun alpha(see: Double): Int = (see * 255).roundToInt().coerceIn(0, 255)

/** `0xRRGGBB`, this solid. */
internal fun solid(color: Int, see: Double = 1.0): Int = (alpha(see) shl 24) or (color and 0xFFFFFF)
internal fun RGBColor.solid(see: Double = 1.0): Int = solid(rgb24, see)

/** A canvas of whole points to a square, for a board that is drawn once or measured. It draws in module units, down
 *  from the grid's corner, and has what is in [region]. */
internal class SquareCanvas(region: RectF, points: Int) {
    val bitmap: Bitmap
    val canvas: Canvas

    init {
        val scale = points / GridModule.UNIT
        bitmap = Bitmap.createBitmap(
            (region.width() * scale).roundToInt().coerceAtLeast(1), (region.height() * scale).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888,
        )
        canvas = Canvas(bitmap).apply {
            scale(scale, scale)
            translate(-region.left, -region.top)
        }
    }
}
