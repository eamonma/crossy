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
import crossy.slop.SlopDeal
import crossy.slop.SlopScene
import crossy.slop.SlopSuit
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

    /** A joke for each step. */
    private val boasts: Map<SlopSuit, List<String>> = mapOf(
        SlopSuit.AHEAD to listOf("We rented|the queue", "We built|a stadium|to wait in", "We tamed|the line", "We woke|the brass band",
            "We velvet|roped|a motorway", "We hired|an orchestra", "We painted|the ceiling", "We ironed|the flags"),
        SlopSuit.FINDING to listOf("We harnessed|the sun", "We borrowed|a sea", "We emptied|the libraries", "We asked|the moon",
            "We drilled|for nouns", "We bribed|the alphabet", "We launched|a dictionary", "We asked|every pig", "We bought|the letter Q"),
        SlopSuit.PLACING to listOf("Hired|a raccoon", "Moved|a mountain|left a bit", "Rented|nine cranes", "Bent|some steel", "Asked|the sculptors",
            "Invented|the corner", "Flew in|a square", "Woke|the giants", "Paid for|the marble"),
        SlopSuit.WRITING to listOf("Employed|an octopus", "Sharpened|a forest", "Wore out|a poet", "Rented|the muses", "Melted nine|typewriters",
            "Gave a pig|a pencil", "Taught|the sea|to spell", "Interviewed|a comma", "Knighted|a pun"),
        SlopSuit.CHECKING to listOf("Swore in|a shrimp", "Seated|the jury", "Arrested|a lobster", "Weighed|every comma", "Woke|the judge",
            "Hired|the swordfish", "Ironed|the wig", "Audited|the ocean", "Bought|a bigger|gavel"),
        SlopSuit.QUIET to listOf("Fed|the sun", "Polished|the gold", "Oiled|the cranes", "Held|for applause", "Dusted|the pig", "Watered|the marble",
            "Tuned|the trumpets", "Buttered|the corn"),
        SlopSuit.READY to listOf("Behold", "You may|now solve", "Worth|every pig", "Unveil|the grid", "Release|the doves", "Roll out|the carpet",
            "Ring|the bells", "Sound|the ham"),
        SlopSuit.OVER to listOf("Never mind", "Send back|the sun", "We are|so sorry", "Tell|the octopus", "Lower|the flags", "Release|the raccoon",
            "Cover|the statues", "Shred|the plans"),
    )
    /** The picture that goes with it. */
    private val shots: Map<SlopSuit, List<String>> = mapOf(
        SlopSuit.AHEAD to listOf("jury", "king", "cart", "lobster", "marlin", "shuttle", "singer", "fork", "muse"),
        SlopSuit.FINDING to listOf("sun", "muse", "lawyer", "cherub", "marlin", "singer", "king", "lid", "octopus"),
        SlopSuit.PLACING to listOf("strongman", "shuttle", "fountain", "lid", "judge", "lobster", "fork", "king", "sun"),
        SlopSuit.WRITING to listOf("octopus", "cherub", "muse", "singer", "books", "astronaut", "marlin", "lawyer", "fork"),
        SlopSuit.CHECKING to listOf("judge", "jury", "lobster", "marlin", "lawyer", "books", "king", "fork", "cherub"),
        SlopSuit.QUIET to listOf("sun", "fountain", "muse", "books", "cart", "fork", "king", "octopus"),
        SlopSuit.READY to listOf("sun", "astronaut", "strongman", "singer", "fountain", "jury", "king", "octopus"),
        SlopSuit.OVER to listOf("lobster", "cart", "books", "lid", "shuttle", "jury", "muse", "fork"),
    )

    /** The boast of a scene, a row to a string. */
    fun boast(scene: SlopScene, seed: UInt): List<String> = SlopDeal.card(boasts.getValue(scene.suit), seed, scene.n).split('|')
    fun picture(scene: SlopScene, seed: UInt): String = SlopDeal.card(shots.getValue(scene.suit), seed, scene.n)
}
