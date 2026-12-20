// The person's colours (Settings, Colours; vectors/themes): Appearance's mode, the day theme, the
// night theme and whether this device has unlocked the hidden themes, stored on this device in the
// settings file the typing prefs use (NavigationSettingsStore.PREFS_NAME), behind the same backend
// port so the round trip runs pure on the JVM. The composition root holds one instance and builds the
// app's ground from it, so every write repaints every screen in place, no relaunch. Only the app
// follows the mode: widgets and notifications keep the system's.

package crossy.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import crossy.design.Theme
import crossy.ui.AppearanceMode
import crossy.ui.ColoursControl
import crossy.ui.ThemeChoice

class ThemeSettingsStore(private val backend: NavigationPrefsBackend) : ColoursControl {
    /** What is stored. Each theme id resolves for its own mode (Theme.forMode): an absent or unknown
     *  id, or one for a mode the theme does not offer, is Studio. Day and night fall back to the one
     *  theme a device chose before they were split. */
    override var choice: ThemeChoice by mutableStateOf(read())
        private set

    private fun read(): ThemeChoice {
        val single = backend.getString(KEY_THEME, null)
        return ThemeChoice(
            mode = AppearanceMode.byId(backend.getString(KEY_MODE, null)),
            day = Theme.forMode(backend.getString(KEY_DAY, null) ?: single, isDark = false),
            night = Theme.forMode(backend.getString(KEY_NIGHT, null) ?: single, isDark = true),
            unlocked = backend.getBoolean(KEY_UNLOCKED, false),
        )
    }

    override fun setMode(mode: AppearanceMode) {
        choice = choice.copy(mode = mode)
        backend.putString(KEY_MODE, mode.id)
    }

    override fun setTheme(isDark: Boolean, theme: Theme) {
        require(theme.offers(isDark)) { "${theme.id} offers no ${if (isDark) "dark" else "light"} look" }
        choice = if (isDark) choice.copy(night = theme) else choice.copy(day = theme)
        backend.putString(if (isDark) KEY_NIGHT else KEY_DAY, theme.id)
    }

    override fun setUnlocked(unlocked: Boolean) {
        choice = choice.copy(unlocked = unlocked)
        backend.putBoolean(KEY_UNLOCKED, unlocked)
    }

    companion object {
        /** The one theme a device chose before day and night were split. Read, never written. */
        const val KEY_THEME = "appearance.theme"
        const val KEY_MODE = "appearance.mode"
        const val KEY_DAY = "appearance.theme.day"
        const val KEY_NIGHT = "appearance.theme.night"
        const val KEY_UNLOCKED = "appearance.themesUnlocked"

        /** The settings file the typing prefs already live in. */
        const val PREFS_NAME = NavigationSettingsStore.PREFS_NAME
    }
}

/** One store over the app's settings file, remembered per composition. The root's instance is the
 *  one Settings writes through; a debug lab reads its own on launch. */
@Composable
fun rememberThemeSettingsStore(): ThemeSettingsStore {
    val context: Context = LocalContext.current
    return remember {
        ThemeSettingsStore(
            SharedPrefsNavigationBackend(context.getSharedPreferences(ThemeSettingsStore.PREFS_NAME, Context.MODE_PRIVATE)),
        )
    }
}
