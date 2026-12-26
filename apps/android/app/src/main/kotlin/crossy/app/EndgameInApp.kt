// The endgame's two reads and the speed a play was left at, wired for the room (ENDGAME.md).

package crossy.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import crossy.protocol.KeystrokesResponse
import crossy.protocol.RouteResult
import crossy.protocol.PicksResponse
import crossy.store.endgame.OpeningSlot
import crossy.store.endgame.RoomOpening
import crossy.ui.EndgameHost
import crossy.ui.EndgameSpeed
import crossy.ui.EndgameSpeedMemory

/** The two reads by game id, closed over the REST client by the composition root. */
class EndgameReads(
    val keystrokes: suspend (String) -> RouteResult<KeystrokesResponse>,
    val picks: suspend (String) -> RouteResult<PicksResponse>,
)

/** The room's endgame, or none where there is no game behind the room (the demo room). */
fun endgameHostFor(
    gameId: String?,
    reads: EndgameReads,
    opening: RoomOpening = RoomOpening.ROOM,
    speed: EndgameSpeedMemory = EndgameSpeedMemory.NONE,
): EndgameHost {
    if (gameId == null) return EndgameHost.NONE
    return EndgameHost(
        keystrokes = { reads.keystrokes(gameId) },
        picks = { reads.picks(gameId) },
        opening = OpeningSlot(opening),
        speedMemory = speed,
    )
}

/** The play's chosen speed, in the app's private preferences, under iOS's key. A float, as UserDefaults keeps a double; the steps are exact in it. */
class SharedPrefsEndgameSpeed(context: Context) : EndgameSpeedMemory {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    override fun read(): Double? = if (prefs.contains(EndgameSpeed.KEY)) {
        runCatching { prefs.getFloat(EndgameSpeed.KEY, 1f).toDouble() }.getOrNull()
    } else {
        null
    }

    override fun write(speed: Double) {
        prefs.edit().putFloat(EndgameSpeed.KEY, speed.toFloat()).apply()
    }

    private companion object {
        const val PREFS = "crossy.endgame"
    }
}

@Composable
fun rememberEndgameSpeed(): EndgameSpeedMemory {
    val context = LocalContext.current
    return remember(context) { SharedPrefsEndgameSpeed(context) }
}
