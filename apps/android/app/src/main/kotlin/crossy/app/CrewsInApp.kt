// The app's end of crews (PROTOCOL.md section 12d): the model over the real routes, what this phone
// remembers of an account's crews, and telling the model where the person is and whether the app is in
// front and online.

package crossy.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.ui.RosterAvatars
import crossy.ui.crews.CrewPageNotifications
import crossy.ui.crews.CrewPageScreen
import crossy.ui.floor.CrewFloorVisit
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.CrewsShelf
import crossy.ui.crews.LocalCrewAvatars
import crossy.ui.crews.LocalCrewsWaiting
import crossy.ui.crews.NextGame
import crossy.ui.floor.CrewHockey
import crossy.ui.floor.HockeyShelf
import crossy.ui.rememberReduceMotion
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** [CrewsShelf] over plain preferences, by account. */
internal class PrefsCrewsShelf(private val prefs: SharedPreferences) : CrewsShelf {
    override fun count(userId: String): Int? =
        prefs.getInt("crews.count.$userId", -1).takeIf { it >= 0 }

    override fun remember(count: Int?, userId: String) = prefs.edit().run {
        if (count == null) remove("crews.count.$userId") else putInt("crews.count.$userId", count)
        apply()
    }

    override fun hidesCard(userId: String): Boolean = prefs.getBoolean("crews.cardClosed.$userId", false)

    override fun hideCard(userId: String) = prefs.edit().putBoolean("crews.cardClosed.$userId", true).apply()

    override fun answeredNotifications(userId: String): Boolean = prefs.getBoolean("crews.notificationsAnswered.$userId", false)

    override fun answerNotifications(userId: String) =
        prefs.edit().putBoolean("crews.notificationsAnswered.$userId", true).apply()
}

/** [HockeyShelf] over a file of plain preferences that is in no backup (res/xml): what is kept of air hockey is for this
 *  phone alone. */
internal const val HOCKEY_PREFS = "crossy.hockey"
internal class PrefsHockeyShelf(private val prefs: SharedPreferences) : HockeyShelf {
    override fun get(name: String): String? = prefs.getString(name, null)
    override fun set(name: String, text: String?) = prefs.edit().putString(name, text).apply()
}

/** Sends a crew just left, or a clue somebody has been on, while the screens are taken down: with the app behind
 *  another, or as a room closes. */
internal val farewells = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

/** The account's crews, for as long as the app is open, standing where [screen] says the person is. */
@Composable
internal fun rememberCrewsModel(session: AppSession, screen: CrewsScreen): CrewsModel {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val still = rememberUpdatedState(rememberReduceMotion())
    val reader = rememberUpdatedState(LocalAccessibilityManager.current)
    val view = rememberUpdatedState(LocalView.current)
    fun forReader(millis: Long): Long =
        reader.value?.calculateRecommendedTimeoutMillis(millis, containsText = true, containsControls = true) ?: millis
    val crews = remember(session) {
        CrewsModel(
            RealCrews(session.api),
            scope = scope,
            shelf = PrefsCrewsShelf(context.getSharedPreferences("crossy.crews", Context.MODE_PRIVATE)),
            hockey = CrewHockey(PrefsHockeyShelf(context.getSharedPreferences(HOCKEY_PREFS, Context.MODE_PRIVATE))),
            lessMotion = { still.value },
            stands = ::forReader,
            announce = { @Suppress("DEPRECATION") view.value.announceForAccessibility(it) },
            farewells = farewells,
        )
    }
    LaunchedEffect(crews, screen) { crews.stand(screen) }
    LifecycleStartEffect(crews) {
        crews.inFront(true)
        onStopOrDispose { crews.inFront(false) }
    }
    DisposableEffect(crews) {
        val network = context.getSystemService(ConnectivityManager::class.java)
        val back = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(at: Network) {
                scope.launch { crews.online() }
            }
        }
        network?.registerDefaultNetworkCallback(back)
        onDispose { network?.unregisterNetworkCallback(back) }
    }
    return crews
}

/** Where the person is, for where an invitation shows. Under a sheet no page is home: a card nobody can see
 *  has not been seen. Internal so a test pins the mapping. */
internal fun crewsScreen(screen: Screen, isRoomsTab: Boolean, isCovered: Boolean): CrewsScreen = when (screen) {
    is Screen.Room -> CrewsScreen.Room(screen.gameId ?: "demo")
    is Screen.Crew -> CrewsScreen.Elsewhere("crew ${screen.crewId}", isCovered)
    // It has no banner, so nothing that shows there has been seen.
    is Screen.CrewFloor -> CrewsScreen.Elsewhere("floor ${screen.crewId}", covered = true)
    Screen.Shell -> when {
        !isRoomsTab -> CrewsScreen.Elsewhere(CrewsScreen.PUZZLES, isCovered)
        isCovered -> CrewsScreen.Elsewhere("rooms", covered = true)
        else -> CrewsScreen.Home
    }
    // Pages with one thing to do, where nothing comes in from the side.
    is Screen.Settings, Screen.Create, Screen.SignIn, Screen.Arrival, is Screen.Onboarding, is Screen.SlopAsk, is Screen.SlopWait,
    is Screen.Studio ->
        CrewsScreen.Elsewhere("other", covered = true)
}

/** How somebody came into a room from their crews. */
internal enum class CrewsArrival {
    /** They have just started the crew's game. */
    STARTED,

    /** They joined a game of the crew's. */
    JOINED,

    /** They have just started a game for anyone with the link. */
    BY_LINK,
}

/** The account's crews in the signed-in shell, and where they lead. */
internal class CrewsInShell(
    val model: CrewsModel,
    /** What a crew's page asked the next game for. */
    val next: NextGame?,
    val onOpenCrew: (String) -> Unit,
    /** To Puzzles, to start one for this crew. */
    val onStart: (String) -> Unit,
    /** The New game sheet started this room. */
    val onStarted: (String, CrewsArrival) -> Unit,
    /** The New game sheet went up or down. */
    val onSheet: (Boolean) -> Unit,
)

@Composable
internal fun CrewHost(
    crewId: String, crews: CrewsModel, onRoom: (String) -> Unit, onWait: (String) -> Unit, onStart: (String) -> Unit, onHome: () -> Unit,
    notifications: CrewPageNotifications = CrewPageNotifications(), onFloor: (String, CrewFloorVisit) -> Unit = { _, _ -> },
    onSolved: (String, String) -> Unit = { gameId, _ -> onRoom(gameId) },
) {
    val context = LocalContext.current
    CrewPageScreen(
        crewId = crewId,
        crews = crews,
        onRoom = onRoom,
        onSolved = onSolved,
        onWait = onWait,
        onStart = onStart,
        onShareLink = { link ->
            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
            context.startActivity(Intent.createChooser(send, null))
        },
        onHome = onHome,
        notifications = notifications,
        onFloor = onFloor,
    )
}

/** What every screen inside reads of the crews: how many invitations wait, and people's pictures. */
@Composable
internal fun CrewsAround(crews: CrewsModel, content: @Composable () -> Unit) {
    val cache = rememberAvatarImageCache()
    CompositionLocalProvider(
        LocalCrewsWaiting provides crews.waiting,
        LocalCrewAvatars provides RosterAvatars { url -> rememberAvatarBitmap(cache, url) },
        content = content,
    )
}
