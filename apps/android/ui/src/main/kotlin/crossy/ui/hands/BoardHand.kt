// A letter on a board in the hand it was written in (PROTOCOL.md section 4, D54): its shape, the colour of whoever
// wrote it, and the two ways a board puts it in a square. It stands where the printed letter would, and everything
// else about the square is as it was.

package crossy.ui.hands

import android.graphics.Matrix
import android.graphics.Paint
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import crossy.design.RGBColor

data class BoardHand internal constructor(
    /** As it came, which tells whether it has changed. */
    val text: String,
    internal val shape: HandShape,
    /** Its writer's colour, or null for the board's own ink: this person's letters, and a finished board's. */
    val color: RGBColor?,
)

/** The hands on the finished board, by square, for the boards of its endgame: the stage and the titles' tiles. */
internal val LocalFinishedHands = compositionLocalOf<Map<Int, BoardHand>> { emptyMap() }

/** About the corner of a square [side] wide, for a board that outlines what is written on it or draws it as shapes. */
internal fun BoardHand.outline(side: Float): android.graphics.Path =
    android.graphics.Path().also { shape.path.asAndroidPath().transform(Matrix().apply { setScale(side, side) }, it) }

/** What the masks are drawn with, on the main thread alone. */
private val maskPaint = Paint(Paint.FILTER_BITMAP_FLAG)

/** In the square whose corner this is, [side] px wide. [isMoving]: the board is under a finger or on its way, so the
 *  next frame has this letter in another size or place ([HandShape]). */
internal fun DrawScope.drawHand(hand: BoardHand, left: Float, top: Float, side: Float, color: Color, alpha: Float = 1f, isMoving: Boolean = false) {
    val mask = hand.shape.mask
    if (isMoving && mask != null) {
        maskPaint.color = color.copy(alpha = color.alpha * alpha).toArgb()
        mask.draw(drawContext.canvas.nativeCanvas, left, top, side, maskPaint)
    } else withTransform({
        translate(left, top)
        scale(side, side, pivot = Offset.Zero)
    }) { drawPath(hand.shape.path, color, alpha) }
}

/** The same on a platform canvas, in [paint]'s colour and alpha. */
internal fun drawHand(canvas: android.graphics.Canvas, hand: BoardHand, left: Float, top: Float, side: Float, paint: Paint) {
    canvas.save()
    canvas.translate(left, top)
    canvas.scale(side, side)
    canvas.drawPath(hand.shape.path.asAndroidPath(), paint)
    canvas.restore()
}
