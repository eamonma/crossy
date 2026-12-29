// The system's side of an invitation's notification, and of somebody asking about a clue: the channel, the permission, the notification itself
// with its two buttons, and what this phone keeps about being sent any. The app draws every notification: a
// message is only data (PROTOCOL.md section 12d).

package crossy.app.notifications

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.app.NotificationCompat
import crossy.api.AsksRead
import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.api.asks
import crossy.api.InvitationsRead
import crossy.api.PushLedger
import crossy.api.PushLedgerStore
import crossy.api.invitations
import crossy.api.markInvitation
import crossy.api.muteAsks
import crossy.app.CrossyApplication
import crossy.app.MainActivity
import crossy.app.R
import crossy.protocol.AskNotification
import crossy.protocol.ClueName
import crossy.protocol.CrewNotification
import crossy.protocol.Direction
import crossy.protocol.CrewNotification.Press
import crossy.protocol.InvitationMark
import crossy.protocol.PushToken
import crossy.ui.copy.Copy
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/** This phone's alone, so no backup takes it to another (res/xml/data_extraction_rules.xml). */
internal const val PUSH_PREFS = "crossy.push"

private fun Context.pushPrefs(): SharedPreferences = getSharedPreferences(PUSH_PREFS, Context.MODE_PRIVATE)

private const val CHANNEL = "invitations"
private const val CLUES = "clues"

/** Crosstopher's own, behind him where the system draws a circle. */
internal const val INK = 0xFF1D1B18.toInt()

/** With the invitation's id for a tag, one invitation is one notification. */
private const val INVITATION = 1

/** With the room's id for a tag, one room is one notification. */
private const val ASK = 2

/** When what is shown was asked. Firebase does not keep messages in order. */
private const val ASKED_AT = "crossy.askedAt"

class AndroidNotifications(
    private val context: Context,
    private val activity: () -> Activity?,
) : PhonePort {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val prefs = context.pushPrefs()

    init {
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, Copy.notifications.channel, NotificationManager.IMPORTANCE_HIGH),
        )
        manager.createNotificationChannel(
            NotificationChannel(CLUES, Copy.notifications.clue.channel, NotificationManager.IMPORTANCE_HIGH),
        )
    }

    // MARK: Permission

    override fun takesInvitations(): Boolean =
        manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    /** Android 13 and later ask, up to twice. Before that notifications are on until somebody turns them off,
     *  and nothing is asked. */
    override fun permission(): NotificationPermission {
        if (manager.areNotificationsEnabled()) return NotificationPermission.ALLOWED
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return NotificationPermission.REFUSED
        if (context.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED) return NotificationPermission.REFUSED
        // Said no once, and Android would ask again.
        val askable = activity()?.shouldShowRequestPermissionRationale(PERMISSION) == true
        return if (askable || !prefs.getBoolean(ASKED, false)) NotificationPermission.NOT_ASKED else NotificationPermission.REFUSED
    }

    /** The system's question is about to be on screen. */
    fun asking() = prefs.edit().putBoolean(ASKED, true).apply()

    // MARK: Firebase

    /** One at a time and in the order they were asked for: somebody can sign out and in again quickly. */
    private val firebase = Mutex()

    override suspend fun register(): Boolean = firebase.withLock {
        prefs.edit().putBoolean(REGISTERED, true).apply()
        FirebaseSetup.register()
    }

    override suspend fun unregister() = firebase.withLock {
        if (!prefs.getBoolean(REGISTERED, false)) return
        if (FirebaseSetup.unregister()) prefs.edit().remove(REGISTERED).apply()
    }

    // MARK: Notifications

    override fun show(invitation: CrewNotification) = manager.notify(invitation.id, INVITATION, draw(invitation))

    override fun shown(): List<String> =
        manager.activeNotifications.filter { it.id == INVITATION }.mapNotNull { it.tag }

    override fun takeAway(ids: Collection<String>) = ids.forEach { manager.cancel(it, INVITATION) }

    // MARK: Somebody asked about a clue (PROTOCOL.md section 12h)

    override fun takesAsks(): Boolean = manager.getNotificationChannel(CLUES)?.importance != NotificationManager.IMPORTANCE_NONE

    override fun show(ask: AskNotification) = manager.notify(ask.gameId, ASK, draw(ask))

    override fun shownAsks(): Map<String, String> =
        manager.activeNotifications.filter { it.id == ASK && it.tag != null }.associate { it.tag to it.notification.extras.getString(ASKED_AT).orEmpty() }

    override fun takeAwayAsks(gameIds: Collection<String>) = gameIds.forEach { manager.cancel(it, ASK) }

    private fun draw(ask: AskNotification): Notification {
        val room = PendingIntent.getActivity(
            context, 0, AskPress.intent(context, AskPressed(ask.gameId, ask.clue)).setIdentifier("ask ${ask.gameId}"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val mute = PendingIntent.getBroadcast(
            context, 0,
            Intent(context, MuteRoomReceiver::class.java).setIdentifier("mute ${ask.gameId}").putExtra(MuteRoomReceiver.GAME, ask.gameId),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(context, CLUES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(INK)
            .setContentTitle(ask.title)
            .setContentText(ask.body)
            // A long name or a long clue is whole once the notification is opened up.
            .setStyle(NotificationCompat.BigTextStyle().bigText(ask.body))
            .setCategory(NotificationCompat.CATEGORY_SOCIAL)
            // The next ones from a room within five minutes take its place without a sound, as the server says.
            .setSilent(!ask.sounds)
            .setAutoCancel(true)
            .setContentIntent(room)
            .addExtras(Bundle().apply { putString(ASKED_AT, ask.at) })
            // Muting asks for the phone's owner, so nobody else turns a switch of theirs.
            .addAction(NotificationCompat.Action.Builder(0, Copy.asking.mute.mute, mute).setAuthenticationRequired(true).build())
            .build()
    }

    private fun draw(invitation: CrewNotification) =
        NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(INK)
            .setContentTitle(invitation.title)
            .setContentText(invitation.body)
            .setCategory(NotificationCompat.CATEGORY_SOCIAL)
            // The same invitation again, from a message sent twice, makes no second sound.
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setContentIntent(opening(invitation, Press.NOTIFICATION))
            // Join opens the app, where the room or the crew is.
            .addAction(0, Copy.notifications.join, opening(invitation, Press.JOIN))
            // Not now is answered with the app closed. It asks for the phone's owner, so nobody else answers.
            .addAction(
                NotificationCompat.Action.Builder(0, Copy.notifications.notNow, notNow(invitation))
                    .setAuthenticationRequired(true).build(),
            )
            .build()

    private fun opening(invitation: CrewNotification, press: Press): PendingIntent =
        PendingIntent.getActivity(
            context, 0,
            InvitationPress.intent(context, invitation.answer(press)).setIdentifier("${invitation.id} $press"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun notNow(invitation: CrewNotification): PendingIntent =
        PendingIntent.getBroadcast(
            context, 0,
            Intent(context, NotNowReceiver::class.java).setIdentifier(invitation.id).putExtra(NotNowReceiver.ID, invitation.id),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    companion object {
        const val PERMISSION = Manifest.permission.POST_NOTIFICATIONS
        private const val ASKED = "asked"
        private const val REGISTERED = "registered"

        /** This app's page of notifications in Android's settings. */
        fun openSettings(context: Context) {
            val page = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            try {
                context.startActivity(page)
            } catch (_: ActivityNotFoundException) {
                // A phone with no such page has nowhere to go.
            }
        }
    }
}

/** A press on a notification, as the intent that opens the app with it. */
object InvitationPress {
    private const val ACTION = "crossy.app.INVITATION"
    private const val ID = "invitation"
    private const val OPENS = "opens"

    fun intent(context: Context, answer: CrewNotification.Answer): Intent =
        Intent(context, MainActivity::class.java).setAction(ACTION).putExtra(ID, answer.id)
            .putExtra(OPENS, answer is CrewNotification.Answer.Open)

    /** Null for any other intent, and for this one come again from Recents: it was answered then. */
    fun of(intent: Intent?): CrewNotification.Answer? {
        if (intent?.action != ACTION || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        val id = intent.getStringExtra(ID) ?: return null
        return if (intent.getBooleanExtra(OPENS, false)) CrewNotification.Answer.Open(id) else CrewNotification.Answer.Join(id)
    }
}

/** A press on a question's notification, as the intent that opens the app with it. */
object AskPress {
    private const val ACTION = "crossy.app.ASK"
    private const val GAME = "game"
    private const val NUMBER = "number"
    private const val ACROSS = "across"

    fun intent(context: Context, ask: AskPressed): Intent =
        Intent(context, MainActivity::class.java).setAction(ACTION).putExtra(GAME, ask.gameId)
            .putExtra(NUMBER, ask.clue.number).putExtra(ACROSS, ask.clue.direction == Direction.ACROSS)

    /** Null for any other intent, and for this one come again from Recents: it was answered then. */
    fun of(intent: Intent?): AskPressed? {
        if (intent?.action != ACTION || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        val number = intent.getIntExtra(NUMBER, 0).takeIf { it > 0 } ?: return null
        val direction = if (intent.getBooleanExtra(ACROSS, false)) Direction.ACROSS else Direction.DOWN
        return AskPressed(intent.getStringExtra(GAME) ?: return null, ClueName(number, direction))
    }
}

/** Mute this room, pressed on a question's notification. The app stays closed. */
class MuteRoomReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val gameId = intent.getStringExtra(GAME) ?: return
        val app = context.applicationContext as CrossyApplication
        val under = goAsync()
        app.background {
            try {
                withTimeoutOrNull(9_000) { app.notifications.muteRoom(gameId) }
            } finally {
                under.finish()
            }
        }
    }

    companion object {
        const val GAME = "game"
    }
}

/** Not now, pressed on a notification. The app stays closed. */
class NotNowReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(ID) ?: return
        val app = context.applicationContext as CrossyApplication
        val under = goAsync()
        app.background {
            try {
                // The system allows a receiver about ten seconds.
                withTimeoutOrNull(9_000) { app.notifications.notNow(id) }
            } finally {
                under.finish()
            }
        }
    }

    companion object {
        const val ID = "invitation"
    }
}

/** [PushLedgerStore] over plain preferences, which only this app can read. */
class PrefsPushLedger(context: Context) : PushLedgerStore {
    private val prefs = context.pushPrefs()

    override fun read() = PushLedger(
        registered = prefs.getString(TOKEN, null)?.let(::PushToken),
        owed = prefs.getStringSet(OWED, null).orEmpty().map(::PushToken).toSet(),
    )

    override fun write(ledger: PushLedger) = prefs.edit()
        .putString(TOKEN, ledger.registered?.value)
        .putStringSet(OWED, ledger.owed.map { it.value }.toSet())
        .apply()

    private companion object {
        const val TOKEN = "token"
        const val OWED = "owed"
    }
}

class RealAskNotices(private val api: CrossyApiClient) : AsksPort {
    override suspend fun rooms(): Set<String>? = try {
        (api.asks(ifNoneMatch = null) as? AsksRead.Listed)?.asks?.rooms?.map { it.face.gameId }?.toSet()
    } catch (_: CrossyApiError) {
        null
    }

    override suspend fun mute(gameId: String): Boolean = try {
        api.muteAsks(true, gameId)
        true
    } catch (_: CrossyApiError) {
        // The switch in the room's own menu says so.
        false
    }
}

class RealInvitations(private val api: CrossyApiClient) : InvitationsPort {
    override suspend fun waiting(): Set<String>? = try {
        when (val read = api.invitations(ifNoneMatch = null)) {
            is InvitationsRead.Listed -> read.list.waiting.map { it.invitation.invitationId }.toSet()
            InvitationsRead.Unchanged -> null
        }
    } catch (_: CrossyApiError) {
        null
    }

    override suspend fun notNow(id: String) = try {
        api.markInvitation(id, InvitationMark.PASSED)
    } catch (_: CrossyApiError) {
        // It still waits on Rooms.
    }
}
