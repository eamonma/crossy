// Pictures made for the tests, as the bytes of a file.

package crossy.ui.pictures

import android.graphics.Bitmap
import crossy.design.RGBColor
import java.io.ByteArrayOutputStream

internal val RED = RGBColor(0xC81E28)
internal val NIGHT = RGBColor(0x0C0C10)

/** One flat colour. */
internal fun flat(color: RGBColor, kind: Bitmap.CompressFormat = Bitmap.CompressFormat.PNG, side: Int = 60): ByteArray {
    val picture = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).apply { eraseColor(color.argb) }
    return ByteArrayOutputStream().also { picture.compress(kind, 100, it) }.toByteArray()
}
