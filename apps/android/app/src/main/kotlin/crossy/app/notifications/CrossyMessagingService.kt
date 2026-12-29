// Where Firebase hands over a message, and the ID this phone is known by. Neither is logged.

package crossy.app.notifications

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import crossy.app.CrossyApplication
import crossy.protocol.PushToken

class CrossyMessagingService : FirebaseMessagingService() {
    private val app get() = application as CrossyApplication

    override fun onRegistered(installationId: String) = app.notifications.gave(PushToken(installationId))

    /** An invitation, a question about a clue, or the room this phone has left. Each knows its own. */
    override fun onMessageReceived(message: RemoteMessage) {
        app.notifications.arrived(message.data)
        app.liveRooms.arrived(message.data)
    }
}
