package crossy.ui

import androidx.compose.ui.graphics.toArgb
import crossy.design.RGBColor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The loading blocks' paint (docs/design/loading.md, "blank paper"): the ground's own ink laid thin
// over whatever surface the block sits on, so the block reads as paper waiting for ink on both
// grounds and every surface, never a separate gray. Measured where the blocks really land: the room
// and library cards (the M3 filled Card container CrossyTheme leaves at the baseline) and the
// Settings groups (the ground's cell). WCAG 2.x contrast; the coat composites in sRGB, the way an
// alpha lands on screen.

class SkeletonToneTests {
    private fun cardFace(ground: GridGround): RGBColor =
        RGBColor(crossyColorScheme(ground).surfaceContainerHighest.toArgb())

    private fun surfaces(ground: GridGround): List<Pair<String, RGBColor>> =
        listOf("card" to cardFace(ground), "settings group" to ground.tokens.cell)

    private fun coat(surface: RGBColor, ground: GridGround, alpha: Float): RGBColor =
        surface.mixed(ground.tokens.ink, alpha.toDouble())

    @Test
    fun theBlockIsTheGroundsInk_ID6() {
        for (ground in GridGround.entries) {
            val block = SkeletonTone.block(ground)
            assertEquals(ground.tokens.ink.argb, block.copy(alpha = 1f).toArgb(), "$ground: the block is ink, laid thin")
            assertTrue(block.alpha < 0.2f, "$ground: a coat, not a fill")
        }
    }

    @Test
    fun theBlockReadsButStaysQuiet_onEverySurface_ID6() {
        for (ground in GridGround.entries) {
            for ((name, surface) in surfaces(ground)) {
                val ratio = coat(surface, ground, SkeletonTone.block(ground).alpha).contrast(surface)
                assertTrue(ratio >= 1.08, "$ground $name: a block must read against its paper ($ratio)")
                assertTrue(ratio <= 1.45, "$ground $name: a block must stay quieter than any text ($ratio)")
            }
        }
    }

    @Test
    fun theSheenLiftsTheBlockWithoutShouting_onEverySurface_ID6() {
        for (ground in GridGround.entries) {
            for ((name, surface) in surfaces(ground)) {
                val block = coat(surface, ground, SkeletonTone.block(ground).alpha)
                val peak = coat(surface, ground, SkeletonTone.sheen(ground).alpha)
                assertTrue(peak.contrast(surface) > block.contrast(surface), "$ground $name: the sheen is visible")
                assertTrue(peak.contrast(block) <= 1.15, "$ground $name: the sheen is a glint, not a flash")
            }
        }
    }
}
