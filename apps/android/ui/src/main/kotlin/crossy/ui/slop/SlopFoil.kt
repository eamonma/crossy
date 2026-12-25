// The foil of the scratch card as it is drawn: a printed sheet kept as a picture, which a stroke takes a piece
// out of, with a bright curl along the edge and a little dust. What it is over and when it goes are SlopCard's.

package crossy.ui.slop

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.IntSize
import crossy.ui.currentGround
import kotlin.random.Random

/** The two sheets, the one that is on and the one before it, and the dust. */
internal class SlopFoilSheets(type: SlopType) : SlopFoilMarks {
    private class Sheet {
        val bitmap: Bitmap = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val image: ImageBitmap = bitmap.asImageBitmap()
    }

    /** One flake: where it is in shares of the window, how it goes, and how much longer it lasts. */
    private class Fleck(var x: Float, var y: Float, val dx: Float, var dy: Float, val size: Float, val turn: Float, var left: Float)

    private var on = Sheet()
    private var before = Sheet()
    private val printed = printed(type.anton)
    private val dust = ArrayList<Fleck>()
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }

    /** Counts what is drawn on the sheets, so that whoever shows them draws again. */
    private var strokes by mutableIntStateOf(0)

    override fun lay(wasOff: Boolean) {
        on = before.also { before = on }
        if (wasOff) before.bitmap.eraseColor(0)
        on.bitmap.eraseColor(0)
        on.canvas.drawBitmap(printed, 0f, 0f, null)
        strokes += 1
    }

    override fun scratch(from: Offset, to: Offset, width: Float) {
        // The curl: dark where it turns up, and bright on its lip. Then the piece itself comes out.
        stroke(from, to, width * 1.16f, 0x55000000, PorterDuff.Mode.SRC_ATOP)
        stroke(from, to, width * 1.07f, 0xddffffff.toInt(), PorterDuff.Mode.SRC_ATOP)
        stroke(from, to, width, 0, PorterDuff.Mode.CLEAR)
        repeat(2) {
            if (dust.size >= 90) return@repeat
            val along = Random.nextFloat()
            val aside = { (Random.nextFloat() - 0.5f) * width * 0.9f }
            val push = { d: Float -> d * (2 + Random.nextFloat() * 5) + (Random.nextFloat() - 0.5f) * 0.25f }
            dust += Fleck(
                from.x + (to.x - from.x) * along + aside(), from.y + (to.y - from.y) * along + aside(), push(to.x - from.x),
                push(to.y - from.y) - 0.12f, 0.004f + Random.nextFloat() * 0.007f, Random.nextFloat() * 180, 0.6f + Random.nextFloat() * 0.6f,
            )
        }
        strokes += 1
    }

    private fun stroke(from: Offset, to: Offset, width: Float, color: Int, mode: PorterDuff.Mode) {
        pen.color = color
        pen.strokeWidth = width * SIDE
        pen.xfermode = PorterDuffXfermode(mode)
        // A line to where it began draws nothing.
        on.canvas.drawLine(from.x * SIDE, from.y * SIDE, to.x * SIDE + 0.01f, to.y * SIDE, pen)
    }

    /** No dust is in the air. */
    val isSettled: Boolean get() = dust.isEmpty()

    /** The dust falls. */
    fun step(seconds: Float) {
        if (dust.isEmpty()) return
        for (one in dust) {
            one.dy += 3.2f * seconds
            one.x += one.dx * seconds
            one.y += one.dy * seconds
            one.left -= seconds
        }
        dust.removeAll { it.left <= 0 }
        strokes += 1
    }

    fun draw(scope: DrawScope, card: SlopCard, light: Float, isDark: Boolean) = with(scope) {
        strokes
        val whole = IntSize(size.width.toInt() + 1, size.height.toInt() + 1)
        if (card.gone < 1f) {
            val edge = size.height * card.fresh
            if (card.fresh < 1f) clipRect(top = edge) { drawImage(before.image, dstSize = whole) }
            clipRect(bottom = edge) { drawImage(on.image, dstSize = whole) }
            // A band of light goes over it slowly, on the metal alone.
            val at = Offset(size.width * (light % 1.6f - 0.3f), 0f)
            drawRect(
                Brush.linearGradient(
                    0f to Color.Transparent, 0.5f to Color.White.copy(alpha = 0.5f), 1f to Color.Transparent,
                    start = at, end = at + Offset(size.width * 0.34f, size.height * 0.2f),
                ),
                blendMode = BlendMode.SrcAtop,
            )
            if (isDark) drawRect(Color.Black, alpha = 0.32f, blendMode = BlendMode.SrcAtop)
            if (card.fresh < 1f) drawRect(Color.White, Offset(0f, edge - 1.5f * density), Size(size.width, 3 * density))
            if (card.gone > 0f) drawRect(Color.Black, alpha = 1 - card.gone, blendMode = BlendMode.DstIn)
        }
        for (one in dust) {
            val wide = one.size * size.width
            val middle = Offset(one.x * size.width, one.y * size.height)
            rotate(one.turn + one.left * 240, middle) {
                drawRect(
                    if (one.turn > 90) Color(0xffe4e7ee) else Color(0xff9aa1ae), middle - Offset(wide, wide / 2), Size(wide * 2, wide),
                    alpha = minOf(1f, one.left * 4),
                )
            }
        }
    }

    private companion object {
        const val SIDE = 720

        /** What is printed on the foil, which is all the telling how it needs. */
        fun printed(face: Typeface): Bitmap {
            val made = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(made)
            val pen = Paint(Paint.ANTI_ALIAS_FLAG)
            pen.shader = LinearGradient(
                0f, 0f, SIDE.toFloat(), SIDE.toFloat(),
                intArrayOf(0xff9ea3ad.toInt(), 0xffe0e3ea.toInt(), 0xffb4b9c4.toInt(), 0xffeceef3.toInt(), 0xffa3a8b3.toInt()), null,
                Shader.TileMode.CLAMP,
            )
            canvas.drawPaint(pen)
            pen.shader = null
            pen.typeface = face
            pen.textSize = SIDE * 0.075f
            pen.letterSpacing = 0.05f
            pen.color = 0x38475063
            canvas.rotate(-18f, SIDE / 2f, SIDE / 2f)
            val line = "SCRATCH ★ ".repeat(6)
            val word = pen.measureText("SCRATCH ★ ")
            for (row in -2..14) canvas.drawText(line, -word * (1f + (row and 1) * 0.5f), row * SIDE * 0.097f, pen)
            return made
        }
    }
}

/** The foil over its window. */
@Composable
internal fun SlopFoil(card: SlopCard, sheets: SlopFoilSheets, modifier: Modifier = Modifier, isAwake: Boolean = true) {
    val isDark = currentGround().isDark
    val seconds = slopSeconds(isAwake)
    Canvas(modifier.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.clearAndSetSemantics {}) {
        sheets.draw(this, card, seconds() * 0.22f, isDark)
    }
}
