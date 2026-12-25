// The posters' rays behind whatever stands on them, and a picture in a gilt frame.

package crossy.ui.slop

import android.os.PowerManager
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import crossy.ui.currentGround
import crossy.ui.rememberReduceMotion
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/** The rays, 72 of them in four colours by turns, no two quite as wide as each other: a unit circle's worth of
 *  wedges for each colour. */
internal object SlopRays {
    private const val COUNT = 72
    private const val TURN = 2 * PI

    /** How many rays are behind a turn from 0 to 1. Whole at both ends, so the last ray meets the first. */
    private fun passed(turn: Double) = COUNT * turn + 0.32 * sin(TURN * 14 * turn) + 0.16 * sin(TURN * 8 * turn)

    /** Where each ray starts, in turns from straight up. */
    val starts: List<Double> = (0..COUNT).map { ray ->
        var low = 0.0
        var high = 1.0
        repeat(30) { val middle = (low + high) / 2; if (passed(middle) < ray) low = middle else high = middle }
        high
    }

    val wedges: List<Path> by lazy {
        List(4) { tone ->
            Path().apply {
                for (ray in tone until COUNT step 4) {
                    moveTo(0f, 0f)
                    lineTo(sin(TURN * starts[ray]).toFloat(), -cos(TURN * starts[ray]).toFloat())
                    lineTo(sin(TURN * starts[ray + 1]).toFloat(), -cos(TURN * starts[ray + 1]).toFloat())
                    close()
                }
            }
        }
    }
    val tones = listOf(Color(0xffffb400), Color(0xffd4145a), Color(0xffff7a00), Color(0xff7a0fb5))

    /** In the dark the two oranges are deeper, before all of it is dimmed. */
    val tonesDark = listOf(Color(0xffff8000), Color(0xffd4145a), Color(0xffed420d), Color(0xff7a0fb5))
}

/** Seconds, for what moves by itself on a poster, thirty times a second. Stands still with animations off and
 *  while the phone saves power. */
@Composable
internal fun slopSeconds(isAwake: Boolean = true): () -> Float {
    val isStill = rememberReduceMotion()
    val power = LocalContext.current.getSystemService(PowerManager::class.java)
    var seconds by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(isStill, isAwake) {
        if (isStill || !isAwake || power?.isPowerSaveMode == true) return@LaunchedEffect
        val from = seconds
        val start = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            seconds = from + ((now - start) / 33_000_000) * 0.033f
        }
    }
    return { seconds }
}

/** The rays about [center], a part of the size, with the sun in them. [shade]: how quiet they are, so that what
 *  is over them can be read. */
@Composable
internal fun SlopGround(center: Offset, shade: Float, modifier: Modifier = Modifier, isAwake: Boolean = true, hasSun: Boolean = true) {
    val isDark = currentGround().isDark
    val sun = if (hasSun) SlopArt.picture("sun") else null
    val seconds = slopSeconds(isAwake)
    Canvas(modifier.clearAndSetSemantics {}) {
        val middle = Offset(size.width * center.x, size.height * center.y)
        val reach = hypot(max(middle.x, size.width - middle.x), max(middle.y, size.height - middle.y)) * 1.01f
        clipRect {
            withTransform({
                translate(middle.x, middle.y)
                rotate(-seconds() * 0.0016f * 360, Offset.Zero)
                scale(reach, reach, Offset.Zero)
            }) {
                SlopRays.wedges.forEachIndexed { tone, path -> drawPath(path, (if (isDark) SlopRays.tonesDark else SlopRays.tones)[tone]) }
            }
            if (sun != null) drawImageOver(sun, Rect(Offset.Zero, size), blend = BlendMode.Multiply, filter = PRINT)
            drawRect(
                Brush.radialGradient(
                    0f to Color(0xff280046).copy(alpha = shade), 1f to Color(0x00280046),
                    center = Offset(size.width * 0.4f, size.height * 0.45f), radius = max(1f, size.height * 0.62f),
                ),
            )
            if (isDark) drawRect(Color.Black, alpha = 0.38f)
        }
    }
}

/** A third of the picture's ink over the rays. */
private val PRINT = ColorFilter.colorMatrix(
    ColorMatrix(
        floatArrayOf(
            0.34f, 0f, 0f, 0f, 168.3f,
            0f, 0.34f, 0f, 0f, 168.3f,
            0f, 0f, 0.34f, 0f, 168.3f,
            0f, 0f, 0f, 1f, 0f,
        ),
    ),
)

/** The picture over all of [box], cut to it. */
internal fun DrawScope.drawImageOver(image: ImageBitmap, box: Rect, blend: BlendMode = BlendMode.SrcOver, filter: ColorFilter? = null) {
    val scale = max(box.width / image.width, box.height / image.height)
    val part = Size(box.width / scale, box.height / scale)
    drawImage(
        image,
        srcOffset = IntOffset(((image.width - part.width) / 2).roundToInt(), ((image.height - part.height) / 2).roundToInt()),
        srcSize = IntSize(part.width.roundToInt().coerceIn(1, image.width), part.height.roundToInt().coerceIn(1, image.height)),
        dstOffset = IntOffset(box.left.roundToInt(), box.top.roundToInt()),
        dstSize = IntSize(box.width.roundToInt(), box.height.roundToInt()),
        colorFilter = filter, blendMode = blend,
    )
}

/** A picture in a gilt frame, hung a little crooked. */
@Composable
internal fun SlopPicture(name: String, turn: Float, modifier: Modifier = Modifier, gilt: Float = 8f) {
    val picture = SlopArt.picture(name)
    val isDark = currentGround().isDark
    Canvas(modifier.clearAndSetSemantics {}) {
        rotate(turn) {
            val frame = gilt * density
            for (step in 5 downTo 1) {
                inset(-step * density) { drawRect(Color.Black.copy(alpha = 0.09f), topLeft = Offset(3 * density, 9 * density)) }
            }
            drawRect(
                Brush.linearGradient(
                    0f to Color(0xfffff7c7), 0.3f to Color(0xffffc21f), 0.55f to Color(0xffa85d08), 0.8f to Color(0xffffc21f), 1f to Color(0xff733303),
                    start = Offset.Zero, end = Offset(size.width, size.height),
                ),
            )
            drawRect(SlopColors.gold3, style = Stroke(density))
            inset(frame) {
                drawRect(SlopColors.ox)
                if (picture != null) drawImageOver(picture, Rect(Offset.Zero, size))
                drawRect(SlopColors.gold3, style = Stroke(density))
            }
            if (isDark) drawRect(Color.Black, alpha = 0.24f)
        }
    }
}
