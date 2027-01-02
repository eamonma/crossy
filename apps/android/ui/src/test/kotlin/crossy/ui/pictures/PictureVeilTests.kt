package crossy.ui.pictures

import crossy.design.RGBColor
import crossy.ui.GridGround
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The veil over a picture, and what a square holds back of a drawing (PROTOCOL.md section 12, "Letters win"), held to
// every ground of the app's own, by day and by night.
class PictureVeilTests {
    private val dark = listOf(RGBColor(0x0C0C10), RGBColor(0x281E1E))
    private val colored = listOf(RGBColor(0xBE141E), RGBColor(0x14783C), RGBColor(0x1E3CC8), RGBColor(0xFAD228))
    private val bright = listOf(RGBColor(0xFFFFFF), RGBColor(0xFFF4C8))

    private fun veil(ground: GridGround, colors: List<RGBColor>) = PictureVeil.strength(colors, ground.board.cell, ground.tokens.ink)

    @Test
    fun aLetterKeeps4_5To1OverAnyPicture_onEveryGround_PROTOCOL12() {
        for (ground in GridGround.entries) for (colors in listOf(dark, colored, bright, dark + colored + bright)) {
            for (veil in listOf(veil(ground, colors), PictureVeil.FULL)) for (color in colors) {
                assertTrue(color.mixed(ground.board.cell, veil).contrast(ground.tokens.ink) >= 4.5, "$ground, ${color.hexString}, $veil")
            }
        }
    }

    @Test
    fun aBareSquare_aPaleTintByDay_andADimOneByNight_areNotVeiled() {
        assertEquals(0.0, veil(GridGround.STUDIO, emptyList()))
        assertEquals(0.0, veil(GridGround.STUDIO, listOf(GridGround.STUDIO.board.cell, RGBColor(0xE1F0E1))))
        assertEquals(0.0, veil(GridGround.OBSERVATORY, listOf(GridGround.OBSERVATORY.board.cell, RGBColor(0x281E22))))
    }

    @Test
    fun onePictureCanNeedAVeilByDayAndNoneByNight() {
        assertTrue(veil(GridGround.STUDIO, dark) > 0.3)
        assertEquals(0.0, veil(GridGround.OBSERVATORY, dark))
        assertTrue(veil(GridGround.OBSERVATORY, bright) > 0.3)
        assertEquals(0.0, veil(GridGround.STUDIO, bright))
    }

    @Test
    fun nearColorsAreCountedOnce_andOneThatIsHardlyThereNotAtAll_howeverBright() {
        assertEquals(2, PictureVeil.colors(listOf(0x0A0A0A, 0x0B0C0D, 0xC80A0A)).size)
        fun sky(stars: Int) = PictureVeil.colors(List(100) { if (it < stars) 0xFFFFFF else 0x141414 })
        assertEquals(listOf(RGBColor(0x141414)), sky(stars = 2))
        assertEquals(2, sky(stars = 3).size)
    }

    @Test
    fun onAnyColorALetterHas4_5To1_andWhilePeopleSolveTheColorIsATint_PROTOCOL12() {
        val colors = List(216) { RGBColor(it % 6 * 51, it / 6 % 6 * 51, it / 36 * 51) }
        for (ground in GridGround.entries) {
            val solving = SquareNeed(SquareNeed.What.SOLVING, ground)
            val letter = SquareNeed(SquareNeed.What.LETTER, ground)
            val (square, ink) = ground.board.cell to ground.tokens.ink
            for (color in colors) {
                assertTrue(color.mixed(square, letter.of(color)).contrast(ink) >= 4.5, "$ground, ${color.hexString}")
                val tint = color.mixed(square, solving.of(color))
                assertTrue(tint.contrast(ink) >= 4.5, "$ground, ${color.hexString}")
                assertTrue(SquareNeed.apart(tint, square) <= SquareNeed.QUIET, "$ground, ${color.hexString}")
            }
            assertEquals(0.0, solving.of(square), "$ground: a colour as quiet by itself is drawn as it is")
            assertTrue(SquareNeed.apart(ground.board.check, square) > 1.5 * SquareNeed.QUIET, "$ground: a wrong square says more than any of it")
        }
    }
}
