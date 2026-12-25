// The posters' colours, pictures and jokes. The pictures are the web's own files (assets/slop), read when a
// screen of Slop's comes up and never before.

package crossy.ui.slop

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal object SlopColors {
    val gold0 = Color(0xfffffbe0)
    val gold1 = Color(0xffffe45c)
    val gold2 = Color(0xfff6a90f)
    val gold3 = Color(0xffa65402)
    val ox = Color(0xff4a0509)
    val red = Color(0xffb3122e)

    /** The wall a poster hangs on. */
    fun wall(isDark: Boolean) = if (isDark) wallDark else Color(0xff6b0e2a)
    val wallDark = Color(0xff41081a)
    val engraved = Color(0xff331a03)
    val paper = Color(0xfffcf6e6)
}

internal object SlopArt {
    private val kept = object : LruCache<String, ImageBitmap>(12) {}

    /** A picture, or null until it has been read. */
    @Composable
    fun picture(name: String): ImageBitmap? {
        val assets = LocalContext.current.applicationContext.assets
        val read by produceState(kept.get(name), name) {
            value = kept.get(name) ?: withContext(Dispatchers.IO) {
                assets.open("slop/$name.webp").use(BitmapFactory::decodeStream)?.asImageBitmap()
            }?.also { kept.put(name, it) }
        }
        return read
    }
}

/** The web's own jokes (apps/web/src/slop/looks), word for word. They are pictures and not copy: hidden from a
 *  screen reader, and never the only word on anything, so they are not in the catalog. A bar is a new row. */
internal object SlopDecks {
    /** Under a promise, and over the words. */
    const val ABOUT = "for one crossword about"
    val promises = listOf(
        "We will|harness|the sun", "We will|borrow|a sea", "We will|empty|the libraries", "We will|drill|for nouns",
        "We will|bribe|the alphabet", "We will|employ|an octopus", "We will|sharpen|a forest", "We will|swear in|a shrimp",
    )
}
