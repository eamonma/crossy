// The crews lab, debug builds only: Rooms, Puzzles, a crew's page, the crew's link and New game on made-up
// crews (FixtureCrews), for review and screenshots without a backend. The screens are the app's own and
// answer presses. Not a product surface: the release build never carries it.
//
//   adb shell am start -n party.crossy.app/crossy.app.CrewsLabActivity --es state one
//     --es state   empty | none | one | three | unnamed | question | solved | passed | quiet | arriving | making | slop
//     --es at      rooms (default) | puzzles | crew | link | newGame | room | finish | settings
//     --es with    room and finish: who else is in it, by id (maya,theo,priya)
//     --es came    room: started (default) | joined, which has it under way; finish: late, after the puzzle was solved
//     --ez slow true   finish and room: opened on a slow line, the welcome last; a room's server does not say whether it is over
//     --es colour  room: taken or failed, for what a change of colour comes to
//     --es adds    finish: how adding the puzzle goes: one (default), first (another crew was before), not, offline
//     --es puzzle  finish: in, the puzzle is in Sunday crew already; theirs, and the reader may not take it out
//     --es title   finish: long
//     --es crew    the crew whose page opens (sun), or new
//     --es phone   crew and settings: off, as somebody with notifications off sees the page; ask, as one not asked yet
//     --es token   the link's last letter: R replaced, N not found, F full, D denied on Join
//     --ez signedOut true   the link as somebody signed out sees it
//     --es at settings, --es plan   none (default) | new | regular | used | bar | loading | failed
//     --es slop    Slop at one of FixtureSlop's stages, for an account that has it: ask, run, ahead, queued, words,
//                  grid, clues, checks, stopped, unfinished, noCrossword, refused
//     --es at ask | wait | slopLink, --ei pace 6 (seconds to a stage), --es slopCrew sun, --es slopLinkState waiting | on | solved | closed | neverMade | none
//     --es no closed|dayFull|busy|words|offline, --ei left 1, --es as friend, --ei size 15, --es kept kept|name
//     --es filled  how full the board of an invitation's puzzle is: quarter | third | half | twoThirds | threeQuarters | nearly
//     --ei people 4, --es name long|none, --ez hard true   the first crew
//     --ei floor 25   how many puzzles a crew of four or more has solved, in its lists and on its floor; without it the server
//                     has no floor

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
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.protocol.AccountFeature
import crossy.protocol.BoardFilled
import crossy.protocol.RoomCrew
import crossy.protocol.CrewToken
import crossy.protocol.PuzzleSummary
import crossy.protocol.SlopToken
import crossy.ui.AccountIdentity
import crossy.ui.AccountProvider
import crossy.ui.CrossyTheme
import crossy.ui.LiveUpdateSwitch
import crossy.ui.PuzzlesScreen
import crossy.ui.RoomShelfCounts
import crossy.ui.RoomsListScreen
import crossy.ui.SettingsScreen
import crossy.ui.SolvingPrefs
import crossy.ui.around.AroundRoom
import crossy.ui.copy.CopyRuntime
import crossy.ui.RoomLanding
import crossy.ui.RoomScreen
import crossy.ui.ShareCardAct
import crossy.ui.crews.CrewDestination
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.CrewLinkSheet
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.CrewLinkSignIn
import crossy.ui.crews.CrewPageNotifications
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.NewGameSheet
import crossy.ui.crews.NextGame
import crossy.ui.crews.PlayWith
import crossy.ui.crews.hasChoice
import crossy.ui.floor.CrewFloorScreen
import crossy.ui.floor.CrewFloorVisit
import crossy.ui.floor.FloorStage
import crossy.ui.groundFor
import crossy.ui.plan.PlanCardPlace
import crossy.ui.plan.PlanModel
import crossy.ui.plan.PlanOnSettings
import crossy.ui.plan.standing
import crossy.ui.slop.SlopAskScreen
import crossy.ui.slop.SlopLately
import crossy.ui.slop.SlopLatelyRoom
import crossy.ui.slop.SlopLinkSheet
import crossy.ui.slop.SlopModel
import crossy.ui.slop.SlopOnPuzzles
import crossy.ui.slop.SlopPrompt
import crossy.ui.slop.SlopShelf
import crossy.ui.slop.SlopWaitScreen
import crossy.ui.slop.SlopWatch
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private fun phoneSays(state: String?) = CrewPageNotifications(onTurnOn = if (state == "ask") ({}) else null, onSettings = if (state == "off") ({}) else null)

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
            laid = intent.getIntExtra("floor", 0),
            filled = BoardFilled.entries.firstOrNull { it.wire == intent.getStringExtra("filled") },
        )
        intent.getStringExtra("adds")?.let { fixture.adds = it }
        val at = intent.getStringExtra("at") ?: "rooms"
        val opens = intent.getStringExtra("crew") ?: "sun"
        val token = CrewToken.of("mM3nq0aVt8Lx2cYb7RkQz" + (intent.getStringExtra("token") ?: "A"))
        val slopStage = intent.getStringExtra("slop")
        val slopPort = FixtureSlop(
            slopStage ?: "ask", isYours = intent.getStringExtra("as") != "friend", isLarge = intent.getIntExtra("size", 9) == 15,
            no = intent.getStringExtra("no"), left = intent.getIntExtra("left", -1).takeIf { it >= 0 },
            link = intent.getStringExtra("slopLinkState") ?: "waiting", kept = intent.getStringExtra("kept"),
            crewOf = { id -> fixture.brief(id) }, pace = intent.getIntExtra("pace", 6).toDouble(), crew = intent.getStringExtra("slopCrew")?.let(fixture::brief),
        )
        val isSignedOut = intent.getBooleanExtra("signedOut", false)

        val people = (intent.getStringExtra("with") ?: "maya,theo,priya").split(",")
        val came = intent.getStringExtra("came")
        val room = if (at == "room" || at == "finish") {
            CrewsLabRoom(assets, people, fixture, isFinished = at == "finish", isLate = came == "late", isUnderWay = came == "joined", isSlow = intent.getBooleanExtra("slow", false))
        } else null

        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            SystemBarsFollow(ground.isDark)
            val scope = rememberCoroutineScope()
            val crews = remember { CrewsModel(fixture, scope) }
            val plan = remember { PlanModel(FixturePlan(intent.getStringExtra("plan") ?: "none"), scope) }
            val slop = remember {
                val lately = SlopLately(SlopShelf.InMemory())
                if (slopStage != null && slopStage != "ask" && at != "wait") {
                    lately.remember(SlopLatelyRoom(FixtureSlop.ROOM, SlopToken.of(FixtureSlop.TOKEN)!!, mine = true), FixtureCrews.YOU)
                }
                SlopModel(slopPort, scope, lately)
            }
            var asking by remember { mutableStateOf(at == "ask") }
            var waiting by remember { mutableStateOf(false) }
            var landed by remember { mutableStateOf<RoomLanding?>(null) }
            var slopLink by remember { mutableStateOf(SlopToken.of(FixtureSlop.TOKEN).takeIf { at == "slopLink" }) }
            var tab by remember { mutableStateOf(if (at == "ask" || at == "puzzles" || at == "newGame") ShellTab.PUZZLES else ShellTab.ROOMS) }
            var page by remember { mutableStateOf(opens.takeIf { at == "crew" }) }
            var floor by remember { mutableStateOf<Triple<String, FloorStage, CrewFloorVisit>?>(null) }
            val pages = rememberSaveableStateHolder()
            var next by remember { mutableStateOf<NextGame?>(null) }
            var choosing by remember { mutableStateOf<PuzzleSummary?>(null) }
            var link by remember { mutableStateOf(token.takeIf { at == "link" }) }
            val games = remember { LabLists.rooms(RoomShelfCounts(3, 2, 0)) }
            val puzzles = remember { LabLists.puzzles(6) }

            crews.onGo = { to ->
                when (to) {
                    is CrewDestination.CrewPage -> page = to.crewId
                    is CrewDestination.WaitingRoom -> waiting = true
                    is CrewDestination.Room -> Unit
                }
            }
            crews.onShowInvitations = { tab = ShellTab.ROOMS }
            LaunchedEffect(Unit) {
                crews.account(FixtureCrews.YOU, listOf(AccountFeature.CREWS), name = "Ada Lovelace")
                if (intent.hasExtra("plan")) plan.account(FixtureCrews.YOU, listOf(AccountFeature.SLOP), isGuest = false)
                slop.account(FixtureCrews.YOU, listOfNotNull(AccountFeature.SLOP.takeIf { slopStage != null }))
                waiting = at == "wait"
                if (at == "newGame") choosing = puzzles.first()
            }
            var inRoom by remember { mutableStateOf(room != null) }
            LaunchedEffect(room) { room?.fill() }
            val covered = choosing != null || link != null || slopLink != null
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
                            .then(if (asking || waiting || floor != null) Modifier else Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))),
                    ) {
                        if (waiting) {
                            SystemBarsFollow(isDark = true)
                            BackHandler { waiting = false }
                            return@Box SlopWaitScreen(
                                remember { slop.room(FixtureSlop.ROOM) }, onLeave = { waiting = false }, onGone = { waiting = false }, onShare = {},
                                load = { delay(300); null },
                                onRoom = { _, start ->
                                    landed = RoomLanding(start)
                                    waiting = false
                                },
                            )
                        }
                        landed?.let { landing ->
                            Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))) {
                                RoomScreen(remember { slopLabStore() }, FixtureSlop.PUZZLE, "Honk for Service", landing = landing, onShare = {})
                            }
                            return@Box
                        }
                        if (asking) {
                            SystemBarsFollow(isDark = true)
                            BackHandler { asking = false }
                            return@Box SlopAskScreen(
                                remember { SlopPrompt(slop, crews, intent.getStringExtra("crew")) }, plan, onRoom = { asking = false; waiting = true }, onPlan = {},
                                onBack = { asking = false },
                            )
                        }
                        if (room != null && inRoom) {
                            Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))) {
                                RoomScreen(
                                    store = room.store, puzzle = room.puzzle, roomName = "Loose Change", endgame = room.endgame, fetchAnalysis = { room.analysis }, me = FixtureCrews.YOU,
                                    endingUnsaid = intent.getBooleanExtra("slow", false) && at == "room",
                                    around = remember {
                                        val crew = fixture.brief("sun")?.takeIf { intent.hasExtra("puzzle") }
                                        AroundRoom(opensAs = "lab".takeIf { at == "room" }, colours = FixtureColours(room.store, intent.getStringExtra("colour"), crew).port)
                                    },
                                    crewFinish = remember {
                                        CrewFinishRoom(
                                            crews, "lab", title = if (intent.getStringExtra("title") == "long") "The Longest Tuesday Crossword Anybody Here Has Seen" else "Tuesday Mini",
                                            room = CrewRoom(
                                                fixture.brief("sun")?.takeIf { intent.hasExtra("puzzle") }?.let { RoomCrew(it, canRemovePuzzle = intent.getStringExtra("puzzle") == "in") },
                                                joinedAt = (people + FixtureCrews.YOU).associateWith { "2026-01-01T00:00:00.000Z" },
                                            ),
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
                                    shareCard = remember { ShareCardAct(scope) {} },
                                )
                            }
                            return@Box
                        }
                        if (at == "settings") {
                            var solving by remember { mutableStateOf(SolvingPrefs.DEFAULT) }
                            var keepsRoom by remember { mutableStateOf(true) }
                            return@Box SettingsScreen(
                                identity = AccountIdentity(FixtureCrews.YOU, "Priya", AccountProvider.APPLE),
                                solving = solving, onSolvingChange = { solving = it }, onSignOut = {}, onDone = {},
                                plan = remember { PlanOnSettings(plan) { "Couldn't load this game." } },
                                liveUpdates = LiveUpdateSwitch(
                                    isOn = keepsRoom && intent.getStringExtra("phone") == null, isOffInSystem = intent.getStringExtra("phone") == "off",
                                    onChange = { keepsRoom = it }, onOpenSystemSettings = {},
                                ),
                            )
                        }
                        BackHandler(enabled = page != null) { page = null }
                        val shown = page
                        val laid = floor
                        if (laid != null) {
                            CrewFloorScreen(laid.first, crews, laid.second, onSolved = { _, _ -> }, onBack = { floor = null }, comesFor = laid.third)
                            DisposableEffect(laid) { onDispose { laid.second.close() } }
                        } else if (shown != null) {
                            pages.SaveableStateProvider(shown) { CrewHost(shown, crews, onRoom = {}, onWait = { waiting = true }, onStart = start, onHome = { page = null }, notifications = phoneSays(intent.getStringExtra("phone")), onFloor = { crew, comesFor -> floor = Triple(crew, FloorStage(this@CrewsLabActivity), comesFor) }) }
                        } else ShellFrame(tab, { tab = it }, crews, plan, PlanCardPlace.stands(stands, crews.standing)) { selected ->
                            if (selected == ShellTab.ROOMS) {
                                RoomsListScreen(
                                    games = games, ground = ground, isLoading = false, isRefreshing = false, error = null, onOpen = {},
                                    onRefresh = { scope.launch { crews.reload() } }, onLoadMore = {}, onJoinByCode = {}, onCreate = {}, onOpenDemo = {},
                                    crews = CrewsOnRooms(
                                        crews, { page = it }, { _, _ -> }, { crew, making -> scope.launch { crews.enter(making, crew.crewId) } }, start,
                                    ),
                                )
                            } else {
                                SlopWatch(slop)
                                PuzzlesScreen(
                                    places = crews.places,
                                    puzzles = puzzles, ground = ground, isLoading = false, isRefreshing = false, error = null, startingId = null,
                                    startFailures = emptyMap(), onStart = { if (crews.hasChoice(next)) choosing = it }, onRefresh = {}, onLoadMore = {},
                                    onCreate = {}, showsBlocks = true, playWith = PlayWith(crews, next) { _, _ -> }, slop = SlopOnPuzzles(slop, onAsk = { asking = true }, onRoom = { waiting = true }, onGame = {}),
                                    onStudio = {},
                                )
                            }
                        }
                        choosing?.let { puzzle ->
                            NewGameSheet(puzzle, crews, next, onStarted = { _, _ -> choosing = null }, onDismiss = { choosing = null })
                        }
                        slopLink?.let {
                            SlopLinkSheet(
                                it, slopPort, if (isSignedOut) CrewLinkSignIn(isBusy = false, onProvider = {}, onOther = { slopLink = null }) else null,
                                onJoined = { slopLink = null; waiting = true }, onClose = { slopLink = null },
                            )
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
