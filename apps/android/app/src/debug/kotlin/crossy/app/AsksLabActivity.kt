// The asks lab, debug builds only: asking one person about one clue, and being asked (design/solve/ASKING.md), on the
// app's own screens over made-up people, for review and screenshots without a backend. Whoever is asked is asked.
// Not a product surface: the release build never carries it.
//
//   adb shell am start -n party.crossy.app/crossy.app.AsksLabActivity --es at room
//     --es at      room (default) | home | notice
//     --es mode    light | dark
//     --ez hard true     long names
//     --es asked   room: marked, two clues wait; now, somebody asks after two seconds; many, two people about one clue and one about another; filled, a clue that is filled in
//   In the room, hold a square.

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.protocol.AccountFeature
import crossy.protocol.AskNotification
import crossy.protocol.AskedNotice
import crossy.protocol.AskedRoom
import crossy.protocol.Asker
import crossy.protocol.Asks
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.Clues
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.PlayerDisconnectedMessage
import crossy.protocol.RoomAsks
import crossy.protocol.ServerMessage
import crossy.ui.ArrivalFailure
import crossy.ui.CrossyTheme
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.RoomShelfCounts
import crossy.ui.RoomsListScreen
import crossy.ui.ShareSheet
import crossy.ui.ShareSheetLink
import crossy.ui.around.AroundRoom
import crossy.ui.asks.AskDismissals
import crossy.ui.asks.AskHomeModel
import crossy.ui.asks.AskHomePort
import crossy.ui.asks.AskPort
import crossy.ui.asks.AskRoomModel
import crossy.ui.asks.AsksAnswer
import crossy.ui.copy.CopyRuntime
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.rememberCrewInvite
import crossy.ui.groundFor
import java.time.Instant
import kotlinx.coroutines.delay

class AsksLabActivity : ComponentActivity() {
    private val fixture by lazy { FixtureCrews("three", hardNames = intent.getBooleanExtra("hard", false)) }

    private fun ask(clue: ClueName, by: String, text: String, wasFilled: Boolean = false) =
        ClueAsk(clue, text, Asker(by, fixture.nameOf(by), null, slot = fixture.colorOf(by).drop(1).toInt(16)), Instant.now().toString(), wasFilled)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val at = intent.getStringExtra("at") ?: "room"
        if (at == "notice") {
            // After the app has come to the front with nobody signed in, which takes every notification away.
            val notice = AskNotification(
                "lab", ClueName(36, Direction.DOWN), Instant.now().toString(), sounds = true,
                title = "${fixture.nameOf("maya")} asked you about 36 Down", body = "Sharp turn",
            )
            window.decorView.postDelayed({ (application as CrossyApplication).phone.show(notice) }, 1_500)
        }
        val room = if (at == "room") CrewsLabRoom(assets, listOf("maya", "theo", "priya"), fixture, isFinished = false, isUnderWay = true) else null
        val puzzle = room?.puzzle?.worded()
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            SystemBarsFollow(ground.isDark)
            val scope = rememberCoroutineScope()
            val crews = remember { CrewsModel(fixture, scope) }
            val dismissals = remember { AskDismissals(scope, places = crews.places) { _, _, _ -> true } }
            LaunchedEffect(Unit) {
                crews.stand(CrewsScreen.Home)
                crews.inFront(true)
                if (at == "room") crews.account(FixtureCrews.YOU, listOf(AccountFeature.CREWS), name = "Ada Lovelace")
            }
            CrossyTheme(ground) {
                CrewsAround(crews) {
                    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
                        if (room != null && puzzle != null) {
                            val notices = remember { RoomNoticeModel(crews.places, "lab") }
                            val across = puzzle.clues.across
                            val open = ClueName(across[0].number, Direction.ACROSS)
                            val other = ClueName(across[7].number, Direction.ACROSS)
                            val waits = when (intent.getStringExtra("asked")) {
                                "marked" -> listOf(ask(open, "maya", ""), ask(other, "theo", ""), ask(other, "maya", ""))
                                "filled" -> listOf(ask(open, "maya", "", wasFilled = true))
                                else -> emptyList()
                            }
                            val asks = remember { AskRoomModel(LabRoomAsks(waits), scope, gameId = "lab", dismissals = dismissals).also { it.say = notices::post } }
                            asks.crews = crews.known
                            LaunchedEffect(Unit) {
                                for (id in listOf("maya", "priya")) room.store.receive(ServerMessage.PlayerDisconnected(PlayerDisconnectedMessage(id)))
                                delay(2_000)
                                fun asks(by: String, clue: ClueName) = room.store.receive(ServerMessage.Asked(AskedNotice(by, clue, Instant.now().toString())))
                                val asked = intent.getStringExtra("asked")
                                if (asked == "many") {
                                    asks("theo", ClueName(across[9].number, Direction.ACROSS))
                                    asks("priya", other)
                                }
                                if (asked == "now" || asked == "many") asks("maya", other)
                            }
                            // Inviting a crew from the room, with what the room says of it.
                            var shares by remember { mutableStateOf(false) }
                            val finish = remember { CrewFinishRoom(crews, "lab", "Tuesday Mini", CrewRoom(null, isOver = false), onNext = {}, onCrew = {}) }
                            val invite = rememberCrewInvite(finish, room.store, puzzle, isOut = { false }, notices)
                            RoomScreen(
                                room.store, puzzle, "Loose Change", notices = notices, asks = asks, supportsRoomCheck = true, onShare = { shares = true },
                                gameId = "lab", around = remember { AroundRoom(opensAs = null, colours = FixtureColours(room.store, null, null).port) },
                            )
                            if (shares) ShareSheet(
                                ground = ground, code = "K7M2QX9P", link = remember { ShareSheetLink("https://crossy.ing/j/K7M2QX9P", GameStatus.ONGOING, null) },
                                onSystemShare = {}, onCopyLink = { notices.post(RoomNotice.LINK_COPIED) }, onDismiss = { shares = false }, crews = invite,
                            )
                        } else if (at == "home") {
                            val asks = remember { AskHomeModel(LabHomeAsks(homeAsks()), scope, dismissals = dismissals) }
                            LaunchedEffect(Unit) {
                                asks.account(isSignedIn = true)
                                asks.stand(isHome = true)
                                asks.inFront(true)
                            }
                            RoomsListScreen(
                                games = remember { LabLists.rooms(RoomShelfCounts(5, 1, 0)) }, ground = ground, isLoading = false, isRefreshing = false, error = null,
                                onOpen = {}, onRefresh = {}, onLoadMore = {}, onJoinByCode = {}, onCreate = {}, onOpenDemo = {},
                                crews = CrewsOnRooms(crews, {}, { _, _ -> }, { _, _ -> }, {}), asks = asks,
                            )
                        }
                    }
                }
            }
        }
    }

    /** The fixture's clues have no words. */
    private fun ClientPuzzle.worded(): ClientPuzzle {
        val words = listOf("Sharp turn", "It may be drawn at the end of a long, hard-fought game", "Cat's cry", "Tea, in Tours", "Not at home", "Long story")
        fun List<Clue>.worded() = mapIndexed { i, clue -> clue.copy(text = words[i % words.size]) }
        return copy(clues = Clues(clues.across.worded(), clues.down.worded()))
    }

    private fun homeAsks(): List<AskedRoom> {
        val one = ask(ClueName(36, Direction.DOWN), "maya", "Sharp turn")
        val two = ask(ClueName(6, Direction.ACROSS), "theo", "It may be drawn at the end of a long, hard-fought game")
        fun room(gameId: String, title: String, inRoom: Boolean, vararg asks: ClueAsk) = AskedRoom(
            CrewPuzzleFace(gameId, title, 5, 5, listOf("..#..", ".....", "#...#", ".....", "..#..")), name = null, inRoom = inRoom, muted = false, asks = asks.toList(),
        )
        return listOf(room("out", "Tuesday Mini", false, one), room("lab-0", "", true, two), room("lab-1", "", true, one, two), room("lab-4", "", true, one))
    }
}

private class LabRoomAsks(private val waits: List<ClueAsk>) : AskPort {
    override suspend fun waiting() = RoomAsks(muted = false, asks = waits)
    override suspend fun ask(userId: String, clue: ClueName, filled: Boolean?): ArrivalFailure? {
        delay(250)
        return null
    }
    override suspend fun visited(clue: ClueName, askedAt: String) = true
    override suspend fun mute(muted: Boolean) = true
}

private class LabHomeAsks(private val rooms: List<AskedRoom>) : AskHomePort {
    override suspend fun asks(tag: String?) = AsksAnswer.Listed(Asks(rooms), null)
    override suspend fun join(gameId: String): ArrivalFailure? {
        delay(400)
        return ArrivalFailure("ASK_ENDED")
    }
    override suspend fun mute(muted: Boolean, gameId: String) = true
}
