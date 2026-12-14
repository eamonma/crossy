// Text that names no colour (the Join, New game, code entry and name onboarding headings) takes
// CrossyTheme's default content colour. The shell draws on the window ground with no Surface, so
// without one the default stays Compose's black and vanishes on the Observatory ground. The theme
// sets it to the ground's on-background ink; this pins that, and that it reads.

package crossy.ui

import androidx.compose.ui.graphics.toArgb
import crossy.design.RGBColor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class ThemeContentColorTests {

    @Test
    fun `unstyled text takes the ground's on-background ink on every ground`() {
        for (ground in GridGround.entries) {
            assertEquals(crossyColorScheme(ground).onBackground, crossyContentColor(ground), "$ground")
        }
    }

    @Test
    fun `unstyled text reads against every ground at AA contrast`() {
        for (ground in GridGround.entries) {
            val scheme = crossyColorScheme(ground)
            val ratio = contrast(
                RGBColor(crossyContentColor(ground).toArgb()),
                RGBColor(scheme.background.toArgb()),
            )
            assertTrue(ratio >= 4.5, "$ground: default text against the ground is $ratio:1")
        }
    }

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
}
