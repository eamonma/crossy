// Words the cut letters cannot say, さくら, in the face this phone has for them: how wide they are, and a picture of them
// for the baker to cut as deep as the rest. The twin of apps/web/src/crews/floor/back/ownFace.ts.

package crossy.ui.floor

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import crossy.longplayer.Numbers
import crossy.longplayer.OwnFace
import crossy.longplayer.OwnWidth
import crossy.longplayer.Plan
import java.nio.ByteBuffer
import kotlin.math.ceil

internal object FloorBackFace : OwnWidth {
    /** Measured this large, for all sizes. */
    private const val SCALE = 100

    /** Drawn finer than the back is, and smoothed down. */
    private const val FINER = 2

    private fun pen(size: Double) = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.create(Typeface.DEFAULT, Numbers.ownFace.weight, false)
        textSize = size.toFloat()
    }
    override fun of(words: String): Double = pen(Numbers.ownFace.size * SCALE).measureText(words).toDouble() / SCALE

    /** A picture of each of the words of a back that are drawn this way. */
    fun draw(plan: Plan): List<OwnFace> = plan.words.filter { it.own }.map { draw(it.words, it.high) }

    private fun draw(words: String, high: Double): OwnFace {
        val k = Numbers.points / 1000.0
        val width = of(words) * high
        val x = ceil(high * k * 0.3).toInt()
        val y = ceil(high * k * 1.5).toInt()
        val wide = ceil(width * k).toInt() + 2 * x
        val tall = y + ceil(high * k * 0.6).toInt()
        val picture = Bitmap.createBitmap(wide * FINER, tall * FINER, Bitmap.Config.ALPHA_8)
        Canvas(picture).drawText(words, (x * FINER).toFloat(), (y * FINER).toFloat(), pen(high * Numbers.ownFace.size * k * FINER))
        val row = picture.rowBytes
        val fine = ByteArray(picture.byteCount).also { picture.copyPixelsToBuffer(ByteBuffer.wrap(it)) }
        picture.recycle()
        val ink = ByteArray(wide * tall) { at ->
            var sum = 0
            for (v in 0 until FINER) for (u in 0 until FINER) sum += fine[(at / wide * FINER + v) * row + at % wide * FINER + u].toInt() and 255
            (sum / (FINER * FINER)).toByte()
        }
        return OwnFace(words, high, k, wide, tall, x, y, width, ink)
    }
}
