// Where the shell meets the room this phone keeps while its person is away: what is known of the room on
// screen, and the switch in Settings.

package crossy.app.liveroom

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import crossy.app.notifications.AndroidNotifications
import crossy.app.notifications.PhoneNotifications
import crossy.protocol.ClientPuzzle
import crossy.protocol.GameStatus
import crossy.protocol.Role
import crossy.store.RenderModel
import crossy.ui.LiveRoomWords
import crossy.ui.LiveUpdateSwitch

class LiveRoomsInApp(val rooms: LiveRooms, private val phone: LiveRoomNotification) {
    /** On is what happens when a room is left, so it is off too for somebody Android has not asked about
     *  notifications yet. Turning it on asks them ([turnOnNotifications]). */
    @Composable
    fun onSettings(notifications: PhoneNotifications, turnOnNotifications: () -> Unit): LiveUpdateSwitch {
        val context = LocalContext.current
        val isOff = notifications.areRefused || !phone.isOnInSystem()
        return LiveUpdateSwitch(
            isOn = phone.isWanted && !notifications.canAsk && !isOff,
            isOffInSystem = isOff,
            onChange = { on ->
                phone.want(on)
                if (!on) rooms.turnedOff() else if (notifications.canAsk) turnOnNotifications()
            },
            onOpenSystemSettings = { AndroidNotifications.openSettings(context) },
        )
    }
}

/** The room as its person leaves it. The counts are of squares, never of what is in them (INV-6). */
internal fun liveRoomFacts(render: RenderModel, puzzle: ClientPuzzle, gameId: String, roomName: String?, isInRoom: Boolean) = LiveRoomFacts(
    gameId = gameId,
    title = LiveRoomWords.title(roomName, cols = puzzle.cols, rows = puzzle.rows),
    firstFillAt = render.firstFillAt?.let(LiveRoomWords::clockFrom),
    isOngoing = isInRoom && render.status == GameStatus.ONGOING,
    names = render.participants.associate { it.userId to it.displayName },
    here = render.participants.filter { it.connected && it.role != Role.SPECTATOR }.map { it.userId },
    filled = render.filledCount,
    total = puzzle.rows * puzzle.cols - puzzle.blocks.size,
)
