// A room's pictures, from the puzzle's layers to what the board draws (PROTOCOL.md section 12, "A picture on the board").

package crossy.ui.pictures

import android.graphics.Bitmap
import crossy.boards.ArtFrame
import crossy.boards.ArtLayer
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BoardPicturesTests {
    private val geometry = GridGeometry(rows = 5, cols = 5, blocks = setOf(0, 24), circles = emptySet(), shadedCircles = emptySet(), numbers = mapOf(1 to 1))
    private val asked = mutableListOf<String>()
    private val files = mutableMapOf<String, ByteArray>()

    @Before
    fun setUp() = EnglishCopy.install()

    private fun layer(name: String, alt: String? = null, frame: ArtFrame = ArtFrame(0.0, 0.0, 5.0, 5.0)) = ArtLayer.Picture(name.repeat(64), alt, frame)

    private fun pictures(vararg layers: ArtLayer) = BoardPictures(geometry, layers.toList(), read = { hash ->
        asked += hash.take(1)
        files[hash.take(1)]
    })

    private fun BoardPictures.ready(ground: GridGround = GridGround.STUDIO, isPlain: Boolean = false) = runBlocking { prepare(ground, isPlain, closest = 216) }

    @Test
    fun theBoardHasThemOnceTheyHaveCome_andIsPlainUntilThen_PROTOCOL12() {
        files["a"] = flat(RED)
        val made = pictures(layer("a"))
        assertNull(made.art(GridGround.STUDIO))
        made.ready()
        assertNotNull(made.art(GridGround.STUDIO))
        assertNull("the colours of day are never under the letters of night", made.art(GridGround.OBSERVATORY))
    }

    @Test
    fun oneThatDoesNotComeOrWillNotOpenIsLeftOut_andTheOthersAreNot_PROTOCOL12() {
        files["b"] = "no picture".encodeToByteArray()
        files["c"] = flat(RED)
        // A kind the server never keeps.
        files["d"] = flat(RED, Bitmap.CompressFormat.JPEG)
        val made = pictures(layer("a"), layer("b"), layer("c"), layer("d"))
        made.ready()
        assertNotNull(made.art(GridGround.STUDIO))
        for (none in listOf("a", "b", "d")) {
            val alone = pictures(layer(none))
            alone.ready()
            assertNull("the plain grid, and no mark", alone.art(GridGround.STUDIO))
        }
    }

    @Test
    fun aPictureIsReadOnce_forEveryGround() {
        files["a"] = flat(RED)
        val made = pictures(layer("a"))
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY, GridGround.STUDIO)) {
            made.ready(ground)
            assertNotNull(made.art(ground))
        }
        assertEquals(listOf("a"), asked)
    }

    @Test
    fun plainGridAsksForNothing_andLetsGoOfWhatItHad_PROTOCOL12() {
        files["a"] = flat(RED)
        val made = pictures(layer("a"))
        made.ready(isPlain = true)
        assertEquals(emptyList<String>(), asked)
        assertTrue("the switch and the words stay", made.isDressed)
        made.ready()
        assertNotNull(made.art(GridGround.STUDIO))
        made.ready(isPlain = true)
        assertNull(made.art(GridGround.STUDIO))
    }

    @Test
    fun aPictureHoldsNoMorePixelsThanTheClosestZoomShows_andNoneItNeverHad() {
        val large = flat(RED, side = 1_600)
        fun opened(w: Double, h: Double) = PictureFile.open(large, ArtFrame(0.0, 0.0, w, h), points = 216)!!.let { it.width to it.height }
        assertEquals(1_080 to 1_080, opened(5.0, 5.0))
        assertEquals(1_600 to 1_600, opened(15.0, 15.0))
        assertEquals("a long one keeps what its longer side asks for", 1_600 to 1_600, opened(5.0, 10.0))
    }

    @Test
    fun theMakersWordsAreSaid_orThatThereAreNone_eachOnce_PROTOCOL12() {
        assertNull(pictures().words)
        assertFalse(pictures().isDressed)
        assertEquals("A moon over a lake.", pictures(layer("a", alt = "A moon over a lake.")).words)
        assertEquals(Copy.solve.grid.picture, pictures(layer("a"), layer("b")).words)
        assertEquals("A moon. Stars.", pictures(layer("a", alt = "A moon."), layer("b", alt = "Stars.")).words)
    }
}
