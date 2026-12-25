package crossy.ui

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import crossy.design.Theme
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test

// The tab bar, menus, sheets and dialogs take their paper from roles that Material fills with its own
// lavender when a theme names none (ID-8: the only colour here is the roster's).

class CrossySchemeTests {
    @Test
    fun `no surface keeps the framework's own colour in any theme, ID-8`() {
        val roles: List<Pair<String, (ColorScheme) -> Any>> = listOf(
            "low" to { it.surfaceContainerLow }, "container" to { it.surfaceContainer }, "high" to { it.surfaceContainerHigh },
            "highest" to { it.surfaceContainerHighest }, "outlineVariant" to { it.outlineVariant },
        )
        for (isDark in listOf(false, true)) {
            val framework = if (isDark) darkColorScheme() else lightColorScheme()
            for (theme in Theme.all.filter { it.offers(isDark) }) {
                val ours = crossyColorScheme(GridGround(theme, isDark))
                for ((name, role) in roles) assertNotEquals(role(framework), role(ours), "$theme $name")
            }
        }
    }
}
