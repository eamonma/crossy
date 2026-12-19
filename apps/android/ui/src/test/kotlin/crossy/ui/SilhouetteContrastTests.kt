package crossy.ui

import androidx.compose.ui.graphics.toArgb
import crossy.design.RGBColor
import crossy.design.Theme
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

// Mirrors apps/ios/Tests/CrossyUITests/SilhouetteContrastTests.swift. The room-card silhouette must
// read on both grounds (EXPERIENCE.md §3 Rooms: the pattern is the card's one strong object). It
// paints with its own tones, not the solving board's, so the dark ground can light the open squares
// without moving the board (ID-6: one identity, two grounds). Contrast is WCAG 2.x relative
// luminance; a terminal room's dim is composited over the card face in sRGB, the way a Compose
// layer alpha lands on screen.
//
// The card face is the one Android really paints, not the ground's cell: PuzzleCard is a Material3
// filled Card, whose container is the scheme's surfaceContainerHighest (FilledCardTokens).
// CrossyTheme sets that role from the theme's card face: Studio's is Crossy's grey (#33353D dark,
// #E4E3DE light; owner ruling 2026-12-19, in place of Material's lavender), every other theme its own. Reading it from the scheme
// CrossyTheme builds keeps this test on what is painted.
class SilhouetteContrastTests {
    /** The face both room cards fill with (PuzzleCard, FeaturedRoomCard). */
    private fun cardFace(ground: GridGround): RGBColor =
        RGBColor(crossyColorScheme(ground).surfaceContainerHighest.toArgb())

    @Test
    fun cardFaceIsTheMaterialFilledCardContainer_ID6() {
        // Pins what the floors below are measured against, so a theme change that moves the face
        // shows up here first.
        assertEquals(0x33353D, cardFace(GridGround.OBSERVATORY).rgb24)
        assertEquals(0xE4E3DE, cardFace(GridGround.STUDIO).rgb24)
    }

    @Test
    fun openSquaresStandOffBlocksAtLeast3To1_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            val tones = ground.silhouette
            assertTrue(contrast(tones.open, tones.block) >= 3.0, "$ground: open squares vs blocks")
        }
    }

    @Test
    fun everyThemeDressesItsCardsInItsOwnFace_ID6() {
        // A theme picks the paper, cards included: a room card on Crossy pink is not Studio's grey.
        for (ground in GridGround.entries) {
            if (ground.theme.id == Theme.studio.id) continue
            val studio = GridGround(Theme.studio, ground.isDark)
            assertNotEquals(cardFace(studio), cardFace(ground), "$ground: its own card face, not Studio's")
        }
    }

    @Test
    fun darkOpenSquaresStandOffTheCardFace_onEveryDarkGround_ID6() {
        // Studio's open squares are white paper framed by the lattice; that is the light look and it
        // stays. By night the open squares are the lit object, so they must separate from the card
        // they sit on, in every theme.
        for (ground in GridGround.entries.filter { it.isDark }) {
            assertTrue(
                contrast(ground.silhouette.open, cardFace(ground)) >= 3.0,
                "$ground: open squares vs card face",
            )
        }
    }

    @Test
    fun terminalSilhouetteIsQuieterButStillLegible_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            val tones = ground.silhouette
            assertTrue(tones.terminalOpacity < 1.0, "$ground: a done room dims")
            val face = cardFace(ground)
            val open = composite(tones.open, face, tones.terminalOpacity)
            val block = composite(tones.block, face, tones.terminalOpacity)
            assertTrue(contrast(open, block) >= 2.0, "$ground: a dimmed pattern must still read")
            assertTrue(
                contrast(open, block) < contrast(tones.open, tones.block),
                "$ground: a done room reads quieter than a live one",
            )
        }
    }

    @Test
    fun hairlinesStayTextureAgainstTheOpenSquares_onEveryGround_ID6() {
        // The lattice is a whisper over the open squares, never a second pattern.
        for (ground in GridGround.entries) {
            val tones = ground.silhouette
            assertTrue(contrast(tones.open, tones.line) <= 1.6, "$ground: grid line vs open square")
        }
    }

    @Test
    fun studioSilhouetteKeepsTodaysPaint_ID6() {
        // The light ground already passed (about 17:1); its silhouette stays pixel-identical to the
        // light board tones it used to borrow.
        val tones = GridGround.STUDIO.silhouette
        assertEquals(0xFFFFFF, tones.open.rgb24)
        assertEquals(0x1B1A17, tones.block.rgb24)
        assertEquals(0xD9D6CD, tones.line.rgb24)
        assertEquals(0.45, tones.terminalOpacity)
    }

    @Test
    fun observatorySilhouetteIsMoonlit_ID6() {
        // A cool moonlit tile on the void, not the warm bone that read sickly (apps/ios/DESIGN.md
        // §5). The web and iOS silhouettes carry the same values.
        val tones = GridGround.OBSERVATORY.silhouette
        assertEquals(0x9DA5B3, tones.open.rgb24)
        assertEquals(0x0A0910, tones.block.rgb24)
        assertEquals(0x878E9A, tones.line.rgb24)
        assertEquals(0.5, tones.terminalOpacity)
    }

    // WCAG 2.x

    private fun linear(component: Int): Double {
        val c = component / 255.0
        return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
    }

    private fun luminance(color: RGBColor): Double =
        0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)

    private fun contrast(a: RGBColor, b: RGBColor): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private fun composite(top: RGBColor, base: RGBColor, opacity: Double): RGBColor {
        fun mix(t: Int, b: Int) = (t * opacity + b * (1 - opacity)).roundToInt()
        return RGBColor(mix(top.red, base.red), mix(top.green, base.green), mix(top.blue, base.blue))
    }
}
