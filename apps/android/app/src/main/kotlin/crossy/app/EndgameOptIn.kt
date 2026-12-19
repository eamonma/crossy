// Every finished room opens the endgame, as on iOS and the web. A device can opt out and draw the
// older post-game (the Analysis door, the mosaic, the solved line) instead. The app has no flag
// service, so this is the web's smallest local one (apps/web src/endgame/optIn.ts) on the app's own
// links:
//
//   crossy://endgame?endgame=0   opt this device out, and remember it
//   crossy://endgame?endgame=1   opt it back in
//
// The parameter is honoured on any crossy:// link the app receives (an invite link carrying it works
// too); crossy://endgame is registered only so the toggle needs no other route. The flag lives in the
// app's private preferences, beside the navigation settings, and is read at room entry. Nothing on
// the server knows about it: both routes are already gated to members, and the flag only chooses
// which surface draws them.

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
import java.net.URI

/** Where the flag is kept. The app's is SharedPreferences; tests pass their own. */
interface EndgameFlagBackend {
    /** The stored choice, or null when this device never made one. */
    fun read(): Boolean?
    fun write(on: Boolean)
}

class EndgameOptIn(private val backend: EndgameFlagBackend) {
    /** Whether this device draws the endgame: on unless it opted out. */
    val enabled: Boolean get() = backend.read() ?: true

    /** Apply a link's `endgame` parameter, if it carries one. */
    fun applyLink(url: String) {
        asked(url)?.let { backend.write(it) }
    }

    companion object {
        const val PARAM = "endgame"

        /** What a link asks for: true to opt in, false to opt out, null when it does not say. Any
         *  value but "0" opts in, so a bare `?endgame` works, as on the web. */
        fun asked(url: String): Boolean? {
            val query = runCatching { URI(url).rawQuery }.getOrNull() ?: return null
            for (pair in query.split("&")) {
                val parts = pair.split("=", limit = 2)
                if (parts[0] == PARAM) return parts.getOrNull(1) != "0"
            }
            return null
        }
    }
}

/** The production backend: the app's private preferences, applied asynchronously. */
class SharedPrefsEndgameFlag(context: Context) : EndgameFlagBackend {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    override fun read(): Boolean? = if (prefs.contains(KEY)) prefs.getBoolean(KEY, true) else null

    override fun write(on: Boolean) {
        prefs.edit().putBoolean(KEY, on).apply()
    }

    private companion object {
        const val PREFS = "crossy.endgame"
        const val KEY = "optedIn"
    }
}

@Composable
fun rememberEndgameOptIn(): EndgameOptIn {
    val context = LocalContext.current
    return remember(context) { EndgameOptIn(SharedPrefsEndgameFlag(context)) }
}

/** The two reads by game id, closed over the REST client by the composition root. */
class EndgameReads(
    val keystrokes: suspend (String) -> RouteResult<KeystrokesResponse>,
    val picks: suspend (String) -> RouteResult<PicksResponse>,
)

/** The rooms whose titles this device has played (ENDGAME.md section 5.9): each plays once here, live
 *  or the next time the room is opened, and after that the board only keeps its glaze. */
interface TitlesLedger {
    fun played(gameId: String): Boolean
    fun markPlayed(gameId: String)
}

/** The ledger as a list, newest last, keeping the [most] recent rooms. */
open class MemoryTitlesLedger(private val most: Int = MOST) : TitlesLedger {
    protected var ids: List<String> = emptyList()

    override fun played(gameId: String): Boolean = gameId in ids

    override fun markPlayed(gameId: String) {
        ids = (ids - gameId + gameId).takeLast(most)
    }

    companion object {
        const val MOST = 400
    }
}

/** The app's ledger, in its private preferences beside the endgame's flag. */
class SharedPrefsTitlesLedger(context: Context) : MemoryTitlesLedger() {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    init {
        ids = prefs.getString(KEY, null)?.split(' ')?.filter { it.isNotEmpty() }.orEmpty()
    }

    override fun markPlayed(gameId: String) {
        super.markPlayed(gameId)
        prefs.edit().putString(KEY, ids.joinToString(" ")).apply()
    }

    private companion object {
        const val PREFS = "crossy.endgame"
        const val KEY = "titlesPlayed"
    }
}

@Composable
fun rememberTitlesLedger(): TitlesLedger {
    val context = LocalContext.current
    return remember(context) { SharedPrefsTitlesLedger(context) }
}

/** The room's endgame, or null for the older post-game: the device opted out, or there is no game
 *  behind the room (the demo room). */
fun endgameHostFor(
    optedIn: Boolean,
    gameId: String?,
    reads: EndgameReads,
    opening: RoomOpening = RoomOpening.ROOM,
    titles: TitlesLedger = MemoryTitlesLedger(),
    speed: EndgameSpeedMemory = EndgameSpeedMemory.NONE,
): EndgameHost? {
    if (!optedIn || gameId == null) return null
    return EndgameHost(
        keystrokes = { reads.keystrokes(gameId) },
        picks = { reads.picks(gameId) },
        opening = OpeningSlot(opening),
        titlesPlayed = { titles.played(gameId) },
        markTitlesPlayed = { titles.markPlayed(gameId) },
        speedMemory = speed,
    )
}

/** The play's chosen speed, in the app's private preferences beside the endgame's flag, under iOS's
 *  key. A float, as UserDefaults keeps a double; the steps are exact in it. */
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
