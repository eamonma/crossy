// The notifications lab, debug builds only: an invitation's notification as a message would bring it, the
// app's own question before the system's, and whether Firebase registers this build. No account and no server.
// Not a product surface: the release build never carries it.
//
//   adb shell am start -n dev.crossy.android/crossy.app.NotificationsLabActivity --es show puzzle
//     --es show   puzzle | unnamed | wait | crew   the notification, drawn by the app's own code
//     --es ask    crew | invitation                the sheet
//     --ez firebase true                           register, and log what came of it (tag CrossyFirebase)
//   Allow notifications first: adb shell pm grant dev.crossy.android android.permission.POST_NOTIFICATIONS

package crossy.app

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import com.google.firebase.messaging.FirebaseMessaging
import crossy.app.notifications.FirebaseSetup
import crossy.protocol.CrewNotification
import crossy.ui.CrossyTheme
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.NotificationAskSheet
import crossy.ui.crews.NotificationReason
import crossy.ui.groundFor
import crossy.ui.toColor
import kotlinx.coroutines.runBlocking

class NotificationsLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as CrossyApplication
        // After the app has come to the front with nobody signed in, which takes every invitation away.
        intent.getStringExtra("show")?.let { which -> window.decorView.postDelayed({ app.phone.show(invitation(which)) }, 1_500) }
        if (intent.getBooleanExtra("firebase", false)) registerWithFirebase()
        val ask = intent.getStringExtra("ask")
        val crews = runBlocking { (FixtureCrews("three").crews() as CrewsAnswer.Got).value }
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            CrossyTheme(ground) {
                Box(Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()))
                val reason = when (ask) {
                    "crew" -> NotificationReason.InCrew(crews.first())
                    "invitation" -> NotificationReason.Invited
                    else -> null
                }
                if (reason != null) NotificationAskSheet(reason, FixtureCrews.YOU, onTurnOn = ::finish, onNotNow = ::finish)
            }
        }
    }

    private fun registerWithFirebase() {
        if (!FirebaseSetup.isOn) {
            Log.i("CrossyFirebase", "no values in this build")
            return
        }
        // The ID itself is never logged.
        FirebaseMessaging.getInstance().register().addOnCompleteListener {
            Log.i("CrossyFirebase", if (it.isSuccessful) "$packageName registered" else "$packageName refused: ${it.exception}")
        }
    }

    private fun invitation(which: String): CrewNotification = CrewNotification.of(
        buildMap {
            put("about", CrewNotification.ABOUT)
            put("id", "lab-$which")
            put("crewId", "sun")
            when (which) {
                "crew" -> {
                    put("kind", "crew")
                    put("title", "Maya Lindqvist invited you to Sunday crew")
                }
                "wait" -> {
                    put("kind", "wait")
                    put("waitingRoomId", "w")
                    put("title", "Maya Lindqvist is making a puzzle")
                    put("body", "Sunday crew")
                }
                else -> {
                    put("kind", "puzzle")
                    put("gameId", "g")
                    put("title", "Maya Lindqvist started Tuesday Mini")
                    if (which != "unnamed") put("body", "Sunday crew")
                }
            }
        },
    )!!
}
