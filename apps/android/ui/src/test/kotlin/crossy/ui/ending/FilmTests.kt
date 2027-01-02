package crossy.ui.ending

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// Taking a moving picture apart: each frame a whole file, where it lies, how long it stands and what becomes of it. The
// twin of apps/web/src/art/ending/film.test.ts.
class FilmTests {
    /** A frame, but for its file. */
    private fun Film.laid() = frames.map { "${it.x},${it.y} ${it.w}x${it.h} ${it.ms} ${if (it.replaces) "replaces " else ""}${it.then}" }

    @Test
    fun aGifsFrames_whereEachLies_howLongItStands_andWhatBecomesOfIt() {
        val film = Film.of(gif(8, 6, GifFrame(0, 0, 8, 6, 20), GifFrame(2, 1, 3, 2, 5, dispose = 2), GifFrame(4, 4, 1, 1, 7, dispose = 3, clear = 1)))!!
        assertEquals(listOf(8, 6, 320), listOf(film.w, film.h, film.length))
        assertEquals(listOf("0,0 8x6 200 STAYS", "2,1 3x2 50 CLEARS", "4,4 1x1 70 GOES_BACK"), film.laid())
        assertEquals(listOf(0, 0, 1, 2, 2), listOf(0.0, 199.9, 200.0, 250.0, 9_000.0).map(film::frameAt))
    }

    @Test
    fun eachFrameIsAPictureOfItsOwn_withTheSameColoursAndCodes() {
        val film = Film.of(gif(8, 6, GifFrame(0, 0, 8, 6, 20), GifFrame(2, 1, 3, 2, 5, clear = 2)))!!
        assertArrayEquals(gif(3, 2, GifFrame(0, 0, 3, 2, 0, clear = 2), repeats = false), film.frames[1].file)
        assertEquals(0, Film.of(film.frames[1].file)!!.length, "read again, it is one still picture")
    }

    @Test
    fun aFrameSaidToStandForNoTimeStandsATenthOfASecond_asInEveryBrowser() {
        val film = Film.of(gif(2, 2, GifFrame(0, 0, 2, 2, 0), GifFrame(0, 0, 2, 2, 1), GifFrame(0, 0, 2, 2, 2)))!!
        assertEquals(listOf(100, 100, 20), film.frames.map { it.ms })
    }

    @Test
    fun aWebpsFramesAreWrappedAsWholeFiles_inThePicturesOwnPixels() {
        val film = Film.of(
            webp(
                40, 30, WebpFrame(0, 0, 40, 30, 80, "VP8L"), WebpFrame(6, 4, 10, 8, 120, "VP8 ", isClear = true),
                WebpFrame(0, 0, 2, 2, 5, "VP8 ", flags = 3),
            ),
        )!!
        assertEquals(listOf(40, 30, 300), listOf(film.w, film.h, film.length))
        assertEquals(listOf("0,0 40x30 80 STAYS", "6,4 10x8 120 STAYS", "0,0 2x2 100 replaces CLEARS"), film.laid())
        assertArrayEquals(stillWebp("VP8L"), film.frames[0].file)
        assertArrayEquals(stillWebp("VP8 ", clear = 10 to 8), film.frames[1].file)
    }

    @Test
    fun whatDoesNotMoveHasNoLength() {
        assertEquals(0, Film.of(gif(2, 2, GifFrame(0, 0, 2, 2, 50)))!!.length)
        val still = stillWebp("VP8L")
        assertArrayEquals(still, Film.of(still)!!.frames.single().file)
        assertEquals(0, Film.of(byteArrayOf(0x89.toByte()) + "PNG".toByteArray())!!.length)
    }

    @Test
    fun cutShortAnywhere_orSomethingElse_itIsNone_andNothingIsThrown() {
        val wholes = listOf(
            gif(4, 4, GifFrame(0, 0, 4, 4, 9), GifFrame(1, 1, 2, 2, 9)), webp(4, 4, WebpFrame(0, 0, 4, 4, 80, "VP8L")),
        )
        for (whole in wholes) for (end in whole.indices) assertNull(Film.of(whole.copyOf(end)), "$end of ${whole.size}")
        assertNull(Film.of("<svg></svg>".toByteArray()))
    }
}
