// Firebase, which carries messages to this phone, set up from the values in app/build.gradle.kts and not from
// a google-services.json: a fresh clone builds and runs, and with no values here nothing is ever sent for.

package crossy.app.notifications

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import crossy.app.BuildConfig
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

object FirebaseSetup {
    private val values = listOf(
        BuildConfig.FIREBASE_PROJECT_ID, BuildConfig.FIREBASE_SENDER_ID, BuildConfig.FIREBASE_APP_ID, BuildConfig.FIREBASE_API_KEY,
    )

    /** This build knows which Firebase project is its own. */
    val isOn: Boolean = values.none { it.isEmpty() }

    /** Before anything can ask for Firebase, and before a message is handed over. */
    fun start(context: Context) {
        // Once in a process, however many applications a test makes in one.
        if (!isOn || FirebaseApp.getApps(context).isNotEmpty()) return
        FirebaseApp.initializeApp(
            context,
            FirebaseOptions.Builder()
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .build(),
        )
    }

    /** Ask Firebase to send this phone its messages. The ID it is known by comes to
     *  [CrossyMessagingService.onRegistered]. False when nothing came of it: no network, or a phone without
     *  Google Play services. */
    suspend fun register(): Boolean = isOn && FirebaseMessaging.getInstance().register().worked()

    suspend fun unregister(): Boolean = isOn && FirebaseMessaging.getInstance().unregister().worked()

    private suspend fun Task<Void>.worked(): Boolean = suspendCancellableCoroutine { waiting ->
        addOnCompleteListener { waiting.resume(it.isSuccessful) }
    }
}
