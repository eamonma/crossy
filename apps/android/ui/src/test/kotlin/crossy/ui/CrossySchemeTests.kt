package crossy.ui

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import crossy.design.RGBColor
import crossy.design.Theme
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The tab bar, menus, sheets and dialogs take their paper from roles that Material fills with its own
// lavender when a theme names none (ID-8: the only colour here is the roster's).

class CrossySchemeTests {
    @Test
    fun `no surface keeps the framework's own colour in any theme, ID-8`() {
        val roles: List<Pair<String, (ColorScheme) -> Any>> = listOf(
            "low" to { it.surfaceContainerLow }, "container" to { it.surfaceContainer }, "high" to { it.surfaceContainerHigh },
            "highest" to { it.surfaceContainerHighest }, "outlineVariant" to { it.outlineVariant },
            "secondaryContainer" to { it.secondaryContainer }, "onSecondaryContainer" to { it.onSecondaryContainer },
        )
        for (isDark in listOf(false, true)) {
            val framework = if (isDark) darkColorScheme() else lightColorScheme()
            for (theme in Theme.all.filter { it.offers(isDark) }) {
                val ours = crossyColorScheme(GridGround(theme, isDark))
                for ((name, role) in roles) assertNotEquals(role(framework), role(ours), "$theme $name")
            }
        }
    }

    // The chosen half of a segmented control: Clues or Analysis at a finish, a size, a level.
    @Test
    fun `what is chosen stands out from what is not, and its words read on it, ID-8`() {
        for (isDark in listOf(false, true)) for (theme in Theme.all.filter { it.offers(isDark) }) {
            val scheme = crossyColorScheme(GridGround(theme, isDark))
            val chosen = scheme.secondaryContainer.rgb()
            val words = scheme.onSecondaryContainer.rgb().contrast(chosen)
            assertTrue(words >= 4.5, "$theme dark $isDark: words at $words")
            for ((name, paper) in listOf("cell" to scheme.surface, "page" to scheme.background, "sheet" to scheme.surfaceContainerLow)) {
                val step = chosen.contrast(paper.rgb())
                assertTrue(step >= 1.25, "$theme dark $isDark: chosen against the $name at $step")
            }
        }
    }

    private fun Color.rgb(): RGBColor = toArgb().let { RGBColor(it shr 16 and 0xFF, it shr 8 and 0xFF, it and 0xFF) }
}
