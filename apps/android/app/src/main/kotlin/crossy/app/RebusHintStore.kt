// The rebus entry's first-time line (design/solve/REBUS.md R25): shown each time an entry opens until
// the person has written a rebus square on this device once. Kept in the device's settings file beside
// the navigation and reaction keys, never on the wire and never in an account.

package crossy.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import crossy.ui.RebusHintMemory

class SharedPrefsRebusHint(private val prefs: SharedPreferences) : RebusHintMemory {
    override val written: Boolean get() = prefs.getBoolean(KEY, false)

    override fun markWritten() {
        if (!written) prefs.edit().putBoolean(KEY, true).apply()
    }

    companion object {
        const val KEY = "crossy.solve.rebus.written"
    }
}

/** The composition-root helper: the device's one memory of the line, over the shared settings file. */
@Composable
fun rememberRebusHint(): RebusHintMemory {
    val context: Context = LocalContext.current
    return remember(context) {
        SharedPrefsRebusHint(
            context.applicationContext.getSharedPreferences(ReactionSettingsStore.PREFS_NAME, Context.MODE_PRIVATE),
        )
    }
}
