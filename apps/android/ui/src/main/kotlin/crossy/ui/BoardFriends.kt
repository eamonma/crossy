// Who stands in each square of the board and the picture their puck shows, settled in composition so the
// grid's draw pass, which runs while people type and pan, only paints: nothing there asks a cache, decodes or
// makes a brush.

package crossy.ui

import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap

/** The people in one square, and the picture of the one who is alone in it. */
internal class SquareFriends(val marks: List<PresenceMark>, val picture: PuckPicture?)

/** A picture ready for the draw: the square at its middle at its own size and at each half of that, since a
 *  puck is a tenth of the size a picture is decoded for and one taken straight down to it loses its features. */
internal class PuckPicture(image: ImageBitmap) {
    /** One size of it: a brush of a picture [side] pixels square. */
    class Copy(bitmap: Bitmap) {
        val side: Float = bitmap.width.toFloat()
        val brush: ShaderBrush = ShaderBrush(ImageShader(bitmap.asImageBitmap()))
    }

    /** The largest first. */
    private val copies: List<Copy>

    init {
        val whole = image.asAndroidBitmap()
        val side = minOf(whole.width, whole.height)
        var bitmap = Bitmap.createBitmap(whole, (whole.width - side) / 2, (whole.height - side) / 2, side, side)
        copies = buildList {
            add(Copy(bitmap))
            while (bitmap.width / 2 >= SMALLEST) {
                bitmap = Bitmap.createScaledBitmap(bitmap, bitmap.width / 2, bitmap.width / 2, true)
                add(Copy(bitmap))
            }
        }
    }

    /** The smallest copy that still covers a puck this many pixels wide. */
    fun covering(diameter: Float): Copy {
        for (i in copies.indices.reversed()) if (copies[i].side >= diameter) return copies[i]
        return copies[0]
    }

    private companion object {
        const val SMALLEST = 16
    }
}

@Composable
internal fun rememberBoardFriends(presence: Map<Int, List<PresenceMark>>, avatars: RosterAvatars): Map<Int, SquareFriends> {
    val urls = remember(presence) { Presence.pictureUrls(presence) }
    val pictures = HashMap<String, PuckPicture>()
    for (url in urls) key(url) {
        val image = avatars.bitmap(url)
        remember(image) { image?.let(::PuckPicture) }?.let { pictures[url] = it }
    }
    return remember(presence, pictures) {
        presence.mapValues { (_, marks) -> SquareFriends(marks, Presence.picture(marks, pictures)) }
    }
}
