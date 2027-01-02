// A maker's pictures as a solved puzzle's ending (PROTOCOL.md section 12, "Showing an ending"), to pixels.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import android.graphics.Typeface
import crossy.design.RGBColor
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.DressedSample
import crossy.ui.pictures.NIGHT
import crossy.ui.pictures.Shot
import crossy.ui.pictures.artOf
import crossy.ui.pictures.flat
import crossy.ui.pictures.isNear
import crossy.ui.pictures.keep
import crossy.ui.pictures.saved
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PicturesEndingTests {
    private val ground = GridGround.STUDIO
    private val geometry = GridGeometry(rows = 3, cols = 3, blocks = setOf(4), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
    private val board = SolvedBoard(geometry, mapOf(0 to "C", 1 to "A"), closest = SQUARE)

    private fun sum(name: String) = name.repeat(64)
    private fun layer(name: String, over: Boolean = false, alt: String = "null", frame: String = """{"x":0,"y":0,"w":3,"h":3}""") =
        """{"picture":"${sum(name)}","alt":$alt,"over":$over,"frame":$frame}"""

    private fun open(vararg layers: String, files: Map<String, ByteArray>): EndingPiece? = runBlocking {
        val answer = EndingAnswer.of(Json.parseToJsonElement("""{"art":[${layers.joinToString()}]}"""))
        answer.open(board, EndingSource(ask = { null }, read = { files[it.take(1)] }, readFace = { Typeface.DEFAULT }))
    }

    private fun EndingPiece.colorAt(ms: Double, cell: Int = 4, isStill: Boolean = false): RGBColor {
        val pixels = Bitmap.createBitmap(3 * SQUARE, 3 * SQUARE, Bitmap.Config.ARGB_8888)
        Canvas(pixels).saved {
            scale(SQUARE / GridModule.UNIT, SQUARE / GridModule.UNIT)
            draw(this, EndingFrame(ms, isStill, RectF()))
        }
        return RGBColor(pixels.getPixel((cell % 3 * SQUARE) + SQUARE / 5, (cell / 3 * SQUARE) + SQUARE * 4 / 5))
    }

    /** Frames open in their own time, so this asks again until the one that is wanted stands. */
    private fun EndingPiece.standsAt(ms: Double, color: RGBColor) {
        val end = System.nanoTime() + 5_000_000_000
        while (!colorAt(ms).isNear(color) && System.nanoTime() < end) Thread.yield()
        assertTrue("$ms ms: ${colorAt(ms)}", colorAt(ms).isNear(color))
    }

    private val red = RGBColor(200, 40, 40)
    private val blue = RGBColor(40, 90, 160)
    private val film = gif(6, 6, GifFrame(0, 0, 6, 6, 20, color = 1), GifFrame(0, 0, 6, 6, 20, color = 2), GifFrame(0, 0, 6, 6, 20, color = 3))

    @Test
    fun aFilmPlaysOneRound_stopsOnItsLastFrame_andPlaysAgainFromTheFirst_PROTOCOL12() = runBlocking {
        val piece = open(layer("a"), files = mapOf("a" to film))!!
        assertEquals(600.0, piece.length, 0.0)
        repeat(2) {
            piece.ready(ground)
            assertTrue("the first is there as the play begins", piece.colorAt(0.0).isNear(red))
            piece.standsAt(210.0, blue)
            piece.standsAt(450.0, RGBColor(0))
            piece.standsAt(9_000.0, RGBColor(0))
        }
    }

    @Test
    fun withLessMotionItIsItsLastFrameAlone_PROTOCOL12() = runBlocking {
        val piece = open(layer("a"), files = mapOf("a" to film))!!
        piece.readyStill(ground)
        assertTrue(piece.colorAt(0.0, isStill = true).isNear(RGBColor(0)))
    }

    /** By day a letter cannot be read on a dark picture, so the open squares hold it back, and the black ones do not. */
    @Test
    fun aLetterKeepsItsContrast_PROTOCOL12() = runBlocking {
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) for (color in listOf(NIGHT, RGBColor(0xFFF4C8))) {
            val piece = open(layer("a"), files = mapOf("a" to flat(color)))!!
            piece.ready(ground)
            assertTrue("$ground ${color.hexString}", piece.colorAt(0.0, cell = 0).contrast(ground.tokens.ink) >= 4.45)
            assertTrue(piece.colorAt(0.0, cell = 4).isNear(color))
        }
    }

    @Test
    fun onePictureLiesUnderTheLetters_andAnotherOverThem_PROTOCOL12() = runBlocking {
        val piece = open(layer("a"), layer("b", over = true, frame = """{"x":0,"y":0,"w":1,"h":1}"""), files = mapOf("a" to flat(red), "b" to flat(blue)))!!
        piece.ready(ground)
        assertTrue(piece.colorAt(0.0, cell = 0).isNear(blue))
        assertTrue(piece.colorAt(0.0, cell = 4).isNear(red))
    }

    @Test
    fun oneThatDoesNotComeIsNotThere_andWithNoneThereIsNoEnding_PROTOCOL12() {
        val one = open(layer("a", alt = "\"A whale\""), layer("b"), files = mapOf("b" to flat(red)))!!
        assertEquals(listOf<String?>(null), one.words)
        assertNull(open(layer("a"), files = emptyMap()))
        assertNull("a kind the server never keeps", open(layer("a"), files = mapOf("a" to "<svg></svg>".toByteArray())))
    }

    /** A round over fifteen seconds is cut there, with a fade to the last frame. */
    @Test
    fun aLongFilmIsCut_andFadesToItsLastFrame_PROTOCOL12() = runBlocking {
        val long = gif(6, 6, GifFrame(0, 0, 6, 6, 2_000, color = 1), GifFrame(0, 0, 6, 6, 1_000, color = 2))
        val piece = open(layer("a"), files = mapOf("a" to long))!!
        assertEquals(15_600.0, piece.length, 0.0)
        piece.ready(ground)
        assertTrue(piece.colorAt(14_999.0).isNear(red))
        assertTrue(piece.colorAt(15_300.0).let { !it.isNear(red) && !it.isNear(blue) })
        assertTrue(piece.colorAt(15_600.0).isNear(blue))
    }

    /** A whole file, as a maker's comes: dusk on the board, and the moon that comes up over it. */
    @Test
    fun aMakersFilmPlaysOverTheBoardThatWasSolvedOn_PROTOCOL12() = runBlocking {
        val sample = DressedSample.moonrise
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) {
            val art = artOf(sample.geometry, sample.layers, ground, DressedSample::picture)!!
            val solved = SolvedBoard(sample.geometry, sample.letters, closest = 72) { art }
            val piece = EndingAnswer.of(sample.ending).open(solved, EndingSource(ask = { null }, read = DressedSample::picture, readFace = { Typeface.DEFAULT }))!!
            assertEquals(2_400.0, piece.length, 0.0)
            assertEquals(listOf("The moon comes up over the hills"), piece.words)
            piece.readyStill(ground)
            val pixels = Bitmap.createBitmap(15 * 72, 15 * 72, Bitmap.Config.ARGB_8888)
            Canvas(pixels).saved {
                scale(72 / GridModule.UNIT, 72 / GridModule.UNIT)
                piece.draw(this, EndingFrame(0.0, isStill = true, RectF()))
            }
            val shot = Shot(pixels, density = 1f).also { it.keep("ending-moonrise-$ground") }
            for (cell in sample.letters.keys) assertTrue("$ground, $cell", shot.at(cell, 15, 0.14f, 0.6f).contrast(ground.tokens.ink) >= 4.4)
        }
    }

    // MARK: Frames laid one on the other

    private fun laid(vararg frames: GifFrame): String {
        val last = PictureReel(Film.of(gif(3, 1, *frames))!!, points = 3).run()!!
        return (0 until 3).joinToString("") { x ->
            val pixel = last.getPixel(x, 0)
            if (pixel ushr 24 == 0) "." else mapOf(red to "r", blue to "b", RGBColor(0) to "k").entries.first { it.key.isNear(RGBColor(pixel)) }.value
        }
    }

    @Test
    fun aFramesPlaceIsKept_cleared_orGivenBack_beforeTheNext() {
        val (first, next) = GifFrame(0, 0, 3, 1, 5, color = 1) to GifFrame(2, 0, 1, 1, 5, color = 3)
        assertEquals("rbk", laid(first, GifFrame(1, 0, 1, 1, 5, color = 2), next))
        assertEquals("r.k", laid(first, GifFrame(1, 0, 1, 1, 5, dispose = 2, color = 2), next))
        assertEquals("rrk", laid(first, GifFrame(1, 0, 1, 1, 5, dispose = 3, color = 2), next))
        assertEquals("clear parts let it through", "rrr", laid(first, GifFrame(0, 0, 3, 1, 5, clear = 2, color = 2)))
    }

    private companion object {
        const val SQUARE = 30
    }
}
