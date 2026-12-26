// Invitations as notifications on this phone (PROTOCOL.md section 12d, "Notifications"): whose they are, when
// this phone asks for them, and which of them are up. What a message says of an invitation and what a press
// on one does is :protocol's CrewNotification; which account the server sends this phone notifications for is
// :api's PushRegistrar. The system's side is AndroidNotifications, behind PhonePort, so all of this is tested
// on the JVM. The twin of iOS CrewNotifications.
//
// The crews screens meet this in three places:
//   - [canAsk] and [asked]: the system's question, which comes only after a press on Turn on notifications.
//   - [pending]: a press waiting for a screen, to join an invitation or open one.
//   - [permission], for the one line that says notifications are off.

package crossy.app.notifications

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.api.PushRegistrar
import crossy.protocol.CrewNotification
import crossy.protocol.PushToken
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

enum class NotificationPermission {
    /** Nobody has looked yet. */
    UNKNOWN,

    /** The system can still be asked to ask. */
    NOT_ASKED,
    ALLOWED,

    /** Only Android's settings can change it now. */
    REFUSED,
}

/** The system. */
interface PhonePort {
    fun permission(): NotificationPermission

    /** Android's own switch for this kind of notification is on. */
    fun takesInvitations(): Boolean

    /** Ask Firebase for messages. The token comes to [PhoneNotifications.gave]. False when nothing came of it. */
    suspend fun register(): Boolean

    /** Heard by Firebase whether or not the server hears. Nothing when there is nothing to end. */
    suspend fun unregister()

    fun show(invitation: CrewNotification)

    /** The invitations whose notifications are up. */
    fun shown(): List<String>
    fun takeAway(ids: Collection<String>)
}

/** The two things a notification needs of the server beyond where it leads. */
interface InvitationsPort {
    /** The ids of those still waiting for an answer, or null when nobody could say. */
    suspend fun waiting(): Set<String>?
    suspend fun notNow(id: String)
}

class PhoneNotifications(
    private val scope: CoroutineScope,
    private val user: StateFlow<String?>,
    private val phone: PhonePort,
    private val registrar: PushRegistrar,
    private val invitations: InvitationsPort,
    private val isInFront: () -> Boolean,
) {
    var permission by mutableStateOf(NotificationPermission.UNKNOWN)
        private set
    val canAsk: Boolean get() = permission == NotificationPermission.NOT_ASKED

    /** Somebody has turned them off in Android's settings, all of them or invitations alone. */
    val isRefused: Boolean get() = areRefused || !takesInvitations

    /** All of them. */
    val areRefused: Boolean get() = permission == NotificationPermission.REFUSED
    private var takesInvitations by mutableStateOf(true)

    /** A press the shell has still to act on. A launch from a notification has it before there is a screen. */
    var pending by mutableStateOf<CrewNotification.Answer?>(null)
        private set

    /** What Firebase knows this phone by, while somebody is signed in and notifications are allowed. */
    @Volatile
    var token: PushToken? = null
        private set

    /** Firebase has been asked for this phone's token since somebody signed in. */
    private var hasAskedFirebase = false

    /** Follow who is signed in, for as long as the process lives. */
    fun start() {
        scope.launch { user.collect { settle() } }
    }

    fun cameToFront() {
        registrar.again()
        settle()
        scope.launch { takeAwayAnswered() }
    }

    /** The system's question was answered, or put away. */
    fun asked() = settle()

    /** Bring this phone round to who is signed in and what they allow. */
    private fun settle() {
        if (user.value == null) {
            hasAskedFirebase = false
            token = null
            pending = null
            registrar.signedOut()
            phone.takeAway(phone.shown())
            scope.launch { phone.unregister() }
            return
        }
        permission = phone.permission()
        val took = takesInvitations
        takesInvitations = phone.takesInvitations()
        if (permission != NotificationPermission.ALLOWED) {
            hasAskedFirebase = false
            token = null
            registrar.signedOut()
            return
        }
        // Without invitations a phone can still be sent the room it has left.
        if (!takesInvitations) registrar.signedOut() else if (!took) token?.let(registrar::signedIn)
        if (!hasAskedFirebase && isInFront()) {
            // On a launch, and not each time a message starts the process.
            hasAskedFirebase = true
            // Another try the next time the app is in front.
            scope.launch { if (!phone.register()) hasAskedFirebase = false }
        }
    }

    /** Firebase gave this phone a token: the first, the same again, or another. */
    fun gave(token: PushToken) {
        scope.launch {
            if (user.value == null || phone.permission() != NotificationPermission.ALLOWED) return@launch
            this@PhoneNotifications.token = token
            if (phone.takesInvitations()) registrar.signedIn(token)
        }
    }

    // MARK: - One that arrives

    /** A message came. From any thread, and done when this returns: the process may be stopped then. An app in
     *  front shows its own invitation, and nobody signed in is nobody it could be for. */
    fun arrived(data: Map<String, String>) {
        val invitation = CrewNotification.of(data) ?: return
        if (user.value == null || isInFront()) return
        phone.show(invitation)
    }

    // MARK: - Answers

    /** The notification, or its Join, was pressed, and the app is opening. */
    fun pressed(answer: CrewNotification.Answer) {
        phone.takeAway(listOf(answer.id))
        pending = answer
    }

    /** The shell has it now. */
    fun took(answer: CrewNotification.Answer) {
        if (pending == answer) pending = null
    }

    /** Answered with the app closed, and gone from Rooms by the time it is opened. If the answer is lost, the
     *  invitation still waits on Rooms. */
    suspend fun notNow(id: String) {
        phone.takeAway(listOf(id))
        if (user.value != null) invitations.notNow(id)
    }

    // MARK: - Taking away

    /** Those answered in the app, on another device or by the puzzle being over. */
    private suspend fun takeAwayAnswered() {
        // Read before the list is, so one that arrives meanwhile is not taken for answered.
        val shown = phone.shown()
        if (user.value == null || shown.isEmpty()) return
        val waiting = invitations.waiting() ?: return
        phone.takeAway(CrewNotification.answered(shown, waiting))
    }
}
