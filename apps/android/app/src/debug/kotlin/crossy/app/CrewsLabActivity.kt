// The crews lab, debug builds only: Rooms, Puzzles, a crew's page, the crew's link and New game on made-up
// crews (FixtureCrews), for review and screenshots without a backend. The screens are the app's own and
// answer presses. Not a product surface: the release build never carries it.
//
//   adb shell am start -n dev.crossy.android/crossy.app.CrewsLabActivity --es state one
//     --es state   empty | none | one | three | unnamed | question | solved | passed | quiet | arriving
//     --es at      rooms (default) | puzzles | crew | link | newGame | room | finish | settings
//     --es with    room and finish: who else is in it, by id (maya,theo,priya)
//     --es came    room: started (default) | joined
//     --es crew    the crew whose page opens (sun)
//     --es token   the link's last letter: R replaced, N not found, F full, D denied on Join
//     --ez signedOut true   the link as somebody signed out sees it
//     --es at settings, --es plan   none (default) | new | regular | used | bar | loading | failed
//     --ei people 4, --es name long|none, --ez hard true   the first crew

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.protocol.AccountFeature
import crossy.protocol.CrewToken
import crossy.protocol.PuzzleSummary
import crossy.ui.AccountIdentity
import crossy.ui.AccountProvider
import crossy.ui.CrossyTheme
import crossy.ui.PuzzlesScreen
import crossy.ui.RoomShelfCounts
import crossy.ui.RoomsListScreen
import crossy.ui.SettingsScreen
import crossy.ui.SolvingPrefs
import crossy.ui.copy.CopyRuntime
import crossy.ui.RoomScreen
import crossy.ui.crews.CrewDestination
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.CrewLinkSheet
import crossy.ui.crews.CrewLinkSignIn
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.NewGameSheet
import crossy.ui.crews.NextGame
import crossy.ui.crews.hasChoice
import crossy.ui.groundFor
import crossy.ui.plan.PlanCardPlace
import crossy.ui.plan.PlanModel
import crossy.ui.plan.PlanOnSettings
import crossy.ui.plan.standing
import kotlinx.coroutines.launch

class CrewsLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val fixture = FixtureCrews(
            state = intent.getStringExtra("state") ?: "none",
            count = intent.getIntExtra("people", 4),
            name = intent.getStringExtra("name"),
            hardNames = intent.getBooleanExtra("hard", false),
        )
        val at = intent.getStringExtra("at") ?: "rooms"
        val opens = intent.getStringExtra("crew") ?: "sun"
        val token = CrewToken.of("mM3nq0aVt8Lx2cYb7RkQz" + (intent.getStringExtra("token") ?: "A"))
        val isSignedOut = intent.getBooleanExtra("signedOut", false)

        val people = (intent.getStringExtra("with") ?: "maya,theo,priya").split(",")
        val room = if (at == "room" || at == "finish") CrewsLabRoom(assets, people, fixture, isFinished = at == "finish") else null
        val arrival = if (intent.getStringExtra("came") == "joined") CrewsArrival.JOINED else CrewsArrival.STARTED

        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            SystemBarsFollow(ground.isDark)
            val scope = rememberCoroutineScope()
            val crews = remember { CrewsModel(fixture, scope) }
            val plan = remember { PlanModel(FixturePlan(intent.getStringExtra("plan") ?: "none"), scope) }
            var tab by remember { mutableStateOf(if (at == "puzzles" || at == "newGame") ShellTab.PUZZLES else ShellTab.ROOMS) }
            var page by remember { mutableStateOf(opens.takeIf { at == "crew" }) }
            var next by remember { mutableStateOf<NextGame?>(null) }
            var choosing by remember { mutableStateOf<PuzzleSummary?>(null) }
            var link by remember { mutableStateOf(token.takeIf { at == "link" }) }
            val games = remember { LabLists.rooms(RoomShelfCounts(3, 2, 0)) }
            val puzzles = remember { LabLists.puzzles(6) }

            crews.onGo = { to -> if (to is CrewDestination.CrewPage) page = to.crewId }
            crews.onShowInvitations = { tab = ShellTab.ROOMS }
            LaunchedEffect(Unit) {
                crews.account(FixtureCrews.YOU, listOf(AccountFeature.CREWS))
                if (intent.hasExtra("plan")) plan.account(FixtureCrews.YOU, listOf(AccountFeature.SLOP), isGuest = false)
                if (at == "newGame") choosing = puzzles.first()
            }
            var inRoom by remember { mutableStateOf(room != null) }
            LaunchedEffect(room) { room?.fill() }
            val covered = choosing != null || link != null
            val stands = when {
                inRoom -> CrewsScreen.Room("lab")
                page != null -> CrewsScreen.Elsewhere("crew $page", covered)
                tab == ShellTab.PUZZLES -> CrewsScreen.Elsewhere(CrewsScreen.PUZZLES, covered)
                covered -> CrewsScreen.Elsewhere("rooms", covered = true)
                else -> CrewsScreen.Home
            }
            LaunchedEffect(stands) { crews.stand(stands) }
            LifecycleStartEffect(Unit) {
                crews.inFront(true)
                plan.inFront(true)
                onStopOrDispose {
                    crews.inFront(false)
                    plan.inFront(false)
                }
            }
            val start: (String) -> Unit = {
                next = NextGame(it)
                page = null
                tab = ShellTab.PUZZLES
            }

            CrossyTheme(ground) {
                CrewsAround(crews) {
                    Box(
                        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)
                            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top)),
                    ) {
                        if (room != null && inRoom) {
                            Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))) {
                                RoomScreen(
                                    store = room.store, puzzle = room.puzzle, roomName = "Loose Change", endgame = room.endgame,
                                    crewArrival = remember { if (at == "room") arrival.inRoom(fixture.sunday, FixtureCrews.YOU) else null },
                                    crewFinish = remember {
                                        CrewFinishRoom(
                                            crews, "lab", crew = null,
                                            onNext = {
                                                next = it
                                                tab = ShellTab.PUZZLES
                                                inRoom = false
                                            },
                                            onCrew = {
                                                page = it
                                                inRoom = false
                                            },
                                        )
                                    },
                                    onShareCard = {},
                                )
                            }
                            return@Box
                        }
                        if (at == "settings") {
                            var solving by remember { mutableStateOf(SolvingPrefs.DEFAULT) }
                            return@Box SettingsScreen(
                                identity = AccountIdentity(FixtureCrews.YOU, "Priya", AccountProvider.APPLE),
                                solving = solving, onSolvingChange = { solving = it }, onSignOut = {}, onDone = {},
                                plan = remember { PlanOnSettings(plan) { "Couldn't load this game." } },
                            )
                        }
                        BackHandler(enabled = page != null) { page = null }
                        val shown = page
                        if (shown != null) {
                            CrewHost(shown, crews, onRoom = {}, onStart = start, onHome = { page = null })
                        } else ShellFrame(tab, { tab = it }, crews, plan, PlanCardPlace.stands(stands, crews.standing)) { selected ->
                            if (selected == ShellTab.ROOMS) {
                                RoomsListScreen(
                                    games = games, ground = ground, isLoading = false, isRefreshing = false, error = null, onOpen = {},
                                    onRefresh = { scope.launch { crews.reload() } }, onLoadMore = {}, onJoinByCode = {}, onCreate = {}, onOpenDemo = {},
                                    crews = CrewsOnRooms(crews, { page = it }, { _, _ -> }, start),
                                )
                            } else {
                                PuzzlesScreen(
                                    puzzles = puzzles, ground = ground, isLoading = false, isRefreshing = false, error = null, startingId = null,
                                    startFailures = emptyMap(), onStart = { if (crews.hasChoice(next)) choosing = it }, onRefresh = {}, onLoadMore = {},
                                    onCreate = {}, showsBlocks = true,
                                )
                            }
                        }
                        choosing?.let { puzzle ->
                            NewGameSheet(puzzle, crews, next, onStarted = { _, _ -> choosing = null }, onDismiss = { choosing = null })
                        }
                        link?.let {
                            CrewLinkSheet(
                                it, fixture, if (isSignedOut) CrewLinkSignIn(isBusy = false, onProvider = {}, onOther = { link = null }) else null,
                                onJoined = { crewId ->
                                    link = null
                                    page = crewId
                                },
                                onClose = { link = null },
                            )
                        }
                    }
                }
            }
        }
    }
}
