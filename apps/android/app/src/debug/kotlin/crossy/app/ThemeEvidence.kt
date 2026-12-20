// Debug builds only: set the colours from a lab's launch line before it paints, for review
// screenshots. `--es mode light|dark|system`, `--es day <id>`, `--es night <id>`, `--ez unlocked
// true|false`. Writes through ThemeSettingsStore, so the values land where the app reads them.

package crossy.app

import android.content.Context
import android.content.Intent
import crossy.design.Theme
import crossy.ui.AppearanceMode

object ThemeEvidence {
    fun apply(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences(ThemeSettingsStore.PREFS_NAME, Context.MODE_PRIVATE)
        val store = ThemeSettingsStore(SharedPrefsNavigationBackend(prefs))
        intent.getStringExtra("mode")?.let { store.setMode(AppearanceMode.byId(it)) }
        intent.getStringExtra("day")?.let { store.setTheme(isDark = false, theme = Theme.forMode(it, isDark = false)) }
        intent.getStringExtra("night")?.let { store.setTheme(isDark = true, theme = Theme.forMode(it, isDark = true)) }
        if (intent.hasExtra("unlocked")) store.setUnlocked(intent.getBooleanExtra("unlocked", false))
    }
}
