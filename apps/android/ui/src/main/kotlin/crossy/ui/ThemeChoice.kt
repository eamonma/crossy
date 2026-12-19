// The chosen theme (Settings, Colors; vectors/themes), held once at the composition root and read
// everywhere through one helper. The device's light or dark setting still picks the mode; the theme
// picks the paper both modes are drawn on. No screen branches on a theme: each asks [currentGround]
// for its ground and paints from its tokens.

package crossy.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import crossy.design.Theme
import crossy.ui.copy.CopyRuntime

/** The theme the person chose, provided by [CrossyTheme] from the ground the root hands it. Studio
 *  where nothing provides one (a preview, a harness). */
val LocalCrossyTheme = compositionLocalOf { Theme.studio }

/** [theme] in the device's mode: what the root builds its ground from. */
@Composable
@ReadOnlyComposable
fun groundFor(theme: Theme): GridGround = GridGround(theme, isSystemInDarkTheme())

/** The ground every screen draws on: the chosen theme in the device's mode. */
@Composable
@ReadOnlyComposable
fun currentGround(): GridGround = groundFor(LocalCrossyTheme.current)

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
