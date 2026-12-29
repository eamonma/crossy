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
import crossy.protocol.AskNotification
import crossy.protocol.ClueName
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

    /** The same switch for questions about clues. */
    fun takesAsks(): Boolean

    /** In place of the one that is up for the room. */
    fun show(ask: AskNotification)

    /** The rooms whose notifications are up, and when each was asked. */
    fun shownAsks(): Map<String, String>
    fun takeAwayAsks(gameIds: Collection<String>)
}

/** A press on the notification of somebody who asked about a clue: which room, and where in it. */
data class AskPressed(val gameId: String, val clue: ClueName)

/** The two things a question's notification needs of the server beyond where it leads. */
interface AsksPort {
    /** The rooms where something still waits, or null when nobody could say. */
    suspend fun rooms(): Set<String>?

    /** Whether it was written. */
    suspend fun mute(gameId: String): Boolean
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
    private val asks: AsksPort,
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

    /** Invitations or questions about clues: the server sends both to a phone that is registered. */
    private var takesAny = true

    /** A press the shell has still to act on. A launch from a notification has it before there is a screen. */
    var pending by mutableStateOf<CrewNotification.Answer?>(null)
        private set

    /** The same for a press on somebody asking about a clue. */
    var pendingAsk by mutableStateOf<AskPressed?>(null)
        private set

    /** A room was muted from its notification, for whatever is open to hear. */
    var onMuted: (String) -> Unit = {}

    /** The room on the screen. */
    @Volatile
    private var openRoom: String? = null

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
        openRoom?.let { phone.takeAwayAsks(listOf(it)) }
        scope.launch { takeAwayOldAsks() }
    }

    /** The system's question was answered, or put away. */
    fun asked() = settle()

    /** Bring this phone round to who is signed in and what they allow. */
    private fun settle() {
        if (user.value == null) {
            hasAskedFirebase = false
            token = null
            pending = null
            pendingAsk = null
            registrar.signedOut()
            phone.takeAway(phone.shown())
            phone.takeAwayAsks(phone.shownAsks().keys)
            scope.launch { phone.unregister() }
            return
        }
        permission = phone.permission()
        val took = takesAny
        takesInvitations = phone.takesInvitations()
        takesAny = takesInvitations || phone.takesAsks()
        if (permission != NotificationPermission.ALLOWED) {
            hasAskedFirebase = false
            token = null
            registrar.signedOut()
            return
        }
        // Without either kind a phone can still be sent the room it has left.
        if (!takesAny) registrar.signedOut() else if (!took) token?.let(registrar::signedIn)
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
            if (phone.takesInvitations() || phone.takesAsks()) registrar.signedIn(token)
        }
    }

    // MARK: - One that arrives

    /** A message came. From any thread, and done when this returns: the process may be stopped then. An app in
     *  front shows its own invitation, and nobody signed in is nobody it could be for. */
    fun arrived(data: Map<String, String>) {
        AskNotification.of(data)?.let(::arrived)
        val invitation = CrewNotification.of(data) ?: return
        if (user.value == null || isInFront()) return
        phone.show(invitation)
    }

    /** Somebody asked about a clue. The room that is open marks the clue itself, and one about any other comes as it
     *  would with the app closed. */
    private fun arrived(ask: AskNotification) = synchronized(this) {
        if (user.value == null || (isInFront() && openRoom == ask.gameId)) return
        if (ask.replaces(phone.shownAsks()[ask.gameId])) phone.show(ask)
    }

    // MARK: - Questions about clues

    /** The person has opened the room, where the clue is marked. */
    fun roomOpened(gameId: String) {
        openRoom = gameId
        phone.takeAwayAsks(listOf(gameId))
    }

    /** The room that leaves may already have another in its place. */
    fun roomLeft(gameId: String) {
        if (openRoom == gameId) openRoom = null
    }

    fun pressed(ask: AskPressed) {
        phone.takeAwayAsks(listOf(ask.gameId))
        pendingAsk = ask
    }

    fun took(ask: AskPressed) {
        if (pendingAsk == ask) pendingAsk = null
    }

    /** The one button, answered with the app closed (design/solve/ASKING.md A21). */
    suspend fun muteRoom(gameId: String) {
        phone.takeAwayAsks(listOf(gameId))
        if (user.value != null && asks.mute(gameId)) onMuted(gameId)
    }

    /** Home has read what waits. One that is shown for a room not in [rooms] may have come since, so the question is
     *  put again before any is taken away. */
    fun asksWait(rooms: Set<String>) {
        if (phone.shownAsks().keys.any { it !in rooms }) scope.launch { takeAwayOldAsks() }
    }

    private suspend fun takeAwayOldAsks() {
        // Read before the rooms are, as below.
        val shown = phone.shownAsks().keys
        if (user.value == null || shown.isEmpty()) return
        val rooms = asks.rooms() ?: return
        phone.takeAwayAsks(shown.filter { it !in rooms })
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
