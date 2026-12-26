// Where the shell meets this phone's notifications: the system's question, and what a crew's page offers.

package crossy.app.notifications

import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import crossy.ui.crews.CrewPageNotifications

class NotificationsInApp(val notifications: PhoneNotifications, private val phone: AndroidNotifications) {
    /** What a press on Turn on notifications does. Nothing else brings the system's question. */
    @Composable
    fun rememberTurnOn(): () -> Unit {
        val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { notifications.asked() }
        return remember(ask) {
            {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    phone.asking()
                    ask.launch(AndroidNotifications.PERMISSION)
                }
            }
        }
    }

    @Composable
    fun onCrewPage(turnOn: () -> Unit): CrewPageNotifications {
        val context = LocalContext.current
        return CrewPageNotifications(
            onTurnOn = turnOn.takeIf { notifications.canAsk },
            onSettings = if (notifications.isRefused) ({ AndroidNotifications.openSettings(context) }) else null,
        )
    }
}
