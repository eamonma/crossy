// Deluxe's lettering and its square, from the web's own geometry (apps/web/src/plan/Deluxe.tsx). The letters
// are one pen's width, drawn with a circle and a straight line only. The square is a crossword's own: a
// circle in a square.

package crossy.ui.plan

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import crossy.ui.copy.Copy

/** The pen's line, in the web's 233 by 55. Bowls are 16 from their centre at y 34; stems stand on 55. */
internal object DeluxeLetters {
    const val WIDTH = 233f
    const val HEIGHT = 55f

    /** How wide the pen is, and the line inside each letter. */
    const val PEN = 10f
    const val INSIDE = 1.8f

    val line: Path by lazy {
        Path().apply {
            // In halves: a whole turn is no turn to an arc.
            fun arc(x: Float, start: Float, sweep: Float) {
                val bowl = Rect(Offset(x, 34f), 16f)
                arcTo(bowl, start, sweep / 2, forceMoveTo = false)
                arcTo(bowl, start + sweep / 2, sweep / 2, forceMoveTo = false)
            }
            fun stem(x: Float, top: Float, foot: Float) {
                moveTo(x, top)
                lineTo(x, foot)
            }
            fun e(x: Float) {
                moveTo(x - 16f, 34f)
                lineTo(x + 16f, 34f)
                arc(x, 0f, -310f)
            }
            // d
            moveTo(37f, 34f)
            arc(21f, 0f, -360f)
            stem(37f, 0f, 55f)
            e(68f)
            // l
            stem(99f, 0f, 55f)
            // u
            stem(114f, 13f, 34f)
            arc(130f, 180f, -180f)
            stem(146f, 13f, 55f)
            // x
            moveTo(155f, 18f)
            arc(155f, -90f, 180f)
            moveTo(187f, 18f)
            arc(187f, -90f, -180f)
            e(212f)
        }
    }

    /** The line as far as the pen has come, 0 to 1. */
    fun written(part: Float): Path {
        if (part >= 1f) return line
        val pen = android.graphics.PathMeasure(line.asAndroidPath(), false)
        var length = 0f
        do length += pen.length while (pen.nextContour())
        var left = length * maxOf(0f, part)
        val so = Path()
        pen.setPath(line.asAndroidPath(), false)
        do {
            pen.getSegment(0f, minOf(left, pen.length), so.asAndroidPath(), true)
            left -= pen.length
        } while (left > 0f && pen.nextContour())
        return so
    }
}

/** The name, for large sizes: a thin line runs inside each letter, and what the letters stand on shows
 *  through it. As wide as it is given room for. Spoken as the name. */
@Composable
internal fun DeluxeName(ink: Color, modifier: Modifier = Modifier, written: () -> Float = { 1f }) {
    val name = Copy.plan.name.deluxe
    Canvas(
        modifier
            .aspectRatio(DeluxeLetters.WIDTH / DeluxeLetters.HEIGHT)
            // The inner line is cut out of the letters alone.
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
            .semantics { contentDescription = name },
    ) {
        val line = DeluxeLetters.written(written())
        scale(size.width / DeluxeLetters.WIDTH, size.height / DeluxeLetters.HEIGHT, pivot = Offset.Zero) {
            drawPath(line, ink, style = Stroke(DeluxeLetters.PEN))
            // Square, so no thread of ink is left across a letter's end.
            drawPath(line, Color.Black, style = Stroke(DeluxeLetters.INSIDE, cap = StrokeCap.Square), blendMode = BlendMode.Clear)
        }
    }
}

/** A place on Deluxe with nothing in it, in the web's 40 by 40: a ring round a dot. */
@Composable
internal fun DeluxeRing(ink: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val unit = size.minDimension / 40
        drawCircle(ink, 14.5f * unit, style = Stroke(7 * unit))
        drawCircle(ink, 5 * unit)
    }
}
