// The app's end of asking about a clue (PROTOCOL.md section 12h): the routes behind the room's model and home's,
// home's model standing where the person is, and which room is open, for whatever is said about a clue in it. The
// twin of iOS RealAsks.

package crossy.app

import crossy.ui.asks.AskUndoBar
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.runtime.rememberUpdatedState
import crossy.ui.asks.AskDismissals
import crossy.api.dismissAsk
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.api.AsksRead
import crossy.api.CrossyApiClient
import crossy.api.ask
import crossy.api.asks
import crossy.api.joinByAsk
import crossy.api.muteAsks
import crossy.api.roomAsks
import crossy.api.visitedAsk
import crossy.app.notifications.PhoneNotifications
import crossy.protocol.ClueName
import crossy.protocol.Crew
import crossy.protocol.RoomAsks
import crossy.ui.ArrivalFailure
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.asks.AskHomeModel
import crossy.ui.asks.AskHomePort
import crossy.ui.asks.AskPort
import crossy.ui.asks.AskRoomModel
import crossy.ui.asks.AsksAnswer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope

/** Null where [call] came to nothing. A cancelled caller is not a failure. */
private suspend fun <T : Any> orNull(call: suspend () -> T): T? = try {
    call()
} catch (e: CancellationException) {
    throw e
} catch (_: Exception) {
    null
}

/** Null where [call] was done. */
private suspend fun failureOf(call: suspend () -> Unit): ArrivalFailure? = try {
    call()
    null
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    e.arrivalFailure()
}

/** One room's routes. */
internal class RealRoomAsks(private val api: CrossyApiClient, private val gameId: String) : AskPort {
    override suspend fun waiting(): RoomAsks? = orNull { api.roomAsks(gameId) }

    override suspend fun ask(userId: String, clue: ClueName, filled: Boolean?): ArrivalFailure? =
        failureOf { api.ask(userId, clue, filled, gameId) }

    override suspend fun visited(clue: ClueName, askedAt: String): Boolean = orNull { api.visitedAsk(clue, askedAt, gameId) } != null

    override suspend fun mute(muted: Boolean): Boolean = orNull { api.muteAsks(muted, gameId) } != null
}

internal class RealHomeAsks(private val api: CrossyApiClient) : AskHomePort {
    override suspend fun asks(tag: String?): AsksAnswer? = when (val read = orNull { api.asks(ifNoneMatch = tag) }) {
        is AsksRead.Listed -> AsksAnswer.Listed(read.asks, read.tag)
        AsksRead.Unchanged -> AsksAnswer.Unchanged
        null -> null
    }

    override suspend fun join(gameId: String): ArrivalFailure? = failureOf { api.joinByAsk(gameId) }

    override suspend fun mute(muted: Boolean, gameId: String): Boolean = orNull { api.muteAsks(muted, gameId) } != null
}

/** What waits on home, and the room that is open, for as long as the app is. */
internal class AsksInApp(val home: AskHomeModel, private val notifications: PhoneNotifications, val dismissals: AskDismissals) {
    /** The room on the screen. */
    private var open: Pair<String, AskRoomModel>? = null

    fun room(gameId: String): AskRoomModel? = open?.takeIf { it.first == gameId }?.second

    fun opened(gameId: String, room: AskRoomModel) {
        open = gameId to room
        room.onMuted = { home.wasMuted(it, gameId) }
        room.onVisited = { clue, askedAt -> home.visited(clue, askedAt, gameId) }
        notifications.roomOpened(gameId)
    }

    /** The room that leaves may already have another in its place. */
    fun left(gameId: String, room: AskRoomModel) {
        if (open?.second === room) open = null
        notifications.roomLeft(gameId)
    }

    /** Where a press leads, and what else in the app hears of one. In a room the line is the room's: nothing of the
     *  pages is on the screen. */
    fun leads(onOpen: (String, ClueName) -> Unit, say: (String) -> Unit) {
        home.onOpen = onOpen
        home.say = { line -> open?.second?.say?.invoke(RoomNotice.notAsked(line)) ?: say(line) }
        home.onRead = notifications::asksWait
        home.onMuted = { gameId, muted -> room(gameId)?.wasMuted(muted) }
        notifications.onMuted = { gameId ->
            home.wasMuted(true, gameId)
            room(gameId)?.wasMuted(true)
        }
    }
}

@Composable
internal fun rememberAsksInApp(session: AppSession, notifications: PhoneNotifications, isHome: Boolean, isSignedIn: Boolean): AsksInApp {
    val scope = rememberCoroutineScope()
    val reader = rememberUpdatedState(LocalAccessibilityManager.current)
    val asks = remember(session) {
        val dismissals = AskDismissals(
            scope, farewells,
            undoFor = { AskDismissals.UNDO_MS.let { reader.value?.calculateRecommendedTimeoutMillis(it, containsText = true, containsControls = true) ?: it } },
        ) { gameId, clue, askedAt -> orNull { session.api.dismissAsk(clue, askedAt, gameId) } != null }
        AsksInApp(AskHomeModel(RealHomeAsks(session.api), scope, dismissals = dismissals), notifications, dismissals)
    }
    SideEffect {
        asks.home.account(isSignedIn)
        asks.home.stand(isHome)
    }
    LifecycleStartEffect(asks) {
        asks.home.inFront(true)
        onStopOrDispose { asks.home.inFront(false) }
    }
    DisposableEffect(asks) { onDispose { notifications.onMuted = {} } }
    return asks
}

/** One room's asking. Null for the demo room, which nobody can be asked into. */
@Composable
internal fun rememberRoomAsks(
    session: AppSession, gameId: String?, scope: CoroutineScope, notices: RoomNoticeModel, asks: AsksInApp, crews: List<Crew>, isGuest: Boolean, askedAbout: ClueName?,
): AskRoomModel? {
    val room = remember(gameId, session) {
        // Leaving the room is leaving the clue, so the server is told from outside the room.
        gameId?.let { AskRoomModel(RealRoomAsks(session.api, it), scope, farewells, gameId = it, dismissals = asks.dismissals).also { room -> room.say = notices::post } }
    }
    if (room == null || gameId == null) return null
    SideEffect {
        room.crews = crews
        room.hasPhone = !isGuest
    }
    LaunchedEffect(room, askedAbout) { askedAbout?.let(room::land) }
    DisposableEffect(room, asks) {
        asks.opened(gameId, room)
        onDispose { asks.left(gameId, room) }
    }
    return room
}

/** The one message that a clue was dismissed (A26), over whatever page is up: under a room's bar, clear of the keys, and
 *  anywhere else over the tab bar. */
@Composable
internal fun AskUndoOverPages(dismissals: AskDismissals, isRoom: Boolean) = Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
    AskUndoBar(
        dismissals,
        // The bar has air of its own at its foot, and the board begins soon after.
        if (isRoom) Modifier.align(Alignment.TopCenter).padding(top = (dismissals.under - 6.dp).coerceAtLeast(0.dp)) else Modifier.align(Alignment.BottomCenter).padding(bottom = TAB_BAR),
    )
}

/** Material's own. */
private val TAB_BAR = 80.dp
