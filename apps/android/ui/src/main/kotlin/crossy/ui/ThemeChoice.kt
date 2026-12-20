// The person's colours (Settings, Colours; vectors/themes; design/settings/UX.md "Appearance"): the
// Appearance mode (System, Light or Dark), a theme for the day and one for the night, and whether
// this device has unlocked the hidden themes. Held once at the composition root and read everywhere
// through one helper. No screen branches on a theme or a mode: each asks [currentGround] for its
// ground and paints from its tokens.

package crossy.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import crossy.design.Theme
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyRuntime

/** Light or dark: System (the default) follows the device live; Light and Dark hold. [id] is what
 *  the device stores. Only the app follows it: widgets and notifications keep the system's mode. */
enum class AppearanceMode(val id: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark"),
    ;

    /** Whether the app paints dark, given whether the device is dark now. */
    fun isDark(systemDark: Boolean): Boolean = when (this) {
        SYSTEM -> systemDark
        LIGHT -> false
        DARK -> true
    }

    /** The option's name in the reader's language. */
    val displayName: String
        get() = when (this) {
            SYSTEM -> Copy.settings.appearance.system
            LIGHT -> Copy.settings.appearance.light
            DARK -> Copy.settings.appearance.dark
        }

    companion object {
        /** A stored id; anything else (nothing stored, a later build's value) is System. */
        fun byId(id: String?): AppearanceMode = entries.firstOrNull { it.id == id } ?: SYSTEM
    }
}

/** Everything the colours settings hold. [day] offers light and [night] offers dark (the store
 *  resolves through Theme.forMode, so a night-only theme never lands in [day]). */
data class ThemeChoice(
    val mode: AppearanceMode = AppearanceMode.SYSTEM,
    val day: Theme = Theme.studio,
    val night: Theme = Theme.studio,
    val unlocked: Boolean = false,
) {
    /** The theme a mode paints with. */
    fun theme(isDark: Boolean): Theme = if (isDark) night else day

    /** The ground the app paints, given whether the device is dark now. */
    fun ground(systemDark: Boolean): GridGround {
        val dark = mode.isDark(systemDark)
        return GridGround(theme(dark), dark)
    }
}

/** What the Colours page reads and writes: the root's store. Every write applies at once. */
interface ColoursControl {
    val choice: ThemeChoice
    fun setMode(mode: AppearanceMode)
    fun setTheme(isDark: Boolean, theme: Theme)
    fun setUnlocked(unlocked: Boolean)
}

/** The theme painting now, provided by [CrossyTheme] from the ground the root hands it. Studio
 *  where nothing provides one (a preview, a harness). */
val LocalCrossyTheme = compositionLocalOf { Theme.studio }

/** The ground painting now, provided by [CrossyTheme]; null where nothing provides one. */
val LocalCrossyGround = compositionLocalOf<GridGround?> { null }

/** [choice] in the device's mode: what the root builds its ground from. */
@Composable
@ReadOnlyComposable
fun groundFor(choice: ThemeChoice): GridGround = choice.ground(isSystemInDarkTheme())

/** The ground every screen draws on: the root's, or outside one, the provided theme in the device's
 *  mode (Studio where the theme does not offer it). */
@Composable
@ReadOnlyComposable
fun currentGround(): GridGround {
    LocalCrossyGround.current?.let { return it }
    val dark = isSystemInDarkTheme()
    val theme = LocalCrossyTheme.current
    return GridGround(if (theme.offers(dark)) theme else Theme.studio, dark)
}

/** The theme's name in the reader's language: the string its copy key generated. Found by the
 *  generator's resource name (packages/copy `snake`), so a new theme is one Theme.all entry and one
 *  copy message, nothing here. The app does not minify; if it ever does, keep R.string's fields. */
val Theme.displayName: String
    get() = CopyRuntime.string(crossy.ui.R.string::class.java.getField(resourceName(nameKey)).getInt(null))

/** packages/copy's `snake`: dots and capitals become underscores, ASCII only (INV-1). */
internal fun resourceName(copyKey: String): String = buildString {
    for (c in copyKey) {
        when (c) {
            '.' -> append('_')
            in 'A'..'Z' -> append('_').append((c.code + 32).toChar())
            else -> append(c)
        }
    }
}

/** A theme's row in one mode's picker on the Colours page, for tests and evidence runs: never read
 *  or heard. */
internal fun themeRowTag(isDark: Boolean, theme: Theme): String =
    "colours." + (if (isDark) "night" else "day") + "." + theme.id
