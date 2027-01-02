// A picture's file, opened (PROTOCOL.md section 12, "A picture on the board"). Opening one takes many milliseconds, so it
// is done once, away from the main thread, into pixels that are ready to draw.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import crossy.boards.ArtFrame
import kotlin.math.ceil
import kotlin.math.max

internal object PictureFile {
    /** The first frame of a picture that lies on [frame], or null when it will not open. It has the pixels that a
     *  square of [points] shows, and never more than the file has. */
    fun open(file: ByteArray, frame: ArtFrame, points: Int): Bitmap? {
        if (!isKept(file)) return null
        val whole = BitmapFactory.decodeByteArray(file, 0, file.size) ?: return null
        val scale = max(frame.w * points / whole.width, frame.h * points / whole.height)
        if (scale >= 1) return whole
        return Bitmap.createScaledBitmap(whole, ceil(whole.width * scale).toInt(), ceil(whole.height * scale).toInt(), true)
    }

    /** One of the kinds the server keeps: PNG, GIF or WebP. Anything else is no picture, whatever the system opens. */
    private fun isKept(file: ByteArray): Boolean {
        fun has(text: String, at: Int = 0) = file.size >= at + text.length && text.indices.all { file[at + it] == text[it].code.toByte() }
        return has("PNG", at = 1) || has("GIF8") || (has("RIFF") && has("WEBP", at = 8))
    }
}
