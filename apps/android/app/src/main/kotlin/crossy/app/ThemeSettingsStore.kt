// The chosen theme (Settings, Colors; vectors/themes), stored on this device in the settings file
// the typing prefs use (NavigationSettingsStore.PREFS_NAME), behind the same backend port so the
// round trip runs pure on the JVM. The composition root holds one instance and builds the app's
// ground from it, so a choice repaints every screen in place, no relaunch. Light and dark stay the
// device's; there is no mode setting.

package crossy.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import crossy.design.Theme

class ThemeSettingsStore(private val backend: NavigationPrefsBackend) {
    /** The chosen theme. Stored as its id; an absent id, or one this build does not carry, is Studio. */
    var theme: Theme by mutableStateOf(Theme.byId(backend.getString(KEY_THEME, null)))
        private set

    fun updateTheme(value: Theme) {
        theme = value
        backend.putString(KEY_THEME, value.id)
    }

    companion object {
        const val KEY_THEME = "appearance.theme"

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
