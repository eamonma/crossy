// Where Firebase hands over a message, and the ID this phone is known by. Neither is logged.

package crossy.app.notifications

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import crossy.app.CrossyApplication
import crossy.protocol.PushToken

class CrossyMessagingService : FirebaseMessagingService() {
    private val notifications get() = (application as CrossyApplication).notifications

    override fun onRegistered(installationId: String) = notifications.gave(PushToken(installationId))

    override fun onMessageReceived(message: RemoteMessage) = notifications.arrived(message.data)
}
