// The room somebody has just left, kept on their phone while they are away (PROTOCOL.md section 12a, "On an
// Android phone"): when it starts, what each message makes of it, and when it goes. The server decides what
// to send and when. The system's side is LiveRoomNotification, behind LiveRoomPort, so all of this is tested
// on the JVM. The twin of iOS SolveActivityPolicy and SolveActivityController.
//
// - It starts on leaving the app from an ongoing room somebody has begun to fill, and never by itself.
// - Without a token nothing could keep it true, so then it does not start.
// - It goes when the app is in front again. Swiped away, it stays away until a room is left again.
// - A finish makes its sound once and stands a while. A room the host ended, or one the person was removed
//   from, goes without a word.
//
// Messages come on Firebase's thread, with or without a screen, and the process may have been stopped since the
// room was left, so what is needed to draw it is kept in [LiveRoomShelf].

package crossy.app.liveroom

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.GameStatus
import crossy.protocol.LiveRoomMessage
import crossy.protocol.PushToken
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** The room on screen, at the moment it is left. */
data class LiveRoomFacts(
    val gameId: String,
    val title: String,
    /** The clock's origin, in milliseconds. Null before anybody has filled a square: then there is no clock. */
    val firstFillAt: Long?,
    /** Being solved, and the person is in it. */
    val isOngoing: Boolean,
    /** Everybody's name, by id. A message names nobody. */
    val names: Map<String, String>,
    /** The others who have it open, in the room's order. */
    val here: List<String?>,
    val filled: Int,
    val total: Int,
) {
    /** Somebody has begun it, and it is not over: there is something to follow. */
    val isRunning: Boolean get() = isOngoing && firstFillAt != null
}

/** The room as this phone shows it. */
data class LiveRoom(
    val gameId: String,
    val title: String,
    val firstFillAt: Long,
    /** Who left it, so that a message never counts them among those who are there. */
    val you: String,
    val names: Map<String, String>,
    val token: PushToken,
    val leftAt: Long,
    /** The last message's. Null while this is what the app itself saw. */
    val at: Long?,
    val here: List<String?>,
    val filled: Int,
    val total: Int,
    val isSolved: Boolean = false,
)

interface LiveRoomPort {
    /** The person wants this and Android lets it. */
    fun isAllowed(): Boolean

    /** [alerts]: the puzzle has just been solved. [until]: when it goes by itself. */
    fun show(room: LiveRoom, alerts: Boolean, until: Long)
    fun takeAway()
}

interface LiveRoomShelf {
    var room: LiveRoom?
}

interface LiveRoomServer {
    /** This phone follows this room, and no other. False when the server could not be told. */
    suspend fun follow(gameId: String, token: PushToken): Boolean
    suspend fun forget(gameId: String, token: PushToken)
}

class LiveRooms(
    private val scope: CoroutineScope,
    private val user: StateFlow<String?>,
    /** What Firebase knows this phone by, once it has said and while notifications are allowed. */
    private val token: () -> PushToken?,
    private val phone: LiveRoomPort,
    private val shelf: LiveRoomShelf,
    private val server: LiveRoomServer,
    private val isInFront: () -> Boolean,
    private val now: () -> Long = System::currentTimeMillis,
) {
    /** One call at a time: somebody can leave and be back before the first has landed. */
    private val inOrder = Mutex()

    /** The room on screen, for as long as it is. */
    private var onScreen: (() -> LiveRoomFacts?)? = null

    /** A press on the notification that the shell has still to act on: the game to open. */
    var pressed by mutableStateOf<String?>(null)
        private set

    fun start() {
        scope.launch {
            user.collect {
                if (it == null) {
                    end()
                    pressed = null
                }
            }
        }
    }

    /** A room is up. What is returned takes it down again. */
    fun shows(room: () -> LiveRoomFacts?): () -> Unit {
        onScreen = room
        return { if (onScreen === room) onScreen = null }
    }

    /** The app is behind another now, or the phone is locked. */
    fun left() {
        val you = user.value ?: return
        val token = token() ?: return
        val facts = onScreen?.invoke() ?: return
        val firstFillAt = facts.firstFillAt
        if (!facts.isRunning || firstFillAt == null || !phone.isAllowed()) return
        val room = LiveRoom(
            facts.gameId, facts.title, firstFillAt, you, facts.names, token, leftAt = now(), at = null,
            here = facts.here.filter { it != you }, filled = facts.filled, total = facts.total,
        )
        synchronized(this) {
            shelf.room = room
            show(room)
        }
        scope.launch {
            if (inOrder.withLock { server.follow(room.gameId, token) }) return@launch
            // Nobody will say what becomes of the room, and what is up would only grow old.
            synchronized(this@LiveRooms) {
                if (shelf.room == room) {
                    shelf.room = null
                    phone.takeAway()
                }
            }
        }
    }

    /** The app is in front, where the room itself is. Whatever a stopped process left up goes too. */
    fun cameToFront() = end()

    /** The switch in Settings went off. */
    fun turnedOff() = end()

    /** Swiped away. */
    fun dismissed() = letGo()

    /** The notification was pressed, and the app is opening. */
    fun pressed(gameId: String) {
        pressed = gameId
    }

    /** The shell has it now. */
    fun took(gameId: String) {
        if (pressed == gameId) pressed = null
    }

    /** A message came. From any thread, and done when this returns: the process may be stopped then. */
    fun arrived(data: Map<String, String>) {
        val message = LiveRoomMessage.of(data) ?: return
        val isOver = synchronized(this) {
            val room = shelf.room ?: return
            if (room.gameId != message.gameId || user.value != room.you || isInFront()) return
            // Out of order, or the same one again.
            if (room.at != null && message.at <= room.at) return
            take(message, room)
        }
        if (isOver) letGo()
    }

    /** True when nothing more is to come. */
    private fun take(message: LiveRoomMessage, was: LiveRoom): Boolean {
        val isSolved = message.status == GameStatus.COMPLETED
        val room = was.copy(
            at = message.at,
            here = message.here.filter { it != was.you },
            filled = message.filled,
            total = message.total,
            isSolved = isSolved || was.isSolved,
        )
        val isOver = message.event == LiveRoomMessage.Event.END
        if (!isSolved && (isOver || message.status == GameStatus.ABANDONED)) {
            phone.takeAway()
            return true
        }
        shelf.room = room
        if (!isSolved) {
            // The finish has been said, and this is from before it.
            if (!was.isSolved) show(room)
            return false
        }
        val until = message.until ?: (now() + SOLVED_STANDS_MS)
        // The sound is the finish's, and once. An end that comes long after has nothing to say.
        if (until <= now()) phone.takeAway()
        else phone.show(room, alerts = message.event == LiveRoomMessage.Event.FINISH && !was.isSolved, until = until)
        return isOver
    }

    private fun show(room: LiveRoom) = phone.show(room, alerts = false, until = room.leftAt + FOLLOWED_MS)

    private fun end() {
        phone.takeAway()
        letGo()
    }

    /** What is up is no longer kept, and the server need not send any more of it. */
    private fun letGo() {
        val room = synchronized(this) { shelf.room.also { shelf.room = null } } ?: return
        scope.launch { inOrder.withLock { server.forget(room.gameId, room.token) } }
    }

    companion object {
        /** As long as the server follows a room for a phone (LIVE_ACTIVITY_MAX_AGE_MS). */
        const val FOLLOWED_MS = 12 * 60 * 60_000L

        /** How long a solved room stands when the message that says so is lost. */
        const val SOLVED_STANDS_MS = 6 * 60_000L
    }
}
