// The system's side of a room left running: an ongoing notification with the room's name, who is there, how
// full the grid is and the clock. On Android 16 it asks to be a Live Update, which stands at the top of the
// notifications and on the lock screen, with a chip in the status bar; before 16 it is an ordinary one. No
// layout of our own, which a Live Update may not have.
// https://developer.android.com/develop/ui/views/notifications/live-update

package crossy.app.liveroom

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.api.followRoom
import crossy.api.forgetRoom
import crossy.app.CrossyApplication
import crossy.app.MainActivity
import crossy.app.R
import crossy.app.notifications.INK
import crossy.protocol.ElapsedClock
import crossy.protocol.ProtocolJson
import crossy.protocol.PushToken
import crossy.ui.LiveRoomWords
import crossy.ui.copy.Copy
import java.text.NumberFormat
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer

private const val CHANNEL = "rooms"

/** One room at a time, so one notification. */
private const val ROOM = 2

/** The bar's four quarters, as the iPhone's has, each this long. */
private const val QUARTER = 100

class LiveRoomNotification(private val context: Context) : LiveRoomPort {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val prefs = context.getSharedPreferences("crossy.liveRoom.settings", Context.MODE_PRIVATE)

    init {
        // Everything but the finish is posted silently. A Live Update may not be of the lowest importance.
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, Copy.liveUpdate.channel, NotificationManager.IMPORTANCE_DEFAULT),
        )
    }

    /** The switch in Settings: this phone's, and on until somebody turns it off. */
    var isWanted by mutableStateOf(prefs.getBoolean(WANTED, true))
        private set

    fun want(on: Boolean) {
        isWanted = on
        prefs.edit().putBoolean(WANTED, on).apply()
    }

    /** Android's switch for this kind of notification is on. */
    fun isOnInSystem(): Boolean = manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    override fun isAllowed(): Boolean = isWanted && manager.areNotificationsEnabled() && isOnInSystem()

    override fun takeAway() = manager.cancel(ROOM)

    override fun show(room: LiveRoom, alerts: Boolean, until: Long) =
        manager.notify(ROOM, draw(room, alerts, until, System.currentTimeMillis()))

    internal fun draw(room: LiveRoom, alerts: Boolean, until: Long, now: Long): Notification {
        val draft = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(INK)
            .setSilent(!alerts)
            .setTimeoutAfter((until - now).coerceAtLeast(1))
            .setContentIntent(opening(room))
            .setDeleteIntent(putAway())
        if (room.isSolved) {
            draft.setContentTitle(LiveRoomWords.solved).setContentText(room.title)
                .setCategory(NotificationCompat.CATEGORY_STATUS).setAutoCancel(true).setShowWhen(false)
        } else {
            draft.setContentTitle(room.title)
                .setContentText(LiveRoomWords.line(room.filled, room.total, room.here.map { room.names[it] }))
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                // Since Android 14 one of these can be swiped away. Before, only by not being one.
                .setOngoing(Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
            clock(draft, room, now)
            progress(draft, room)
        }
        return draft.build()
    }

    private fun clock(draft: NotificationCompat.Builder, room: LiveRoom, now: Long) {
        when (val clock = ElapsedClock.at(((now - room.firstFillAt) / 1000).coerceAtLeast(0))) {
            ElapsedClock.Ticking -> draft.setWhen(room.firstFillAt).setShowWhen(true).setUsesChronometer(true)
            is ElapsedClock.Still -> draft.setShowWhen(false).setSubText(clock.reading)
        }
    }

    private fun progress(draft: NotificationCompat.Builder, room: LiveRoom) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) {
            draft.setProgress(room.total, room.filled, false)
            return
        }
        val full = if (room.total == 0) 0.0 else room.filled.toDouble() / room.total
        draft.setStyle(
            NotificationCompat.ProgressStyle()
                .setProgressSegments(List(4) { NotificationCompat.ProgressStyle.Segment(QUARTER).setColor(INK) })
                .setProgress((full * 4 * QUARTER).toInt()),
        )
            .setRequestPromotedOngoing(true)
            // The chip in the status bar. Down, so that it never says 100% of a grid with a square to go.
            .setShortCriticalText(NumberFormat.getPercentInstance().apply { roundingMode = java.math.RoundingMode.DOWN }.format(full))
    }

    private fun opening(room: LiveRoom): PendingIntent = PendingIntent.getActivity(
        context, ROOM, LiveRoomPress.intent(context, room.gameId), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun putAway(): PendingIntent = PendingIntent.getBroadcast(
        context, ROOM, Intent(context, LiveRoomDismissedReceiver::class.java), PendingIntent.FLAG_IMMUTABLE,
    )

    private companion object {
        const val WANTED = "wanted"
    }
}

/** A press on the notification, as the intent that opens the app with it. */
object LiveRoomPress {
    private const val ACTION = "crossy.app.ROOM"
    private const val GAME = "game"

    fun intent(context: Context, gameId: String): Intent = Intent(context, MainActivity::class.java).setAction(ACTION).putExtra(GAME, gameId)

    /** Null for any other intent, and for this one come again from Recents. */
    fun of(intent: Intent?): String? =
        if (intent?.action != ACTION || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) null else intent.getStringExtra(GAME)
}

/** The notification was swiped away. */
class LiveRoomDismissedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = (context.applicationContext as CrossyApplication).liveRooms.dismissed()
}

/** [LiveRoomShelf] over a preferences file of its own, which holds people's names and stays on this phone
 *  (res/xml/data_extraction_rules.xml). */
class PrefsLiveRoomShelf(private val prefs: SharedPreferences) : LiveRoomShelf {
    constructor(context: Context) : this(context.getSharedPreferences(LIVE_ROOM_PREFS, Context.MODE_PRIVATE))

    override var room: LiveRoom?
        get() = runCatching {
            LiveRoom(
                gameId = prefs.getString("gameId", null) ?: return null,
                title = prefs.getString("title", null) ?: return null,
                firstFillAt = prefs.getLong("firstFillAt", 0),
                you = prefs.getString("you", null) ?: return null,
                names = ProtocolJson.decodeFromString(NAMES, prefs.getString("names", null) ?: return null),
                token = PushToken(prefs.getString("token", null) ?: return null),
                leftAt = prefs.getLong("leftAt", 0),
                at = prefs.getLong("at", -1).takeIf { it >= 0 },
                here = ProtocolJson.decodeFromString(HERE, prefs.getString("here", null) ?: return null),
                filled = prefs.getInt("filled", 0),
                total = prefs.getInt("total", 0),
                isSolved = prefs.getBoolean("isSolved", false),
            )
        }.getOrNull()
        set(room) {
            val edit = prefs.edit().clear()
            if (room != null) {
                edit.putString("gameId", room.gameId).putString("title", room.title).putLong("firstFillAt", room.firstFillAt)
                    .putString("you", room.you).putString("names", ProtocolJson.encodeToString(NAMES, room.names))
                    .putString("token", room.token.value).putLong("leftAt", room.leftAt).putLong("at", room.at ?: -1)
                    .putString("here", ProtocolJson.encodeToString(HERE, room.here)).putInt("filled", room.filled)
                    .putInt("total", room.total).putBoolean("isSolved", room.isSolved)
            }
            edit.apply()
        }

    private companion object {
        val NAMES = MapSerializer(String.serializer(), String.serializer())
        val HERE = ListSerializer(String.serializer().nullable)
    }
}

internal const val LIVE_ROOM_PREFS = "crossy.liveRoom"

class RealLiveRoomServer(private val api: CrossyApiClient) : LiveRoomServer {
    override suspend fun follow(gameId: String, token: PushToken): Boolean = try {
        api.followRoom(gameId, token)
        true
    } catch (_: CrossyApiError) {
        false
    }

    override suspend fun forget(gameId: String, token: PushToken) = try {
        api.forgetRoom(gameId, token)
    } catch (_: CrossyApiError) {
        // The server stops by itself within the day, and nothing it sends is shown.
    }
}
