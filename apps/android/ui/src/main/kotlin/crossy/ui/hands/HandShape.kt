// One hand's shape, and the same as a small picture of where its ink is. A shape is sharp at any size and is worked out
// again for each, which a board full of them cannot afford at every frame of a pinch: on a 21 by 21 the render thread
// took two and a half times what it takes for print. The picture takes no longer than print does, and is a little soft
// close up, so a board draws it while it moves and the shape where it stands.

package crossy.ui.hands

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import kotlin.math.ceil
import kotlin.math.floor

internal class HandShape(
    /** To fill, in a square of side 1. */
    val path: Path,
) {
    /** Null until [makeMask] has been here. */
    @Volatile
    var mask: HandMask? = null
        private set

    /** Once, from any thread, before a board that may be moved needs it. */
    fun makeMask() {
        if (mask == null) mask = HandMask.of(path)
    }
}

/** [at] is what it covers, in squares. */
internal class HandMask private constructor(private val ink: Bitmap, private val at: RectF) {
    /** In the square whose corner this is, in [paint]'s colour and alpha. */
    fun draw(canvas: Canvas, left: Float, top: Float, side: Float, paint: Paint) =
        canvas.drawBitmap(ink, null, RectF(left + at.left * side, top + at.top * side, left + at.right * side, top + at.bottom * side), paint)

    companion object {
        /** Pixels to a square: about twice a square of a 21 by 21 on a phone. */
        private const val FINE = 96f

        fun of(path: Path): HandMask {
            val shape = path.asAndroidPath()
            val bounds = RectF().also { shape.computeBounds(it, true) }
            // Whole pixels, and one clear one all round.
            val (left, top) = floor(bounds.left * FINE) - 1 to floor(bounds.top * FINE) - 1
            val (right, bottom) = ceil(bounds.right * FINE) + 1 to ceil(bounds.bottom * FINE) + 1
            val ink = Bitmap.createBitmap((right - left).toInt(), (bottom - top).toInt(), Bitmap.Config.ALPHA_8)
            Canvas(ink).apply {
                translate(-left, -top)
                scale(FINE, FINE)
                drawPath(shape, Paint(Paint.ANTI_ALIAS_FLAG))
            }
            ink.prepareToDraw()
            return HandMask(ink, RectF(left / FINE, top / FINE, right / FINE, bottom / FINE))
        }
    }
}
