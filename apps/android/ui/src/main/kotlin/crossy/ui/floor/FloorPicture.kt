// The floor's two kinds of picture: an animal, white porcelain under its clear glaze as it stands on the finished board
// (KilnSprites), and the words pressed into the back of a puzzle. The twin of iOS FloorPicture.

package crossy.ui.floor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import crossy.floor.V3
import crossy.ui.KilnStills
import crossy.ui.porcelain
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.min

internal object FloorPicture {
    const val SIDE = 256
    const val WORDS_SIDE = 512

    /** Red, green, blue and how much of it there is, already mixed, from the top left. Null for a kind with no stills. */
    fun porcelain(context: Context, kind: String): ByteBuffer? = KilnStills.animal(context, kind)?.let { bytesOf(porcelain(it, SIDE)) }

    private fun bytesOf(picture: Bitmap): ByteBuffer = bytes(picture.byteCount).also {
        picture.copyPixelsToBuffer(it)
        it.rewind()
        picture.recycle()
    }

    /** The date and who was there, pressed into the clay while it was soft: dark, with a lit edge under each stroke. */
    fun words(pressed: FloorPressed, look: FloorLook): ByteBuffer {
        val picture = Bitmap.createBitmap(WORDS_SIDE, WORDS_SIDE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(picture)
        val pen = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            typeface = Typeface.create(Typeface.DEFAULT, 600, false)
            textAlign = Paint.Align.CENTER
        }
        fun colour(c: V3) = Color.rgb(c.x, c.y, c.z)
        val deep = colour(look.pressed)
        val lit = colour(look.clay + (V3(1f, 1f, 1f) - look.clay) * if (look.isDark) 0.25f else 0.6f)
        fun press(text: String, middle: Float, size: Float) {
            pen.textSize = size
            pen.textSize = min(size, size * 408 / max(1f, pen.measureText(text)))
            val foot = middle + pen.textSize * 0.35f
            pen.color = lit
            canvas.drawText(text, WORDS_SIDE / 2f + 1.5f, foot + 2, pen)
            pen.color = deep
            canvas.drawText(text, WORDS_SIDE / 2f, foot, pen)
        }
        press(pressed.date, 92f, 34f)
        val size = min(62f, 262f / max(1, pressed.names.size))
        val top = 256 - (pressed.names.size - 1) * size * 0.56f
        for ((i, name) in pressed.names.withIndex()) press(name, top + i * size * 1.12f, size)
        press(pressed.foot, 424f, 32f)
        return bytesOf(picture)
    }
}
