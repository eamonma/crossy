// The floor's pictures of its animals: white porcelain under its clear glaze, as each stands on the finished board
// (KilnSprites). The twin of iOS FloorPicture.

package crossy.ui.floor

import android.content.Context
import android.graphics.Bitmap
import crossy.ui.KilnStills
import crossy.ui.porcelain
import java.nio.ByteBuffer

internal object FloorPicture {
    const val SIDE = 256

    /** Red, green, blue and how much of it there is, already mixed, from the top left. Null for a kind with no stills. */
    fun porcelain(context: Context, kind: String): ByteBuffer? = KilnStills.animal(context, kind)?.let { bytesOf(porcelain(it, SIDE)) }

    private fun bytesOf(picture: Bitmap): ByteBuffer = bytes(picture.byteCount).also {
        picture.copyPixelsToBuffer(it)
        it.rewind()
        picture.recycle()
    }
}
