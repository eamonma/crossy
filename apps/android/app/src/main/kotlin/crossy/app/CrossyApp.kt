// The app shell and navigation (ARCHITECTURE.md §1: the CRUD shell as plain per-screen state).
// A tiny hand-rolled nav (no nav library earns its weight yet, mirroring the repo's "no
// orchestrator until it hurts"): one screen enum, one when. Each host owns its screen's data
// fetch and intents, calling the composition root's AppSession; the :ui screens stay pure
// functions of that state. A live room runs a GameStore under :session's SessionDriver; the demo
// room runs the scripted transport (RoomTransport.kt), no server.

package crossy.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.api.ApiPage
import crossy.api.CrossyApiClient
import crossy.api.AuthProvider
import crossy.api.CrossyApiError
import crossy.api.EndgameRoutes
import crossy.api.PictureShelf
import crossy.api.ShareCard
import crossy.app.files.rememberFileChooser
import crossy.app.liveroom.LiveRoomsInApp
import crossy.app.liveroom.liveRoomFacts
import crossy.app.notifications.NotificationsInApp
import crossy.protocol.AnalysisView
import crossy.protocol.ClientPuzzle
import crossy.protocol.ClueName
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.CreateGameRequest
import crossy.protocol.CrewNotification
import crossy.protocol.ErrorCode
import crossy.protocol.GameEnding
import crossy.protocol.GameSummary
import crossy.protocol.GameView
import crossy.protocol.JoinedSlop
import crossy.protocol.MeResponse
import crossy.protocol.Participant
import crossy.protocol.PuzzleSummary
import crossy.protocol.Role
import crossy.session.SessionDriver
import crossy.session.WebSocketTransport
import crossy.store.GameStore
import crossy.ui.ArrivalCopy
import crossy.ui.ArrivalFailure
import crossy.ui.CreateGameScreen
import crossy.ui.CrossyTheme
import crossy.ui.DelayedProgressIndicator
import crossy.ui.DevAffordances
import crossy.ui.DeleteAccountResult
import crossy.ui.DisplayNameOnboardingModel
import crossy.ui.DisplayNameOnboardingScreen
import crossy.ui.DisplayNameOutcome
import crossy.ui.EmailOtpStep
import crossy.ui.GridGround
import crossy.ui.LiveUpdateSwitch
import crossy.ui.crews.CrewsScreen
import crossy.ui.currentGround
import crossy.ui.ColoursControl
import crossy.ui.groundFor
import crossy.design.IdentityRoster
import crossy.ui.CodeAnswer
import crossy.ui.CodeBottomSheet
import crossy.ui.CodeScannerFeed
import crossy.ui.CodeSheetKind
import crossy.ui.ScreensCall
import crossy.ui.ScreensModel
import crossy.ui.ScreensPort
import crossy.protocol.ScreenSeatView
import crossy.ui.KickedExit
import crossy.ui.LegalPage
import crossy.ui.ReactionSetEditorModel
import crossy.ui.ReactionSetOutcome
import crossy.ui.PuzzlesScreen
import crossy.ui.RoomAnalysis
import crossy.ui.RoomLanding
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomPuzzleFacts
import crossy.ui.RoomScreen
import crossy.ui.RosterAvatars
import crossy.ui.files.FilesAtSignIn
import crossy.ui.files.FilesOnPage
import crossy.ui.files.PuzzleFilesModel
import crossy.ui.inplace.PageSays
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import crossy.ui.rememberSolveHapticPlayer
import crossy.ui.roomName
import crossy.ui.RoomShelfCounts
import crossy.ui.RoomsListScreen
import crossy.ui.SelfPuck
import crossy.store.endgame.RoomOpening
import crossy.ui.SettingsLoading
import crossy.ui.SettingsScreen
import crossy.ui.ShareCardAct
import crossy.ui.ShareInvite
import crossy.ui.ShareSheet
import crossy.ui.ShareSheetLink
import crossy.ui.SolvedShareLink
import crossy.ui.SignInProvider
import crossy.ui.SignInScreen
import crossy.ui.AccountIdentity
import crossy.ui.AccountProvider
import crossy.ui.AppVersion
import crossy.ui.displayNameErrorCopy
import crossy.ui.around.AroundRoom
import crossy.ui.asks.AskHomeModel
import crossy.ui.copy.Copy
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import crossy.ui.crews.CrewBanner
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewDestination
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.CrewLinkSheet
import crossy.ui.crews.CrewLinkSignIn
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.LocalCrewAvatars
import crossy.ui.crews.NewGameSheet
import crossy.ui.crews.NewGameModel
import crossy.ui.crews.NextGame
import crossy.ui.crews.NotificationAskSheet
import crossy.ui.crews.NotificationReason
import crossy.ui.crews.PlayWith
import crossy.ui.crews.hasChoice
import crossy.ui.crews.rememberCrewInvite
import crossy.ui.floor.CrewFloorScreen
import crossy.ui.floor.CrewFloorVisit
import crossy.ui.floor.FloorStage
import crossy.ui.plan.LocalPageFoot
import crossy.ui.plan.PlanCard
import crossy.ui.plan.PlanCardPlace
import crossy.ui.plan.PlanModel
import crossy.ui.plan.PlanOnSettings
import crossy.ui.plan.standing
import crossy.ui.slop.SlopAskScreen
import crossy.ui.slop.SlopLinkSheet
import crossy.ui.slop.SlopOnPuzzles
import crossy.ui.slop.SlopPrompt
import crossy.ui.slop.SlopWatch
import crossy.ui.ReactionPolicy
import crossy.ui.toColor
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal sealed interface Screen {
    data object SignIn : Screen
    // The signed-in gate: load GET /me, then route to onboarding (needsName) or the shell. Onboarding
    // fires here, before any game exists (docs/design/name-onboarding §7), so the client holds no
    // naming policy: the server-computed needsName decides.
    data object Arrival : Screen
    data class Onboarding(val prefill: String) : Screen
    // The signed-in home: the two-tab shell (Rooms / Puzzles). The selected tab lives in CrossyApp so
    // it survives a room round trip; this is the marker that renders the shell.
    data object Shell : Screen
    // Settings, opened from your puck at the top of Rooms, or from Slop's poster for the plan. Back returns
    // to whichever it was.
    data class Settings(val from: Screen = Shell) : Screen
    data object Create : Screen
    // wsUrl null = no live socket (the demo room): the room runs on the scripted transport.
    // inviteCode null = nothing to share (the demo room carries no code). The room presents
    // full-screen OVER the tab shell (iOS pushes it into the tab's stack and hides the tab bar; the
    // shell is a distinct screen here, so the tabs are simply not composed while a room is live).
    data class Room(
        val puzzle: ClientPuzzle,
        val name: String?,
        val demo: Boolean,
        // The game's REST id, the §12 operations' key (abandon, kick, role change). Null for the demo
        // room, which supports none of them (their affordances no-op or hide there).
        val gameId: String? = null,
        val wsUrl: String? = null,
        val inviteCode: String? = null,
        // The REST game view's roster (the seeded-birth rule, DESIGN.md §4, §12): the room's members
        // recorded at open time so the store seeds the players pill true from the first frame, before
        // the socket's welcome lands. Empty for the demo room (no REST view) and for a code-join with
        // no view yet; the welcome remains the authority and overwrites it (GameStore.seedRoster).
        val roster: List<Participant> = emptyList(),
        // Whether the game is over, as its first answer said it or whatever was pressed to come here did (the
        // seeded-birth rule, DESIGN.md §4, §12). The store is born with it, so a room that is over opens
        // finished; the welcome remains the authority.
        val ending: GameEnding = GameEnding.Ongoing,
        // How the room was opened: as it stands, or (Watch replay) with its replay playing from the
        // top. The endgame takes it once.
        val opening: RoomOpening = RoomOpening.ROOM,
        // Where back goes: the page the room was opened from.
        val from: Screen = Shell,
        // The crew the room is of, for somebody in it, and who had come when the room was opened.
        val crew: CrewRoom = CrewRoom(),
        val puzzleFacts: RoomPuzzleFacts = RoomPuzzleFacts(),
        // How the person came in, where it was from their crews.
        val arrival: CrewsArrival? = null,
        // The waiting room this room has grown out of left its board where it stands.
        val landing: RoomLanding? = null,
        // The clue somebody was asked about, for the room to open on (design/solve/ASKING.md A18).
        val askedAbout: ClueName? = null,
    ) : Screen

    /** A crew's page, over Rooms. */
    data class Crew(val crewId: String) : Screen

    /** A crew's solved puzzles round its table, over the crew's page. The floor itself is in [stage], and is as it was
     *  when somebody comes back from a room opened over it. */
    data class CrewFloor(val crewId: String, val stage: FloorStage, val comesFor: CrewFloorVisit = CrewFloorVisit.Puzzles) : Screen

    /** Slop's poster, over Puzzles, with what is typed on it. */
    data class SlopAsk(val prompt: SlopPrompt) : Screen

    /** A Slop waiting room, over the page it was opened from. */
    data class SlopWait(val roomId: String, val from: Screen = Shell) : Screen

    /** The Studio, over Puzzles, or over the gate of somebody who has no network as the app starts. `puzzleId`: the puzzle to
     *  begin on. */
    data class Studio(val puzzleId: String? = null, val from: Screen = Shell) : Screen
}

/** How long a message that leads somewhere stands, before the reader's own accessibility timeout lengthens it. */
private const val HEADING_LEADS_MS = 10_000L

/** Slop's pages, a crew's floor and the Studio are painted to the edges, and read the insets of the system bars themselves. */
private val Screen.isPainted: Boolean get() = this is Screen.SlopAsk || this is Screen.SlopWait || this is Screen.CrewFloor || this is Screen.Studio

/** The floor somebody will come back to, from here or from the rooms opened over it. */
internal val Screen.floor: FloorStage?
    get() = when (this) {
        is Screen.CrewFloor -> stage
        is Screen.Room -> from.floor
        is Screen.SlopWait -> from.floor
        else -> null
    }

/** The crew whose page somebody will come back to, from here or from what is opened over it. */
internal val Screen.crewPage: String?
    get() = when (this) {
        is Screen.Crew -> crewId
        is Screen.CrewFloor -> crewId
        is Screen.Room -> from.crewPage
        is Screen.SlopWait -> from.crewPage
        else -> null
    }

/** Where system back goes from this screen, or null when back is the system's (the gates and the
 *  shell home, where leaving the app is the platform's call). A room, Join and New game sit over the
 *  shell, so back returns to it, the way iOS pops a room off its tab's stack. A handler composed
 *  inside a screen (a sheet, the vote card, a Settings page) registers later and wins first. */
internal fun Screen.backDestination(): Screen? = when (this) {
    is Screen.Room -> from
    is Screen.Settings -> from
    is Screen.SlopWait -> from
    is Screen.Studio -> from
    is Screen.CrewFloor -> Screen.Crew(crewId)
    Screen.Create, is Screen.Crew, is Screen.SlopAsk -> Screen.Shell
    Screen.SignIn, Screen.Arrival, is Screen.Onboarding, Screen.Shell -> null
}

/** The signed-in shell's two places, named by their tabs. Held in CrossyApp so a room round trip
 *  returns to the tab it was opened from. Settings is no tab: your puck at the top of Rooms opens it. */
internal enum class ShellTab { ROOMS, PUZZLES }

/** The REST game view's membership as a seed roster (mirrors iOS RoomMapping.roster): each member is
 *  the roster, not presence, so it seeds not-yet-heard-from (`connected = false`). Their names and colours
 *  come with the view once the game is over (§12), which is what draws a finished board before the welcome;
 *  while it is being solved the players pill falls back to the identity-hash color, the same fallback RoomBar
 *  already uses. The welcome overwrites all of it when it lands. */
internal fun GameView.seedRoster(): List<Participant> =
    members.map {
        Participant(
            userId = it.userId,
            displayName = it.displayName.orEmpty(),
            color = it.color.orEmpty(),
            role = it.role,
            connected = false,
            avatarUrl = it.avatarUrl,
        )
    }

/** Who solved each square first, for the room (AAD-2: the composition root owns the wire->render
 *  translation, keeping :ui out of the REST ring). The wire `owners` map is string-keyed (JSON object
 *  keys); `ownersByCell` parses them to cell indices. INV-6: the view carries userIds, cells, keys and
 *  numbers only. */
internal fun analysisFromView(view: AnalysisView): RoomAnalysis = RoomAnalysis(owners = view.ownersByCell)

@Composable
fun CrossyApp(
    session: AppSession,
    factory: RoomTransportFactory,
    redirects: OAuthRedirects,
    pendingLinks: PendingLinks = PendingLinks(),
    phone: NotificationsInApp,
    away: LiveRoomsInApp,
    files: PuzzleFilesModel,
    pictures: PictureShelf,
    studio: StudioInApp,
) {
    // The colours (Settings, Colours), one store for the whole app: Appearance's mode and the day or
    // night theme it picks build the shell's ground, CrossyTheme provides it to every screen, and a
    // choice repaints the app in place.
    val themeStore = rememberThemeSettingsStore()
    val ground = groundFor(themeStore.choice)
    // A cold start with a restored session (MainActivity called session.restore()) skips SignIn and
    // opens at the Arrival gate, which loads /me and routes on to Rooms; a signed-out start begins at
    // SignIn as before. Read once at composition, the initial route only: sign-out flips back to
    // SignIn by setting the screen explicitly.
    var screen by remember {
        mutableStateOf<Screen>(if (session.isSignedIn) Screen.Arrival else Screen.SignIn)
    }
    // Slop's pages are dark behind the status bar whatever the theme is, and the poster down to its foot.
    SystemBarsFollow(ground.isDark || screen is Screen.SlopAsk, isDarkAbove = ground.isDark || (screen.isPainted && screen !is Screen.CrewFloor))
    // The selected shell tab, held here (not inside the shell) so a room round trip returns to the
    // tab it was opened from: opening a room sets screen = Room (the shell leaves composition), and
    // the exit sets screen = Shell with this tab still standing (iOS's per-tab return). Reset to
    // Rooms on sign-out, so the next sign-in lands home.
    var tab by remember { mutableStateOf(ShellTab.ROOMS) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    // The caller's personal reaction set (Wave 8.5; D25), held at the shell root so it survives across
    // screens: seeded from GET /me at arrival (null = the default five), updated when Settings saves,
    // and threaded to the room's send fan. Held here rather than in the room so a Settings edit is
    // reflected the NEXT time a room is entered (live mid-room propagation is not required).
    var reactionSet by remember { mutableStateOf<List<String>?>(null) }
    // Who is signed in, from GET /me at arrival: the puck at the top of Rooms.
    var me by remember { mutableStateOf<MeResponse?>(null) }
    // Join a room, a sheet over the shell while non-null: the code it opens with (an invite link's,
    // which then sends itself; empty for a hand-tapped Join).
    var joinPrefill by remember { mutableStateOf<String?>(null) }
    // The puzzle a play link named, or the one a file had, waiting for the Puzzles tab to bring its card into
    // view, or for New game to choose it; cleared once the page has looked for it, so a later visit never rings
    // it again.
    var puzzleToShow by remember { mutableStateOf<String?>(null) }
    // Who the next game is for, chosen on a crew's page before a puzzle was.
    var nextGame by remember { mutableStateOf<NextGame?>(null) }
    // The New game sheet stands over Puzzles.
    var isChoosing by remember { mutableStateOf(false) }
    // A crew's link put by while somebody signs in another way.
    var linkWaits by remember { mutableStateOf(false) }
    // A sign-in begun from a crew's link, for Sign in to carry out.
    var linkProvider by remember { mutableStateOf<SignInProvider?>(null) }
    val takesLinks = !linkWaits && screen != Screen.Arrival && screen !is Screen.Onboarding
    val showsCrewLink = pendingLinks.crew != null && takesLinks
    val showsSlopLink = pendingLinks.slop != null && !showsCrewLink && takesLinks
    // The app's own question about notifications, while it is up.
    var notificationAsk by remember { mutableStateOf<NotificationReason?>(null) }
    val standsOn = crewsScreen(
        screen, tab == ShellTab.ROOMS,
        isCovered = joinPrefill != null || isChoosing || showsCrewLink || showsSlopLink || notificationAsk != null,
    )
    val crews = rememberCrewsModel(session, standsOn)
    val plan = rememberPlanModel(session)
    val slop = rememberSlopModel(session, plan)
    val account = remember(crews, plan, slop, studio) { AccountModels(crews, plan, slop, studio::isOf) }
    val hasStudio by studio.door.isShown.collectAsStateWithLifecycle()
    val asks = rememberAsksInApp(session, phone.notifications, crews.places, isHome = standsOn == CrewsScreen.Home, isSignedIn = me != null)
    // Who is signed in, and so whose crews these are, or nobody.
    fun signedInAs(next: MeResponse?) {
        me = next
        account.are(next)
    }
    // Back in front, for somebody without crews, Slop or the Studio: they may have been given one since. Of
    // the answer only the features are taken, so a name being changed is left alone.
    LifecycleStartEffect(account) {
        val known = me
        val reads = if (known == null || (crews.isOn && slop.isOn && hasStudio)) null else scope.launch {
            runCatching { session.api.me() }.onSuccess {
                if (it.userId != me?.userId) return@onSuccess
                me = me?.copy(features = it.features)
                account.are(it)
            }
        }
        onStopOrDispose { reads?.cancel() }
    }
    // Nobody is, any more: they pressed Sign out, deleted the account, or the server ended the session.
    fun signedOut() {
        if (screen is Screen.Studio) me?.let { studio.waitsFor(it.userId) }
        tab = ShellTab.ROOMS
        joinPrefill = null
        nextGame = null
        notificationAsk = null
        signedInAs(null)
        screen = Screen.SignIn
    }
    LaunchedEffect(session) { session.whenEnded(::signedOut) }
    fun signOut() {
        crews.sendLeavings()
        scope.launch { runCatching { session.auth.signOut() } }
        session.clearSession()
        signedOut()
    }

    // An email link that did not sign the person in, for Sign in to say.
    var linkFailed by remember { mutableStateOf(false) }

    // --- Deep-link honoring (parity-deeplinks): three self-contained blocks that consume the
    // PendingLinks slots MainActivity's router fills. Kept narrow and top-level so the tab-shell
    // restructuring landing this wave can reconcile them; nothing here reaches into a screen.

    // The magic link (roadmap I3b): complete it against the session, then route on the phase exactly
    // as a sign-in does (SignInHost.onSignedIn -> Arrival). One stable effect collecting the slot,
    // never keyed on the value: consume() nulls the observed state, and a keyed effect would restart
    // and cancel its own in-flight verify (the OAuthRedirects shape). Never logs the token (type-only
    // logging, the standing policy). A link that failed, or was used or too old, is said on Sign in, which
    // is where it leaves the person. False is another sign-in already under way, which speaks for itself.
    LaunchedEffect(pendingLinks) {
        snapshotFlow { pendingLinks.magicLink }.filterNotNull().collect { link ->
            pendingLinks.consumeMagicLink(link)
            runCatching { session.completeMagicLink(link.tokenHash, link.type) }
                .onSuccess { ok -> if (ok) screen = Screen.Arrival }
                .onFailure {
                    if (it is CancellationException) throw it
                    android.util.Log.w("CrossyAuth", "email link failed: ${it::class.simpleName}")
                    if (screen == Screen.SignIn) linkFailed = true
                }
        }
    }

    // The invite (iOS honorPendingInvite): held until signed-in AND arrived (the Shell is the
    // arrived home), then it opens the Join flow prefilled so the code is one tap from joining.
    // Gating on the Shell keeps it from disrupting an active room, a create flow, or the
    // sign-in/onboarding gates; it waits and honors the moment home is reached. Meanwhile the page they are
    // on says it waits (Place.HeldInvite), and leads there.
    LaunchedEffect(pendingLinks) {
        snapshotFlow { pendingLinks.invite?.let { it to InvitePlace.of(it.code, screen) } }.collectLatest { held ->
            crews.places.withdraw(Place.HeldInvite)
            val (invite, place) = held ?: return@collectLatest
            when (place) {
                InvitePlace.OPENS -> {
                    pendingLinks.consumeInvite(invite)
                    joinPrefill = invite.code
                }
                InvitePlace.HERE -> pendingLinks.consumeInvite(invite)
                InvitePlace.SAID -> crews.places.lead(Copy.join.held, Copy.join.title, Place.HeldInvite, HEADING_LEADS_MS) { screen = Screen.Shell }
                InvitePlace.WAITS -> Unit
            }
        }
    }

    // The play hand-off (iOS honorPendingPlay; crossy://play/<puzzleId>, the browser extension's
    // "Play in Crossy" after it imported the puzzle): held like the invite until the Shell is reached,
    // then it lands the Puzzles tab, which scrolls to that upload's card and rings it. It never starts
    // a game; the start stays the solver's tap (D22).
    LaunchedEffect(pendingLinks) {
        snapshotFlow { pendingLinks.play to (screen == Screen.Shell) }.collect { (_, atHome) ->
            pendingLinks.takePlay(atHome)?.let { puzzleId ->
                puzzleToShow = puzzleId
                tab = ShellTab.PUZZLES
            }
        }
    }

    // A puzzle file, from another app or from Open a file (crossy.ui.files).
    val filesOnPage = FilesOnPage(files, rememberFileChooser(files))
    fun showPuzzles() {
        joinPrefill = null
        tab = ShellTab.PUZZLES
        screen = Screen.Shell
    }
    // One that waited for the sign-in leads to Puzzles after it, as one that arrives now does.
    val waitsForSignIn = screen == Screen.SignIn && files.waiting.isNotEmpty()
    LaunchedEffect(waitsForSignIn) { if (waitsForSignIn) pendingLinks.deliverFiles() }
    LaunchedEffect(pendingLinks) {
        snapshotFlow { if (pendingLinks.files) FilePlace.of(screen, tab) else null }.collect { place ->
            if (place == null || place == FilePlace.WAITS) return@collect
            pendingLinks.consumeFiles()
            when (place) {
                FilePlace.PUZZLES -> showPuzzles()
                FilePlace.SAID -> if (files.adding != null) crews.places.post(Copy.create.add.adding)
                FilePlace.HERE, FilePlace.WAITS -> Unit
            }
        }
    }
    val view = LocalView.current
    SideEffect {
        files.onSettled = { news ->
            news.puzzleIds.firstOrNull()?.let { puzzleToShow = it }
            when (FilePlace.of(screen, tab)) {
                FilePlace.HERE -> @Suppress("DEPRECATION") view.announceForAccessibility(news.sentence)
                // The gate has words of its own for them (FilesAtSignIn), or is on its way to the tabs.
                FilePlace.WAITS -> Unit
                FilePlace.PUZZLES, FilePlace.SAID -> crews.places.lead(news.sentence, Copy.shell.nav.puzzles, Place.Heading, HEADING_LEADS_MS, ::showPuzzles)
            }
        }
    }

    // Build a Room screen from a REST game view plus what was known of its end where it was pressed (a card, a
    // crew's solved row, a puzzle on its table): the one place the room-open payload is assembled, so every
    // path (a room card, a join, a puzzle start) births the store the same way.
    fun openRoom(
        view: GameView,
        known: GameEnding = GameEnding.Unsaid,
        opening: RoomOpening = RoomOpening.ROOM,
        from: Screen = Screen.Shell,
        arrival: CrewsArrival? = null,
        landing: RoomLanding? = null,
        askedAbout: ClueName? = null,
    ) {
        screen = Screen.Room(
            puzzle = view.puzzle,
            name = roomName(view.name, view.puzzleTitle),
            demo = false,
            gameId = view.gameId,
            wsUrl = view.session.ws,
            inviteCode = view.inviteCode,
            roster = view.seedRoster(),
            ending = view.ending.since(known),
            opening = opening,
            from = from,
            crew = CrewRoom.of(view),
            puzzleFacts = RoomPuzzleFacts(view.puzzleTitle, view.puzzleAuthor),
            arrival = arrival,
            landing = landing,
            askedAbout = askedAbout,
        )
    }

    // One of the person's own puzzles, from their plan in Settings. Back returns there.
    suspend fun openOwnGame(gameId: String): String? =
        runCatching { session.api.game(gameId) }.fold(
            onSuccess = {
                openRoom(it, from = screen)
                null
            },
            onFailure = { if (it is CancellationException) throw it else it.arrivalFailure().sentence },
        )
    // A room by its id alone, from a crew: its view first, then the room.
    fun openGame(gameId: String, arrival: CrewsArrival? = CrewsArrival.JOINED, known: GameEnding = GameEnding.Unsaid, askedAbout: ClueName? = null) {
        // Already in: its notification was still up. The room only goes to the clue.
        if ((screen as? Screen.Room)?.gameId == gameId) {
            askedAbout?.let { asks.room(gameId)?.land(it) }
            return
        }
        // Back from a room on a puzzle of the Studio's is that puzzle.
        val from = screen.takeIf { it is Screen.Crew || it is Screen.CrewFloor }
            ?: (screen as? Screen.Studio)?.copy(puzzleId = studio.puzzleId) ?: Screen.Shell
        scope.launch {
            runCatching { session.api.game(gameId) }
                .onSuccess { openRoom(it, known, from = from, arrival = arrival, askedAbout = askedAbout) }
                .onFailure {
                    from.floor?.comeBack()
                    if (it !is CancellationException) crews.say(it.arrivalFailure().sentence, isFailure = true)
                }
        }
    }
    fun openFloor(crewId: String, comesFor: CrewFloorVisit) {
        screen = Screen.CrewFloor(crewId, FloorStage(context), comesFor)
    }
    // Nobody can come back to it any more, so what it is drawn with goes.
    val floor = screen.floor
    DisposableEffect(floor) { onDispose { floor?.close() } }
    // How far down a crew's page somebody was, and along its latest puzzles, for as long as they can come back to it.
    val crewPages = rememberSaveableStateHolder()
    val crewPage = screen.crewPage
    DisposableEffect(crewPage) { onDispose { crewPage?.let(crewPages::removeState) } }
    fun openCrew(crewId: String) {
        joinPrefill = null
        tab = ShellTab.ROOMS
        screen = Screen.Crew(crewId)
    }
    // Slop's poster, with what a crew's page asked the next game for.
    fun askSlop() {
        screen = Screen.SlopAsk(SlopPrompt(slop, crews, nextGame?.crewId))
    }
    // Into a waiting room, once: two pages of one would be two of its game.
    fun openWait(roomId: String, from: Screen) {
        joinPrefill = null
        if ((screen as? Screen.SlopWait)?.roomId != roomId) screen = Screen.SlopWait(roomId, from)
    }
    // Back from there is Puzzles, where Slop's row leads in again.
    fun openWait(roomId: String) {
        tab = ShellTab.PUZZLES
        openWait(roomId, from = Screen.Shell)
    }
    // The waiting room of a crew's puzzle stands over the page it was pressed on.
    fun openCrewWait(roomId: String) = openWait(roomId, from = screen.takeIf { it is Screen.Crew } ?: Screen.Shell)
    // To Puzzles, with who the game is for already chosen.
    fun choosePuzzle(next: NextGame) {
        nextGame = next
        tab = ShellTab.PUZZLES
        screen = Screen.Shell
    }
    LaunchedEffect(screen == Screen.SignIn) {
        if (screen == Screen.SignIn) return@LaunchedEffect
        linkWaits = false
        linkProvider = null
    }
    SideEffect {
        crews.onGo = { to ->
            when (to) {
                is CrewDestination.Room -> openGame(to.gameId)
                is CrewDestination.WaitingRoom -> openCrewWait(to.waitingRoomId)
                is CrewDestination.CrewPage -> openCrew(to.crewId)
            }
        }
        crews.onShowInvitations = {
            joinPrefill = null
            tab = ShellTab.ROOMS
            screen = Screen.Shell
        }
        asks.leads(
            onOpen = { gameId, clue ->
                joinPrefill = null
                openGame(gameId, arrival = null, askedAbout = clue)
            },
        )
    }

    // A press on an invitation's notification (PROTOCOL.md section 12d): its puzzle's room opens, or the
    // waiting room of a puzzle being made, or its crew's page, or Rooms, where the invitation is or what became
    // of it is said. It waits until somebody is signed in and has a name.
    val isIn = screen !is Screen.SignIn && screen !is Screen.Arrival && screen !is Screen.Onboarding
    val pressed = phone.notifications.pending
    LaunchedEffect(pressed, isIn) {
        if (pressed == null || !isIn) return@LaunchedEffect
        phone.notifications.took(pressed)
        scope.launch {
            when (pressed) {
                is CrewNotification.Answer.Join -> crews.join(pressed.id, fromNotification = true)
                is CrewNotification.Answer.Open -> crews.open(pressed.id)
                is CrewNotification.Answer.NotNow -> Unit
            }
        }
    }
    // A press on the notification of somebody who asked about a clue: in by the ask, and the room on the clue.
    val pressedAsk = phone.notifications.pendingAsk
    LaunchedEffect(pressedAsk, isIn) {
        if (pressedAsk == null || !isIn) return@LaunchedEffect
        phone.notifications.took(pressedAsk)
        scope.launch { asks.home.open(pressedAsk.gameId, pressedAsk.clue) }
    }
    // A press on the notification of the room this phone had left leads back into it.
    val leftRoom = away.rooms.pressed
    LaunchedEffect(leftRoom, isIn) {
        if (leftRoom == null || !isIn) return@LaunchedEffect
        away.rooms.took(leftRoom)
        openGame(leftRoom)
    }
    // Whatever Android is then told, Crossy does not bring the question up again by itself.
    val askAndroid = phone.rememberTurnOn()
    val turnOnNotifications = {
        crews.answerNotifications()
        askAndroid()
    }
    // Somebody with a reason to want notifications has not been asked, and is on Rooms or a crew's page with
    // nothing over it, the plan's card included. Never in a room. Whatever is still moving finishes first.
    val asksAboutNotifications = phone.notifications.canAsk && crews.notificationReason != null &&
        !(PlanCardPlace.stands(standsOn, crews.standing) && plan.card != null) &&
        (standsOn == CrewsScreen.Home || (screen is Screen.Crew && (standsOn as? CrewsScreen.Elsewhere)?.covered == false))
    LaunchedEffect(asksAboutNotifications) {
        if (!asksAboutNotifications) return@LaunchedEffect
        delay(1_000)
        notificationAsk = crews.notificationReason
    }

    // System back from a room, Join or New game returns to the shell rather than leaving the app.
    // Composed before any screen, so a screen's own handler (registered later) still wins first.
    val back = screen.backDestination()
    BackHandler(enabled = back != null) { back?.let { screen = it } }

    CrossyShell(ground) {
        CrewsAround(crews) {
        // Restrained screen transitions (iOS's zoom spirit without faking it): a short fade paired
        // with a slight scale, so a room grows in over the shell and pours back on exit. Gates and
        // tab switches ride the same easing.
        AnimatedContent(
            targetState = screen,
            transitionSpec = {
                // A waiting room lifts off the room it has become, whose board stands in the same place.
                if (initialState is Screen.SlopWait && targetState is Screen.Room) {
                    ContentTransform(EnterTransition.None, fadeOut(tween(160)), targetContentZIndex = -1f)
                } else if (initialState is Screen.CrewFloor || targetState is Screen.CrewFloor) {
                    // The floor is drawn under the page and not in it, so it cannot be faded or made smaller. What
                    // comes is faded in over what was, which stands until then.
                    ContentTransform(fadeIn(tween(220)), ExitTransition.KeepUntilTransitionsFinished, targetContentZIndex = 1f, sizeTransform = null)
                } else {
                    (fadeIn(tween(220)) + scaleIn(tween(220), initialScale = 0.96f)) togetherWith
                        (fadeOut(tween(160)) + scaleOut(tween(160), targetScale = 0.98f))
                }
            },
            label = "screen",
        ) { s ->
            // Every screen sits inside the system bars and clear of the keyboard, but Sign in, whose plate
            // runs up under the status bar (Crosstopher's band), and Slop's painted pages, which run under
            // both. Those read the rest of the insets themselves.
            val inset = when {
                s.isPainted -> Modifier
                s == Screen.SignIn ->
                    Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                else -> Modifier.windowInsetsPadding(WindowInsets.safeDrawing)
            }
            Box(Modifier.fillMaxSize().then(inset)) {
                when (s) {
                    Screen.SignIn -> SignInHost(
                        session, redirects,
                        asked = linkProvider,
                        onAsked = { linkProvider = null },
                        linkFailed = linkFailed,
                        onLinkFailedSaid = { linkFailed = false },
                        onSignedIn = { screen = Screen.Arrival },
                    )

                    // The needsName gate between sign-in and the shell: the server decides, the client
                    // routes. The /me read also seeds the personal reaction set (null = the defaults).
                    Screen.Arrival -> ArrivalHost(
                        session = session,
                        onNeedsName = { loaded ->
                            reactionSet = loaded.reactionSet
                            signedInAs(loaded)
                            screen = Screen.Onboarding(prefill = loaded.displayName.orEmpty())
                        },
                        onReady = { loaded ->
                            reactionSet = loaded.reactionSet
                            signedInAs(loaded)
                            screen = studio.comesBack(loaded.userId) ?: Screen.Shell
                        },
                        onStudio = { screen = Screen.Studio(from = Screen.Arrival) }.takeIf { hasStudio },
                    )

                    is Screen.Onboarding -> OnboardingHost(
                        session = session,
                        prefill = s.prefill,
                        // Required, but never a dead end: once a name lands, enter the shell.
                        onDone = { screen = Screen.Shell },
                    )

                    Screen.Shell -> {
                    SignedInShell(
                        session = session,
                        ground = ground,
                        tab = tab,
                        onTabChange = { tab = it },
                        onOpenGame = { view, known, opening -> openRoom(view, known, opening) },
                        onJoin = { joinPrefill = "" },
                        onCreate = { screen = Screen.Create },
                        onOpenDemo = { screen = Screen.Room(RoomScripts.demoPuzzle, "Demo room", demo = true) },
                        me = me,
                        onOpenSettings = { screen = Screen.Settings() },
                        toShow = puzzleToShow,
                        onPuzzleShown = { puzzleToShow = null },
                        crews = CrewsInShell(
                            model = crews,
                            next = nextGame,
                            onOpenCrew = ::openCrew,
                            onStart = { choosePuzzle(NextGame(crewId = it)) },
                            onStarted = { gameId, arrival ->
                                nextGame = null
                                openGame(gameId, arrival)
                            },
                            onSheet = { isChoosing = it },
                        ),
                        slop = SlopOnPuzzles(slop, onAsk = ::askSlop, onRoom = { openWait(it) }, onGame = { openGame(it) }),
                        plan = plan,
                        planStands = PlanCardPlace.stands(standsOn, crews.standing),
                        asks = asks.home,
                        files = filesOnPage,
                        onStudio = { screen = Screen.Studio() }.takeIf { hasStudio },
                    )
                    joinPrefill?.let { prefill ->
                        JoinHost(
                            session = session,
                            ground = ground,
                            prefill = prefill,
                            onClose = { joinPrefill = null },
                            onJoined = { view -> openRoom(view) },
                        )
                    }
                    }

                    // Settings, pushed over the shell from your puck; back and Done return to Rooms.
                    is Screen.Settings -> SettingsHost(
                        session = session,
                        colours = themeStore,
                        plan = remember(plan) { PlanOnSettings(plan, ::openOwnGame) },
                        liveUpdates = away.onSettings(phone.notifications, turnOnNotifications),
                        onBack = { screen = s.from },
                        deleteAccount = { crews.whileDeleting { studio.whileDeleting(session.selfUserId) { session.api.deleteAccount() } } },
                        onSignOut = ::signOut,
                        onDeleted = ::signedOut,
                        // A saved reaction set (null = the defaults) updates the shell root, so the next
                        // room entry's fan wears it (live mid-room propagation is not required).
                        onReactionSetChanged = { reactionSet = it },
                        // A saved name or photo shows on your puck when Rooms comes back.
                        onMeChanged = ::signedInAs,
                    )


                    Screen.Create -> CreateHost(
                        session = session,
                        onBack = { screen = Screen.Shell },
                        onCreated = { view -> openRoom(view, GameEnding.Ongoing) },
                        toShow = puzzleToShow,
                        onPuzzleShown = { puzzleToShow = null },
                        files = filesOnPage,
                    )

                    is Screen.Crew -> crewPages.SaveableStateProvider(s.crewId) { CrewHost(
                        crewId = s.crewId,
                        crews = crews,
                        onRoom = { openGame(it) },
                        onSolved = { gameId, at -> openGame(gameId, known = GameEnding.Completed(at)) },
                        onWait = ::openCrewWait,
                        onStart = { choosePuzzle(NextGame(crewId = it)) },
                        onHome = { screen = Screen.Shell },
                        notifications = phone.onCrewPage(turnOnNotifications),
                        onFloor = ::openFloor,
                    ) }

                    is Screen.CrewFloor -> CrewFloorScreen(
                        s.crewId, crews, s.stage, onSolved = { gameId, at -> openGame(gameId, known = GameEnding.Completed(at)) }, onBack = { screen = Screen.Crew(s.crewId) },
                        comesFor = s.comesFor,
                    )

                    is Screen.SlopAsk -> SlopAskScreen(
                        s.prompt, plan, onRoom = { openWait(it) }, onPlan = { screen = Screen.Settings(from = s) }, onBack = { screen = Screen.Shell },
                    )

                    is Screen.SlopWait -> SlopWaitHost(
                        s.roomId, slop, session,
                        onLeave = { screen = s.from },
                        onRoom = { view, start ->
                            openRoom(view, GameEnding.Ongoing, from = s.from, landing = RoomLanding(start))
                        },
                    )

                    is Screen.Studio -> StudioHost(studio, ground, s.puzzleId, onLeave = { screen = s.from }, onSignIn = ::signOut, onRoom = { openGame(it, arrival = null) })

                    is Screen.Room -> RoomHost(
                        session = session,
                        factory = factory,
                        pictures = pictures,
                        puzzle = s.puzzle,
                        roomName = s.name,
                        puzzleFacts = s.puzzleFacts,
                        selfUserId = session.selfUserId ?: "you",
                        demo = s.demo,
                        gameId = s.gameId,
                        wsUrl = s.wsUrl,
                        inviteCode = s.inviteCode,
                        // The seeded-birth roster from the REST view (empty for the demo room).
                        roster = s.roster,
                        ending = s.ending,
                        opening = s.opening,
                        // The personal five (null -> the protocol defaults): read at room entry.
                        reactionEmojis = reactionSet ?: ReactionPolicy.defaultSet,
                        crew = s.crew.crew?.brief,
                        arrival = s.arrival,
                        landing = s.landing,
                        crewFinish = remember(crews, s.gameId, s.crew) {
                            s.gameId?.let { CrewFinishRoom(crews, it, s.puzzleFacts.title, s.crew, onNext = ::choosePuzzle, onCrew = ::openCrew) }
                        },
                        away = away,
                        asks = asks,
                        crews = crews.known,
                        isGuest = me?.isAnonymous == true,
                        askedAbout = s.askedAbout,
                        onExit = { screen = s.from },
                        onLeftRunning = crews::leftGame,
                        places = crews.places,
                    )
                }
            }
        }
        // Under the bar of a page that has no heading of its own.
        if (screen is Screen.Settings || screen == Screen.Create || screen is Screen.SlopAsk || screen is Screen.SlopWait || screen is Screen.Studio) {
            PageSays(crews.places, Modifier.windowInsetsPadding(WindowInsets.safeDrawing).padding(top = 52.dp))
        }
        if (screen == Screen.SignIn) FilesAtSignIn(files, Modifier.windowInsetsPadding(WindowInsets.safeDrawing))
        notificationAsk?.let { reason ->
            NotificationAskSheet(
                reason, crews.you,
                onTurnOn = {
                    notificationAsk = null
                    turnOnNotifications()
                },
                onNotNow = {
                    notificationAsk = null
                    crews.answerNotifications()
                },
            )
        }
        // Somebody signed out signs in from the sheet of a link.
        val linkSignIn = if (screen != Screen.SignIn) null else CrewLinkSignIn(
            isBusy = linkProvider != null, onProvider = { linkProvider = it }, onOther = { linkWaits = true },
        )
        pendingLinks.crew?.takeIf { showsCrewLink }?.let { token ->
            LaunchedEffect(token) { crews.comesBackBy(token) }
            CrewLinkSheet(
                token = token,
                port = crews.port,
                signIn = linkSignIn,
                onJoined = { crewId ->
                    pendingLinks.closeCrew()
                    val userId = session.selfUserId
                    if (userId != null) {
                        scope.launch {
                            crews.joinedByLink(userId)
                            openCrew(crewId)
                        }
                    }
                },
                onClose = pendingLinks::closeCrew,
            )
        }
        pendingLinks.slop?.takeIf { showsSlopLink }?.let { token ->
            SlopLinkSheet(
                token = token,
                port = slop.port,
                signIn = linkSignIn,
                onJoined = { to ->
                    pendingLinks.closeSlop()
                    when (to) {
                        is JoinedSlop.WaitingRoom -> openWait(to.waitingRoomId)
                        is JoinedSlop.Game -> {
                            tab = ShellTab.PUZZLES
                            openGame(to.gameId)
                        }
                    }
                },
                onClose = pendingLinks::closeSlop,
            )
        }
        }
    }
}

/** The signed-in shell (iOS ArrivalRootView.signedInShell): the three stable places carried by a
 *  Material3 NavigationBar (Android's TabView idiom), each a full screen swapped under a subtle fade.
 *  A room is NOT one of these places: it presents full-screen over the shell (the caller sets
 *  screen = Room), so the tab bar is simply not composed while a room is live (the full-bleed ruling,
 *  matched in spirit). Rooms and Puzzles each open a room and return here with the tab still standing;
 *  Settings is a single page. */
@Composable
private fun SignedInShell(
    session: AppSession,
    ground: GridGround,
    tab: ShellTab,
    onTabChange: (ShellTab) -> Unit,
    onOpenGame: (GameView, GameEnding, RoomOpening) -> Unit,
    onJoin: () -> Unit,
    onCreate: () -> Unit,
    onOpenDemo: () -> Unit,
    me: MeResponse?,
    onOpenSettings: () -> Unit,
    toShow: String?,
    onPuzzleShown: () -> Unit,
    crews: CrewsInShell,
    slop: SlopOnPuzzles,
    plan: PlanModel,
    planStands: Boolean,
    asks: AskHomeModel,
    files: FilesOnPage,
    // Into the Studio, for an account that has it. Null draws nothing.
    onStudio: (() -> Unit)?,
) {
    val scope = rememberCoroutineScope()
    ShellFrame(tab, onTabChange, crews.model, plan, planStands) { selected ->
        when (selected) {
            ShellTab.ROOMS -> RoomsHost(
                session = session,
                ground = ground,
                onOpenGame = onOpenGame,
                onJoin = onJoin,
                onCreate = onCreate,
                onOpenDemo = onOpenDemo,
                me = me,
                onOpenSettings = onOpenSettings,
                crews = CrewsOnRooms(
                    model = crews.model,
                    onOpenCrew = crews.onOpenCrew,
                    onOpenPuzzle = { crew, puzzle -> scope.launch { crews.model.enter(puzzle, crew.crewId) } },
                    onOpenMaking = { crew, making -> scope.launch { crews.model.enter(making, crew.crewId) } },
                    onStart = crews.onStart,
                ),
                asks = asks,
            )
            ShellTab.PUZZLES -> PuzzlesHost(
                session = session,
                ground = ground,
                onStarted = { view -> onOpenGame(view, GameEnding.Ongoing, RoomOpening.ROOM) },
                onCreate = onCreate,
                toShow = toShow,
                onPuzzleShown = onPuzzleShown,
                crews = crews,
                slop = slop,
                files = files,
                onStudio = onStudio,
            )
        }
    }
}

/** The shell's own parts round a tab's page: the tab bar with how many invitations wait, the banner over
 *  it, and the plan's card over the page where [planStands]. Internal
 *  so the crews lab stands in the real one. */
@Composable
internal fun ShellFrame(
    tab: ShellTab,
    onTabChange: (ShellTab) -> Unit,
    crews: CrewsModel,
    plan: PlanModel,
    planStands: Boolean,
    page: @Composable (ShellTab) -> Unit,
) {
    Scaffold(
        bottomBar = {
            Column {
                // On any page but Rooms, which has every invitation in full.
                CrewBanner(crews)
                NavigationBar {
                    val waiting = crews.waiting
                    ShellTabItem(tab, ShellTab.ROOMS, Copy.shell.nav.rooms, onTabChange) {
                        BadgedBox(
                            badge = {
                                if (waiting > 0) {
                                    val spoken = Copy.crews.waiting.count(count = waiting)
                                    Badge(
                                        Modifier.clearAndSetSemantics { contentDescription = spoken },
                                        // The gold of the chair that waits for the reader.
                                        containerColor = CrewColors.yours.toColor(),
                                        contentColor = Color.Black,
                                    ) { Text("$waiting") }
                                }
                            },
                        ) { Icon(painterResource(R.drawable.squares_rooms), contentDescription = null) }
                    }
                    ShellTabItem(tab, ShellTab.PUZZLES, Copy.shell.nav.puzzles, onTabChange) {
                        Icon(painterResource(R.drawable.squares_puzzles), contentDescription = null)
                    }
                }
            }
        },
    ) { inner ->
        // A quiet crossfade between tabs (chrome, not choreography): the tab bar holds still while the
        // page under it swaps, so switching tabs never reads as a full-screen shove.
        Box(Modifier.padding(inner)) {
            var card by remember { mutableStateOf(0.dp) }
            val density = LocalDensity.current
            CompositionLocalProvider(LocalPageFoot provides if (planStands && plan.card != null) card else 0.dp) {
                AnimatedContent(
                    targetState = tab,
                    transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(120)) },
                    label = "tab",
                ) { selected ->
                    page(selected)
                }
            }
            PlanCard(
                plan, planStands,
                onPuzzles = { onTabChange(ShellTab.PUZZLES) },
                modifier = Modifier.align(Alignment.BottomCenter).onSizeChanged { card = with(density) { it.height.toDp() } },
            )
        }
    }
}

/** One NavigationBar destination, achromatic (people and the destructive tone are the only color,
 *  DESIGN.md §1): the selected tab wears ink, the rest the quiet variant ink, the pill a subtle
 *  surface tint rather than the system's primary wash. */
@Composable
private fun androidx.compose.foundation.layout.RowScope.ShellTabItem(
    current: ShellTab,
    value: ShellTab,
    label: String,
    onSelect: (ShellTab) -> Unit,
    icon: @Composable () -> Unit,
) {
    NavigationBarItem(
        selected = current == value,
        onClick = { onSelect(value) },
        icon = icon,
        label = { Text(label) },
        colors = NavigationBarItemDefaults.colors(
            selectedIconColor = MaterialTheme.colorScheme.onSurface,
            selectedTextColor = MaterialTheme.colorScheme.onSurface,
            indicatorColor = MaterialTheme.colorScheme.surfaceVariant,
            unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
            unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
        ),
    )
}

/** The system bars' icons follow the app's mode, not the device's: with Appearance on Dark over a
 *  light device, the status bar's icons turn light. Only this activity's bars; the rest of the system
 *  keeps the device's mode. [isDarkAbove]: behind the status bar, where that differs. */
@Composable
internal fun SystemBarsFollow(isDark: Boolean, isDarkAbove: Boolean = isDark) {
    val activity = LocalContext.current as? ComponentActivity ?: return
    LaunchedEffect(isDark, isDarkAbove) {
        // enableEdgeToEdge's own defaults (MainActivity), with the mode read from the app.
        val transparent = android.graphics.Color.TRANSPARENT
        activity.enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(transparent, transparent) { isDarkAbove },
            navigationBarStyle = SystemBarStyle.auto(
                android.graphics.Color.argb(0xe6, 0xFF, 0xFF, 0xFF),
                android.graphics.Color.argb(0x80, 0x1b, 0x1b, 0x1b),
            ) { isDark },
        )
    }
}

/** CrossyTheme plus the edge-to-edge shell (targetSdk 36 enforces edge-to-edge): the ground paints
 *  the whole window, behind the system bars, while each screen's box in CrossyApp lays its content out
 *  inside the safe drawing area and consumes the insets, so nested Scaffolds see nothing left to pad. */
@Composable
private fun CrossyShell(ground: GridGround, content: @Composable () -> Unit) {
    CrossyTheme(ground) {
        Box(
            Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
        ) {
            content()
        }
    }
}

/** The provider buttons' :ui vocabulary mapped to :api's wire enum, one-to-one (:ui cannot import
 *  :api, so the screen speaks SignInProvider and the host translates). */
private fun SignInProvider.asAuthProvider(): AuthProvider = when (this) {
    SignInProvider.APPLE -> AuthProvider.APPLE
    SignInProvider.DISCORD -> AuthProvider.DISCORD
    SignInProvider.HISBAAN -> AuthProvider.HISBAAN
}

@Composable
private fun SignInHost(
    session: AppSession,
    redirects: OAuthRedirects,
    // A provider pressed on the sheet of a crew's link, over this screen.
    asked: SignInProvider?,
    onAsked: () -> Unit,
    // An email link was refused or never reached the server, and has not been said.
    linkFailed: Boolean,
    onLinkFailedSaid: () -> Unit,
    onSignedIn: () -> Unit,
) {
    // Which provider's browser trip is out (the tapped button's busy state), and the shared inline
    // error. The OTP sub-flow's step and its own busy live here too (the host owns the network);
    // the screen is a pure function of them.
    var busyProvider by remember { mutableStateOf<SignInProvider?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var otpStep by remember { mutableStateOf<EmailOtpStep>(EmailOtpStep.Closed) }
    var otpBusy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    // The deep-link return, consumed exactly once per intent: complete the exchange, then proceed
    // exactly as the email verify does. A provider refusal (typed InvalidCallback), network
    // weather, and a stray callback with no pending begin (false: the process died under the tab,
    // taking the in-memory verifier) all land the same calm retry sentence, never a crash.
    //
    // One stable effect collecting the holder, never an effect keyed on the redirect value:
    // consume() nulls the observed state, and a keyed effect would restart on that change and
    // cancel its own in-flight exchange (the bug this shape replaced).
    LaunchedEffect(redirects) {
        snapshotFlow { redirects.latest }.filterNotNull().collect { redirect ->
            redirects.consume(redirect)
            error = null
            // The failure reason is logged by type, never the URI: the callback query carries the
            // single-use auth code. Same policy as the Turnstile minter's token-length-only logs.
            val result = runCatching { session.completeOAuth(redirect.uri) }
            result.exceptionOrNull()?.let { e ->
                if (e is CancellationException) throw e
                android.util.Log.w("CrossyAuth", "OAuth completion failed: $e")
            }
            if (result.getOrNull() == false) {
                android.util.Log.w("CrossyAuth", "OAuth completion returned false (stray callback or machine refused)")
            }
            busyProvider = null
            if (result.getOrDefault(false)) onSignedIn() else error = Copy.arrival.welcome.signInFailed
        }
    }

    // Coming back to the foreground with no redirect in hand means the person left the browser
    // without completing: clear the tapped button's busy state. Begin was effect-free, so the
    // abandoned attempt needs no undo and a re-tap simply supersedes it. When a redirect DID
    // arrive, onNewIntent delivered it before this resume fired, so the busy state rides through
    // the exchange instead of flickering off.
    LifecycleResumeEffect(Unit) {
        if (redirects.latest == null) busyProvider = null
        onPauseOrDispose { }
    }

    val begin: (SignInProvider) -> Unit = { provider ->
        // Begin is effect-free (fresh verifier, no phase change), so a re-tap after an
        // abandoned trip is safe and just supersedes the stale attempt.
        error = null
        busyProvider = provider
        val url = session.beginOAuth(provider.asAuthProvider())
        if (!AuthBrowser.open(context, url)) {
            busyProvider = null
            error = Copy.arrival.welcome.browserFailed
        }
    }
    LaunchedEffect(asked) {
        if (asked == null) return@LaunchedEffect
        begin(asked)
        onAsked()
    }

    LaunchedEffect(linkFailed) {
        if (!linkFailed) return@LaunchedEffect
        val sentence = Copy.arrival.welcome.signInFailed
        if (otpStep == EmailOtpStep.Closed) error = sentence else otpStep = otpStep.saying(sentence)
        onLinkFailedSaid()
    }

    SignInScreen(
        busyProvider = busyProvider,
        error = error,
        onProvider = begin,
        otpStep = otpStep,
        otpBusy = otpBusy,
        onEmailStep = { error = null; otpStep = EmailOtpStep.Email(null) },
        onCancelOtp = { otpStep = EmailOtpStep.Closed },
        onSendCode = { email ->
            scope.launch {
                otpBusy = true
                val sent = runCatching { session.sendEmailOtp(email) }.isSuccess
                otpBusy = false
                otpStep = if (sent) {
                    EmailOtpStep.Code(email, null)
                } else {
                    EmailOtpStep.Email(Copy.arrival.email.error.sendFailed)
                }
            }
        },
        onResendCode = {
            val step = otpStep
            if (step is EmailOtpStep.Code) scope.launch {
                otpBusy = true
                // A failed resend keeps the code entry standing: the person still has the code before it.
                val sent = runCatching { session.sendEmailOtp(step.email) }.isSuccess
                otpBusy = false
                otpStep = step.resent(sent)
            }
        },
        onVerifyCode = { code ->
            val step = otpStep
            if (step is EmailOtpStep.Code) scope.launch {
                otpBusy = true
                // AuthSession rethrows a bad code, so either the throw or a false lands the retry copy.
                val ok = runCatching { session.verifyEmailOtp(step.email, code) }.getOrDefault(false)
                otpBusy = false
                if (ok) {
                    onSignedIn()
                } else {
                    otpStep = step.copy(error = Copy.arrival.code.error.verifyFailed)
                }
            }
        },
        // The legal footer opens its live page in a Custom Tab (the AuthBrowser leg; App Review
        // 5.1.1: the person stays in the flow).
        onOpenLegal = { page -> AuthBrowser.open(context, legalUrl(page)) },
    )
}

/** The web origin the legal pages live under (iOS ArrivalConfig.defaultWebOrigin). Committed
 *  config-as-code: no BuildConfig field exists for it, and it is the same host in every backend. */
private const val WEB_ORIGIN = "https://crossy.party"

/** The live URL for a legal page (iOS ArrivalModel privacyURL/termsURL: the web origin plus the
 *  static path). */
private fun legalUrl(page: LegalPage): HttpUrl = when (page) {
    LegalPage.PRIVACY -> "$WEB_ORIGIN/privacy".toHttpUrl()
    LegalPage.TERMS -> "$WEB_ORIGIN/terms".toHttpUrl()
}

/** The auth layer's provider marker as Settings names it (the Account row's trailing value and the
 *  Account page's signed-in line), or null when no marker survived a restore, which the page reads as
 *  "Signed in". Internal so a test pins the mapping. */
internal fun accountProvider(provider: AuthProvider?): AccountProvider? = when (provider) {
    AuthProvider.DISCORD -> AccountProvider.DISCORD
    AuthProvider.APPLE -> AccountProvider.APPLE
    AuthProvider.HISBAAN -> AccountProvider.HISBAAN
    AuthProvider.EMAIL_OTP -> AccountProvider.EMAIL
    null -> null
}

/** The developer door (the demo room): debug builds only. */
private val devAffordances = DevAffordances.forBuild(debug = BuildConfig.DEBUG)

/** The version and build from BuildConfig; the root footer reads "Crossy 0.1.0 (1)". */
private fun appVersion(): AppVersion =
    AppVersion(version = BuildConfig.VERSION_NAME, build = BuildConfig.VERSION_CODE.toString())

/** The §12 code a REST failure carries, lifted into the [ArrivalFailure] the screens render as one
 *  coded sentence: the stable code string when the server spoke ([CrossyApiError.Api] /
 *  [CrossyApiError.RateLimited]), null for network weather (transport, a missing token, a broken
 *  frame) or any non-API throwable. The raw exception text never rides along; the sentence derives
 *  from the code alone, never from server prose. Internal so a host-mapping test pins
 *  CrossyApiError -> code -> sentence. */
internal fun Throwable.arrivalFailure(): ArrivalFailure =
    ArrivalFailure((this as? CrossyApiError)?.apiCodeString)

/** A failed start of a game as its one sentence: the same §12 code, read through the start-failure
 *  map. The Puzzles cards and the create screen start a game the same way (POST /games, then the
 *  view), so both read it. */
internal fun Throwable.startFailureSentence(): String = ArrivalCopy.puzzleStartFailure(arrivalFailure().code)

@Composable
private fun RoomsHost(
    session: AppSession,
    ground: GridGround,
    onOpenGame: (GameView, GameEnding, RoomOpening) -> Unit,
    onJoin: () -> Unit,
    onCreate: () -> Unit,
    onOpenDemo: () -> Unit,
    me: MeResponse?,
    onOpenSettings: () -> Unit,
    crews: CrewsOnRooms,
    asks: AskHomeModel,
) {
    val context = LocalContext.current
    val selfAvatar = LocalCrewAvatars.current.bitmap(me?.avatarUrl)
    val scope = rememberCoroutineScope()
    // The shelf's shape at its last load, read once as this host starts, so the first load draws
    // that many loading cards (docs/design/loading.md rule 4); each landed first page rewrites it.
    val shapes = rememberListShapeStore()
    val rememberedShape = remember { shapes.rooms }
    val rooms = remember(session) {
        RoomsList(
            page = { before -> session.api.listGames(before = before) },
            onFirstPage = { shapes.rememberRooms(RoomShelfCounts.of(it)) },
            // What is said comes from the §12 code alone (no server prose on screen); the kind goes to the log.
            onFailed = { android.util.Log.w("CrossyRooms", "rooms failed: ${it::class.simpleName}: ${it.message?.take(160)}") },
        )
    }
    LaunchedEffect(rooms) { rooms.load() }
    // Back in the app: friends played on while the person was away.
    var hasLeft by remember { mutableStateOf(false) }
    LifecycleStartEffect(rooms) {
        val read = if (hasLeft) scope.launch { rooms.returned() } else null
        onStopOrDispose {
            hasLeft = true
            read?.cancel()
        }
    }

    // Open a card's room: as it stands, or with its replay playing (Watch replay). The tapped card
    // carries the room's terminal facts (§12): thread them into the store's birth so a done room
    // retires its deck from the first frame (iOS seed).
    fun open(summary: GameSummary, opening: RoomOpening) {
        scope.launch {
            runCatching { session.api.game(summary.gameId) }
                .onSuccess { onOpenGame(it, GameEnding.of(summary.completedAt, summary.abandonedAt), opening) }
                .onFailure { rooms.say(it.arrivalFailure()) }
        }
    }

    RoomsListScreen(
        games = rooms.rows,
        ground = ground,
        isLoading = rooms.isLoading,
        isRefreshing = rooms.isRefreshing,
        error = rooms.failure?.sentence,
        onOpen = { summary -> open(summary, RoomOpening.ROOM) },
        onReplay = { summary -> open(summary, RoomOpening.REPLAY) },
        inviteHost = AppConfig.inviteHost(),
        onCopyInvite = { link ->
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText(Copy.rooms.card.copyInvite, link))
        },
        self = me?.let { SelfPuck(it.userId, it.displayName.orEmpty(), selfAvatar) },
        onOpenSettings = onOpenSettings,
        onRefresh = {
            scope.launch { rooms.refresh() }
            scope.launch { crews.model.reload() }
            scope.launch { asks.read() }
        },
        onLoadMore = { scope.launch { rooms.more() } },
        onJoinByCode = onJoin,
        onCreate = onCreate,
        onOpenDemo = onOpenDemo,
        rememberedShape = rememberedShape,
        crews = crews,
        asks = asks,
        dev = devAffordances,
    )
}

/** The Puzzles library tab host (iOS PuzzlesScreen's composition root): load GET /puzzles (refresh +
 *  paginate), and on a card's Start create a fresh game (POST /games, unnamed) and hand the created
 *  room's view up to be pushed the same way an opened room card is. One start at a time; a failure
 *  reads inline on the card, keyed by puzzleId. The named-create screen stays reachable
 *  through [onCreate] (Android's deliberate extra). */
@Composable
private fun PuzzlesHost(
    session: AppSession,
    ground: GridGround,
    onStarted: (GameView) -> Unit,
    onCreate: () -> Unit,
    toShow: String?,
    onPuzzleShown: () -> Unit,
    crews: CrewsInShell,
    slop: SlopOnPuzzles,
    files: FilesOnPage,
    onStudio: (() -> Unit)?,
) {
    SlopWatch(slop.slop)
    // The puzzle whose New game sheet is up: for somebody with a crew to choose, or the people of a
    // finished room. Anybody else's New game starts at once, with its link.
    var choosing by remember { mutableStateOf<PuzzleSummary?>(null) }
    DisposableEffect(choosing != null) {
        crews.onSheet(choosing != null)
        onDispose { crews.onSheet(false) }
    }
    fun started(gameId: String, whom: NewGameModel.Whom) =
        crews.onStarted(gameId, if (whom == NewGameModel.Whom.Anyone) CrewsArrival.BY_LINK else CrewsArrival.STARTED)
    choosing?.let { puzzle ->
        NewGameSheet(
            puzzle = puzzle,
            crews = crews.model,
            next = crews.next,
            onStarted = { gameId, whom ->
                choosing = null
                started(gameId, whom)
            },
            onDismiss = { choosing = null },
        )
    }
    var puzzles by remember { mutableStateOf<List<PuzzleSummary>>(emptyList()) }
    var nextBefore by remember { mutableStateOf<String?>(null) }
    var exhausted by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var loadingMore by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    // The puzzleId whose POST /games is out (one start at a time), and the per-card inline failures.
    var startingId by remember { mutableStateOf<String?>(null) }
    var startFailures by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    val scope = rememberCoroutineScope()
    // The library's size at its last load, read once as this host starts (docs/design/loading.md
    // rule 4); each landed first page rewrites it.
    val shapes = rememberListShapeStore()
    val rememberedCount = remember { shapes.puzzles }

    suspend fun reload(reaching: String? = null) {
        error = null
        runCatching { session.api.puzzles(reaching) }
            .onSuccess { page ->
                puzzles = page.rows
                nextBefore = page.nextBefore
                exhausted = page.nextBefore == null
                shapes.rememberPuzzles(page.rows.size)
            }
            .onFailure { error = it.arrivalFailure().sentence }
    }

    LaunchedEffect(Unit) {
        loading = true
        reload()
        loading = false
    }

    // The puzzle somebody is brought to (iOS PuzzlesScreen.read): wait out the standing load, read the list again,
    // since it was added a moment ago and others may have been with it, then hand the card to the screen to scroll
    // to and ring. An id this account does not hold focuses nothing.
    var focusId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(toShow) {
        val puzzleId = toShow ?: return@LaunchedEffect
        // The same card again is rung again.
        focusId = null
        snapshotFlow { loading }.first { !it }
        reload(reaching = puzzleId)
        focusId = puzzleId.takeIf { id -> puzzles.any { it.puzzleId == id } }
        onPuzzleShown()
    }

    // One start at a time: a second press while one is out does nothing (iOS PuzzlesScreen.start). [begin] answers
    // why the game did not start, which its card says, or null.
    fun start(puzzle: PuzzleSummary, begin: suspend () -> String?) {
        if (startingId != null) return
        scope.launch {
            startingId = puzzle.puzzleId
            startFailures = startFailures - puzzle.puzzleId
            begin()?.let { startFailures = startFailures + (puzzle.puzzleId to it) }
            startingId = null
        }
    }

    PuzzlesScreen(
        puzzles = puzzles,
        places = crews.model.places,
        ground = ground,
        isLoading = loading,
        isRefreshing = refreshing,
        error = error,
        startingId = startingId,
        startFailures = startFailures,
        onStart = { puzzle ->
            if (crews.model.hasChoice(crews.next)) {
                choosing = puzzle
            } else {
                start(puzzle) {
                    runCatching {
                        val created = session.api.createGame(CreateGameRequest(puzzle.puzzleId, null))
                        session.api.game(created.gameId)
                    }
                        .onSuccess { onStarted(it) }
                        // The inline card sentence keys on the §12 code (null for network weather);
                        // the raw exception never reaches the card.
                        .exceptionOrNull()?.startFailureSentence()
                }
            }
        },
        playWith = PlayWith(crews.model, crews.next) { puzzle, whom ->
            start(puzzle) {
                val game = NewGameModel(puzzle.puzzleId, crews.model, crews.next)
                game.start(whom)?.let { started(it, whom) }
                game.problem
            }
        },
        onRefresh = { scope.launch { refreshing = true; reload(); refreshing = false } },
        onLoadMore = {
            val cursor = nextBefore
            if (!exhausted && !loadingMore && cursor != null) {
                scope.launch {
                    loadingMore = true
                    runCatching { session.api.listPuzzles(before = cursor) }
                        .onSuccess { page ->
                            puzzles = puzzles + page.rows
                            nextBefore = page.nextBefore
                            exhausted = page.rows.isEmpty() || page.nextBefore == null
                        }
                        .onFailure { exhausted = false }
                    loadingMore = false
                }
            }
        },
        onCreate = onCreate,
        rememberedCount = rememberedCount,
        focusId = focusId,
        showsBlocks = crews.model.isOn,
        slop = slop,
        files = files,
        onStudio = onStudio,
    )
}

/** The caller's puzzles, newest first: the first page, and on to [reaching] where one is looked for. */
private suspend fun CrossyApiClient.puzzles(reaching: String?): ApiPage<PuzzleSummary> {
    var page = listPuzzles()
    while (reaching != null && page.rows.none { it.puzzleId == reaching }) {
        val next = listPuzzles(before = page.nextBefore ?: break)
        page = ApiPage(page.rows + next.rows, next.nextBefore)
    }
    return page
}

/** The signed-in gate: load GET /me and route on the server-computed needsName (onboarding before
 *  any game exists, docs/design/name-onboarding §7). A load failure is never a dead end and never a
 *  sign-out (INV-11): it shows a retry, so a transient /me hiccup cannot brick entry. */
@Composable
private fun ArrivalHost(
    session: AppSession,
    onNeedsName: (MeResponse) -> Unit,
    onReady: (MeResponse) -> Unit,
    // A maker's puzzles are on this phone, network or none. Null for whoever has no Studio, as far as this phone has heard.
    onStudio: (() -> Unit)?,
) {
    var error by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableStateOf(0) }
    LaunchedEffect(reloadKey) {
        error = null
        runCatching { session.api.me() }
            .onSuccess { me -> if (me.needsName) onNeedsName(me) else onReady(me) }
            .onFailure { error = it.arrivalFailure().sentence }
    }
    Scaffold { inner ->
        Column(
            modifier = Modifier.fillMaxSize().padding(inner).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            val message = error
            if (message == null) {
                // A routing decision with no shape to hold (docs/design/loading.md): a spinner, shown
                // only after the loading wait so a fast /me never flashes it.
                DelayedProgressIndicator()
            } else {
                Text(Copy.arrival.name.loadFailed, fontSize = 15.sp)
                Text(
                    message,
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp, bottom = 12.dp),
                )
                Button(onClick = { reloadKey += 1 }) { Text(Copy.arrival.name.retry) }
                if (onStudio != null) TextButton(onStudio) { Text(Copy.shell.nav.studio) }
            }
        }
    }
}

/** The onboarding gate host: owns the DisplayNameOnboardingModel and the /me write behind it. The
 *  screen is a pure function of the model's state; the resilient submit loop (R4) lives in the
 *  model, so this host only wires the model to the screen and reports the saved name upward. */
@Composable
private fun OnboardingHost(session: AppSession, prefill: String, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    val model = remember {
        DisplayNameOnboardingModel(
            prefill = prefill,
            submit = { name -> submitDisplayName(session, name) },
            onSaved = { _ -> onDone() },
        )
    }
    DisplayNameOnboardingScreen(
        draft = model.draft,
        onDraftChange = { model.draft = it },
        canSubmit = model.canSubmit,
        isSaving = model.isSaving,
        errorMessage = if (model.hasError) displayNameErrorCopy(model.errorCode) else null,
        onSubmit = { scope.launch { model.submitDraft() } },
        // The live puck preview reads the person's real roster color from their id (iOS shows one in
        // the gate); the avatar is left to the Settings card, which has the /me url in hand.
        userId = session.selfUserId ?: "",
    )
}

/** The Settings host: load GET /me, then render the Settings tree over the loaded identity. The
 *  Profile page's name editor reuses onboarding's DisplayNameOnboardingModel and submitDisplayName
 *  (one write path), so a name edit is the same resilient submit. */
@Composable
private fun SettingsHost(
    session: AppSession,
    colours: ColoursControl,
    plan: PlanOnSettings,
    liveUpdates: LiveUpdateSwitch,
    onBack: () -> Unit,
    deleteAccount: suspend () -> Unit,
    onSignOut: () -> Unit,
    onDeleted: () -> Unit,
    onReactionSetChanged: (List<String>?) -> Unit,
    onMeChanged: (MeResponse) -> Unit = {},
) {
    var me by remember { mutableStateOf<MeResponse?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableStateOf(0) }
    LaunchedEffect(reloadKey) {
        error = null
        runCatching { session.api.me() }
            .onSuccess { me = it; onMeChanged(it) }
            .onFailure { error = it.arrivalFailure().sentence }
    }
    val context = LocalContext.current
    val loaded = me
    if (loaded == null && error == null) {
        // The root page's own rows hold their place while /me is out (docs/design/loading.md): the
        // shape is known before the person is, so no spinner stands in for it.
        SettingsLoading(
            onDone = onBack,
            plan = plan,
            liveUpdates = liveUpdates,
            onOpenLegal = { page -> AuthBrowser.open(context, legalUrl(page)) },
            version = appVersion(),
        )
        return
    }
    if (loaded == null) {
        Scaffold { inner ->
            Column(
                modifier = Modifier.fillMaxSize().padding(inner).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                val message = error
                if (message != null) {
                    Text(Copy.settings.loadError.message, fontSize = 15.sp)
                    // The coded §12 sentence (the composition root mapped the code through
                    // ArrivalFailure); the raw exception never reaches the screen.
                    Text(
                        message,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                    Button(onClick = { reloadKey += 1 }, modifier = Modifier.padding(top = 12.dp)) {
                        Text(Copy.settings.loadError.retry)
                    }
                    Button(onClick = onBack, modifier = Modifier.padding(top = 8.dp)) { Text(Copy.settings.loadError.back) }
                }
            }
        }
        return
    }
    SettingsContent(session, loaded, colours, plan, liveUpdates, onBack, deleteAccount, onSignOut, onDeleted, onReactionSetChanged, onMeChanged)
}

@Composable
private fun SettingsContent(
    session: AppSession,
    me: MeResponse,
    colours: ColoursControl,
    plan: PlanOnSettings,
    liveUpdates: LiveUpdateSwitch,
    onBack: () -> Unit,
    deleteAccount: suspend () -> Unit,
    onSignOut: () -> Unit,
    onDeleted: () -> Unit,
    onReactionSetChanged: (List<String>?) -> Unit,
    onMeChanged: (MeResponse) -> Unit,
) {
    val context = LocalContext.current
    // The per-device typing prefs (the same persisted store the room reads) and the avatar cache the
    // identity puck reads (iOS: this screen owns its own instance, outside the room).
    val navPrefs = rememberNavigationSettingsStore()
    val avatarCache = rememberAvatarImageCache()
    val avatar = rememberAvatarBitmap(avatarCache, me.avatarUrl)
    // The Reactions page's state: seeded from /me's reactionSet (null = the defaults), one write path
    // behind updateReactionSet, and a saved canonical set reported up so the room's fan follows.
    val reactions = remember {
        ReactionSetEditorModel(
            initialPersonal = me.reactionSet,
            save = { set -> submitReactionSet(session, set) },
            onSaved = onReactionSetChanged,
        )
    }
    SettingsScreen(
        identity = AccountIdentity(
            userId = me.userId,
            displayName = me.displayName,
            provider = accountProvider(session.auth.provider),
            isGuest = me.isAnonymous,
            features = me.features,
        ),
        solving = navPrefs.solvingPrefs,
        onSolvingChange = navPrefs::update,
        // Colours: the root's store, so a choice repaints the app the moment it is tapped.
        colours = colours,
        liveUpdates = liveUpdates,
        onSignOut = onSignOut,
        onDone = onBack,
        // The two-beat delete: tombstone the account (DELETE /account), purge the local session the
        // same way sign-out does (but no vendor logout: the account is gone), then land at sign-in.
        // A rejection carries its §12 code back for the inline sentence (INV-11: never a lockout).
        onDeleteAccount = {
            try {
                deleteAccount()
                session.auth.purgeForAccountDeletion()
                session.clearSession()
                onDeleted()
                DeleteAccountResult.Success
            } catch (e: CancellationException) {
                throw e
            } catch (e: CrossyApiError) {
                DeleteAccountResult.Failure(e.apiCodeString)
            } catch (e: Exception) {
                DeleteAccountResult.Failure(null)
            }
        },
        // The Profile name editor: the same resilient PATCH /me submit onboarding uses.
        onSaveDisplayName = { name -> submitDisplayName(session, name, onMeChanged) },
        plan = plan,
        reactions = reactions,
        onOpenLegal = { page -> AuthBrowser.open(context, legalUrl(page)) },
        version = appVersion(),
        avatar = avatar,
    )
}

/** Map one `PATCH /me {reactionSet}` round trip into the ReactionSetOutcome the editor model acts on
 *  (the submitDisplayName twin). A REACTION_SET_* rejection keeps the draft for a correction; a 429
 *  carries its Retry-After; every other failure (transport, 5xx, even a post-refresh 401) is retryable
 *  within the model's bound and never signs the person out (INV-11). The server's canonical set is what
 *  the client adopts (a null reactionSet in the response = the defaults). */
private suspend fun submitReactionSet(session: AppSession, set: List<String>?): ReactionSetOutcome =
    try {
        val me = session.api.updateReactionSet(set)
        ReactionSetOutcome.Saved(me.reactionSet)
    } catch (e: CrossyApiError.RateLimited) {
        ReactionSetOutcome.RateLimited(e.retryAfterSeconds)
    } catch (e: CrossyApiError) {
        val code = e.apiCodeString
        if (code != null && code.startsWith("REACTION_SET_")) ReactionSetOutcome.Rejected(code)
        else ReactionSetOutcome.Retryable(code)
    }

/** Map one `PATCH /me` round trip into the DisplayNameOutcome the onboarding model acts on. A
 *  NAME_* rejection keeps the field for a correction; a 429 carries its Retry-After; every other
 *  failure (transport, 5xx, even a post-refresh 401) is retryable within the model's bound and
 *  never signs the person out (INV-11). The server's canonical value is what the client adopts. */
private suspend fun submitDisplayName(
    session: AppSession,
    name: String,
    onSaved: (MeResponse) -> Unit = {},
): DisplayNameOutcome =
    try {
        val me = session.api.updateDisplayName(name)
        onSaved(me)
        DisplayNameOutcome.Saved(me.displayName ?: name)
    } catch (e: CrossyApiError.RateLimited) {
        DisplayNameOutcome.RateLimited(e.retryAfterSeconds)
    } catch (e: CrossyApiError) {
        val code = e.apiCodeString
        if (code != null && code.startsWith("NAME_")) DisplayNameOutcome.NameRejected(code)
        else DisplayNameOutcome.Retryable(code)
    }

/** The live camera for a camera sheet: CameraX, or in a debug build the local stack's stand-in. */
@Composable
internal fun CodeScanner(feed: CodeScannerFeed, modifier: Modifier) {
    val standIn = CodeCameraStandIn.payload
    if (BuildConfig.DEBUG && standIn != null) {
        CodeCameraStandIn.View(standIn, feed, modifier)
    } else {
        CameraScanView(feed = feed, modifier = modifier)
    }
}

/** Join a room, the camera sheet over the shell (iOS JoinCodeScreen): a code read or typed joins
 *  through POST /games/join and loads the room's view; the sheet shows the accepted beat and closes,
 *  and the room opens. A refusal stands in the sheet in its coded sentence; DENIED is final. */
@Composable
private fun JoinHost(
    session: AppSession,
    ground: GridGround,
    prefill: String,
    onClose: () -> Unit,
    onJoined: (GameView) -> Unit,
) {
    val camera = rememberCodeCamera()
    var joined by remember { mutableStateOf<GameView?>(null) }
    CodeBottomSheet(
        kind = CodeSheetKind.JOIN,
        ground = ground,
        cursor = session.selfUserId?.let { IdentityRoster.color(it) },
        camera = camera,
        scanner = { feed, modifier -> CodeScanner(feed, modifier) },
        prefill = prefill,
        send = { code ->
            runCatching {
                val membership = session.api.joinGame(code)
                session.api.game(membership.gameId)
            }.fold(
                onSuccess = { joined = it; CodeAnswer.Accepted },
                onFailure = {
                    val failure = it.arrivalFailure()
                    CodeAnswer.Refused(failure.sentence, failure.isFinal)
                },
            )
        },
        onAccepted = {
            onClose()
            joined?.let(onJoined)
        },
        onDismiss = onClose,
    )
}

@Composable
private fun CreateHost(
    session: AppSession,
    onBack: () -> Unit,
    onCreated: (GameView) -> Unit,
    toShow: String?,
    onPuzzleShown: () -> Unit,
    files: FilesOnPage,
) {
    var puzzles by remember { mutableStateOf<List<PuzzleSummary>>(emptyList()) }
    var chosenId by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        runCatching { session.api.listPuzzles() }.onSuccess { puzzles = it.rows }
    }
    // A file opened here brings the puzzle for the game.
    LaunchedEffect(toShow) {
        val puzzleId = toShow ?: return@LaunchedEffect
        runCatching { session.api.puzzles(reaching = puzzleId) }.onSuccess { puzzles = it.rows }
        chosenId = puzzleId
        onPuzzleShown()
    }

    CreateGameScreen(
        puzzles = puzzles,
        chosenId = chosenId,
        onChoose = { chosenId = it },
        isBusy = busy,
        error = error,
        onCreate = { puzzleId, name ->
            scope.launch {
                busy = true
                error = null
                runCatching {
                    val created = session.api.createGame(CreateGameRequest(puzzleId, name))
                    session.api.game(created.gameId)
                }.onSuccess { onCreated(it) }.onFailure { error = it.startFailureSentence() }
                busy = false
            }
        },
        onBack = onBack,
        files = files,
    )
}

/** The room host: build one GameStore and run it for the screen's life. A live room (wsUrl
 *  present) runs the real :session stack: SessionDriver dials a fresh WebSocketTransport per
 *  attempt with the store's bearer, resumes from the store's seq on a redial, and executes the
 *  store-decided backoff (AD-6). The demo room (wsUrl null) runs the scripted transport, no
 *  server. Confinement to the main dispatcher is the composition root's job (AAD-2); the compose
 *  coroutine scope is main-confined, so the store's single consumption loop runs there. */
@Composable
private fun RoomHost(
    session: AppSession,
    factory: RoomTransportFactory,
    pictures: PictureShelf,
    puzzle: ClientPuzzle,
    roomName: String?,
    puzzleFacts: RoomPuzzleFacts,
    selfUserId: String,
    demo: Boolean,
    // The game's REST id, the §12 room operations' key (abandon, kick, role change); null for the
    // demo room, which has no REST game behind it, so those affordances no-op or hide.
    gameId: String?,
    wsUrl: String?,
    inviteCode: String?,
    roster: List<Participant>,
    ending: GameEnding,
    opening: RoomOpening,
    reactionEmojis: List<String>,
    crew: CrewBrief?,
    arrival: CrewsArrival?,
    landing: RoomLanding?,
    crewFinish: CrewFinishRoom?,
    away: LiveRoomsInApp,
    asks: AsksInApp,
    crews: List<Crew>,
    isGuest: Boolean,
    askedAbout: ClueName?,
    onExit: () -> Unit,
    /** The person has gone from the room, by whichever way, while the game goes on. */
    onLeftRunning: () -> Unit,
    /** Where what a press came to is said. The app's, so that what this room said is there when the person comes back to it
     *  within its time. */
    places: Places,
) {
    val scope = rememberCoroutineScope()
    // The person's typing-advance prefs (personal-settings slice 1): the same persisted store Settings
    // writes, read on room entry so a change made in Settings is honored the next time the room opens
    // (Android's single-screen shell never composes both at once, so entry read IS the live match).
    val navPrefs = rememberNavigationSettingsStore()
    // The solve haptics (Wave 7.5 / DESIGN.md §7): the player over the live View and Vibrator, and the
    // receive-haptics preference read on room entry (a stored default, ON, no Settings UI, matching iOS).
    val haptics = rememberSolveHapticPlayer()
    val reactionSettings = rememberReactionSettingsStore()
    val rebusHint = rememberRebusHint()
    val endgameSpeed = rememberEndgameSpeed()
    val endgame = remember(gameId, session) {
        val routes = EndgameRoutes(session.api)
        endgameHostFor(
            gameId = gameId,
            reads = EndgameReads(keystrokes = { routes.keystrokes(it) }, picks = { routes.picks(it) }),
            opening = opening,
            speed = endgameSpeed,
        )
    }
    // The store is born, then seeded with what the first answer said BEFORE the socket dials, so the
    // players pill stands at its true width and a done room retires its deck from the first frame
    // (the seeded-birth rule, DESIGN.md §4, §12; mirrors RealRoom.init). Each seed gates itself to
    // `connecting`, so the welcome always wins; an empty roster and a game that is not over are no-ops.
    val store = remember(puzzle) {
        GameStore().apply {
            if (roster.isNotEmpty()) seedRoster(roster)
            seed(ending)
        }
    }
    // The kicked terminal (PROTOCOL.md §6): the store hands the notice off here and the composition
    // root raises the exit (mirrors RealRoom's chrome.kicked flag). The driver stops redialing the
    // instant a kick lands (wired in the effect below), so no silent reconnect loop runs behind the
    // KickedExit notice.
    var kicked by remember(puzzle) { mutableStateOf(false) }
    // The server refused a redial for good, so the driver has stopped: the host removed the person while
    // their phone slept, or the room is not theirs to open any more.
    var refused by remember(puzzle) { mutableStateOf<ErrorCode?>(null) }
    // The instant the driver's next reconnect dial is due (SessionDriver.onReconnectScheduled). The
    // room bar counts it down while reconnecting; a stale value after the socket returns live is never
    // rendered (the chip gates on sync), so no clear step is needed (DESIGN.md §8).
    var reconnectRetryAt by remember(puzzle) { mutableStateOf<Long?>(null) }
    // What the room says of itself (RoomNotice): what End game, remove and the share card say when they fail after
    // their sheet or button is gone, and the Copy link confirmation below Android 13. RoomScreen shows it.
    val notices = remember(puzzle, places) { RoomNoticeModel(places, gameId.orEmpty()) }
    // Making the crew for this game put the last puzzle in it, and New game has gone.
    val lastPuzzle = remember(gameId) { crewFinish?.crews?.takeRoomLine() }
    LaunchedEffect(notices, lastPuzzle) {
        if (lastPuzzle == null) return@LaunchedEffect
        delay(900)
        notices.post(RoomNotice.ofCrews(lastPuzzle))
    }
    val roomAsks = rememberRoomAsks(session, gameId, scope, notices, asks, crews, isGuest, askedAbout)
    // The room's TV switches (PROTOCOL.md §9b) while it is being solved, null otherwise: a narrow
    // flow, so only the share sheet that reads it recomposes when a switch moves.
    val tvOptions by remember(store) {
        store.render
            .map { if (it.status == crossy.protocol.GameStatus.ONGOING) it.screenOptions else null }
            .distinctUntilChanged()
    }.collectAsState(initial = null)
    // Inviting a crew while the puzzle is being solved (PROTOCOL.md §12d), from the share sheet.
    val crewInvite = rememberCrewInvite(crewFinish, store, puzzle, isOut = { kicked || refused != null }, notices)
    // The room's crew as it is now, for the finish and for a change of colour.
    val crewNow = if (crewInvite == null) crew else crewInvite.crew?.brief
    // The room's TVs and Show on a TV (PROTOCOL.md §12b): the share sheet lists them with
    // Disconnect and opens the camera sheet. Null for the demo room, which has no game to show.
    val screens = remember(gameId) {
        gameId?.let { id ->
            ScreensModel(
                port = ScreensRoutes(session.api, id),
                scope = scope,
                me = { store.render.value.selfUserId },
                nameOf = { userId -> store.render.value.participants.firstOrNull { it.userId == userId }?.displayName },
                options = { tvOptions },
                setOptions = { openClues, joinCode -> store.setScreenOptions(openClues = openClues, joinCode = joinCode) },
                myColor = {
                    val self = store.render.value.selfUserId
                    store.render.value.participants.firstOrNull { it.userId == self }
                        ?.let { IdentityRoster.colorForWireColor(it.color) }
                        ?: self?.let(IdentityRoster::color)
                },
                onConnected = { notices.post(RoomNotice.TV_CONNECTED) },
            )
        }
    }
    var tvSheetOpen by remember(puzzle) { mutableStateOf(false) }
    // The share surface: the pure ShareInvite builds the canonical short link from the configured
    // host (AppConfig.INVITE_HOST); tapping the chip opens the share sheet (iOS ShareMenu shape:
    // copy-link, system-share, show-QR over that link). The sheet and its QR are pure :ui
    // (ShareSheet), but the composition root presents them and owns the two platform acts the rows
    // report — the system share sheet and the clipboard (AD-2, the iOS split). A null shareLink means
    // no code (the demo room), so RoomBar shows no share affordance and the sheet never opens.
    val context = LocalContext.current
    val ground = currentGround()
    val shareLink = remember(inviteCode) { ShareInvite.url(AppConfig.inviteHost(), inviteCode) }
    var shareOpen by remember(puzzle) { mutableStateOf(false) }
    val onShare: (() -> Unit)? = shareLink?.let { { shareOpen = true } }
    // Nobody has been asked to a game for anyone with the link, so the link is the next thing.
    LaunchedEffect(arrival, shareLink) {
        if (arrival != CrewsArrival.BY_LINK || shareLink == null) return@LaunchedEffect
        delay(900)
        shareOpen = true
    }
    // The solved room's Share… link, minted once per room through the same idempotent
    // POST /games/{id}/share the share card rides. Null for the demo room (no gameId).
    val solvedShareLink = remember(gameId) {
        gameId?.let { id ->
            SolvedShareLink {
                runCatching { session.api.mintShare(id).shareUrl }
                    .onFailure { android.util.Log.w("CrossyRoom", "share link failed: ${it::class.simpleName}") }
                    .getOrThrow()
            }
        }
    }
    // What this phone keeps of the room while its person is away, asked for at the moment they leave.
    if (gameId != null) {
        val isInRoom by rememberUpdatedState(!kicked && refused == null)
        DisposableEffect(store, gameId) {
            fun facts() = liveRoomFacts(store.render.value, puzzle, gameId, roomName, isInRoom)
            val takeDown = away.rooms.shows(::facts)
            onDispose {
                takeDown()
                if (facts().isRunning) onLeftRunning()
            }
        }
    }
    DisposableEffect(puzzle) {
        val job = scope.launch {
            if (wsUrl != null) {
                SessionDriver(
                    store = store,
                    // The driver owns the clock and hands the root the instant the next dial is due
                    // (DESIGN.md §8): the room bar shows it as the quiet countdown while reconnecting.
                    onReconnectScheduled = { deadline -> reconnectRetryAt = deadline },
                    onRefused = { refused = it },
                    makeTransport = {
                        WebSocketTransport(
                            url = wsUrl,
                            tokenProvider = { session.bearerToken() },
                            resumeFromSeq = store.render.value.seq.takeIf { it > 0 },
                        )
                    },
                ).run()
            } else {
                val transport = factory.create(puzzle, selfUserId, demo)
                transport.connect()
                store.run(transport)
            }
        }
        // A kick raises the calm terminal AND stops the redial loop at once: the server denylisted us
        // (PROTOCOL.md §12), so there is nothing to reconnect to. iOS lets the KickedExit replace the
        // room and the room's task unwind; cancelling the job here is that unwind, so the store's
        // post-close `reconnecting` never redials silently behind the notice.
        store.onKicked = {
            kicked = true
            job.cancel()
        }
        onDispose {
            store.onKicked = null
            job.cancel()
        }
    }
    // The completion share card (design/post-game/SHARE.md; Wave 14.6): mint the game's public share link
    // (POST /games/{id}/share, member + completed gated server-side, idempotent), fetch the SERVER-rendered card PNG
    // (the single visual source of truth, no native renderer) for the app's mode, and hand the image plus the link to
    // the system share sheet through a narrowly-scoped FileProvider (EXTRA_STREAM the card with a per-share read
    // grant, EXTRA_TEXT the share URL). Null for the demo room, which offers none. Every failure (a not-completed
    // 404, offline, a card fetch fault) is logged and said by the room's notice; the person canceling the chooser is
    // not a failure.
    val isDark by rememberUpdatedState(ground.isDark)
    val shareCard = remember(gameId, notices) {
        gameId?.let { id ->
            ShareCardAct(scope) {
                runCatching {
                    val share = session.api.mintShare(id)
                    val cardUrl = ShareCard.pngUrl(share.shareUrl, if (isDark) ShareCard.Ground.DARK else ShareCard.Ground.LIGHT)
                    val uri = withContext(Dispatchers.IO) {
                        ShareCardExport.download(context, session.httpClient, cardUrl, ShareCard.FILE_NAME)
                    }
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "image/png"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        putExtra(Intent.EXTRA_TEXT, share.shareUrl)
                        // The chooser reads the streamed card through this grant; ClipData carries
                        // the same Uri so the grant applies to every target the sheet offers.
                        clipData = ClipData.newRawUri(null, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    context.startActivity(Intent.createChooser(send, null))
                }.onFailure {
                    android.util.Log.w("CrossyRoom", "share card failed: ${it::class.simpleName}")
                    if (it !is CancellationException) notices.post(RoomNotice.SHARE_CARD_FAILED)
                }
            }
        }
    }
    // A kicked player gets the calm terminal treatment (EXPERIENCE.md §5): the room is replaced by the
    // one honest sentence and the way back to Rooms, no board left to browse (mirrors iOS SolveScreen's
    // kicked branch). Every other state renders the room.
    // The roster sheet's avatar bridge: the room owns one url-keyed cache (the AAD-2 split the
    // Settings puck already holds) and hands :ui a resolved-image reader; every roster row shares it,
    // so one member's avatar fetches once however many times the sheet opens.
    val avatarCache = rememberAvatarImageCache()
    val avatars = RosterAvatars { url -> rememberAvatarBitmap(avatarCache, url) }
    if (kicked || refused == ErrorCode.DENIED) {
        KickedExit(ground = ground, onExit = onExit)
    } else if (refused != null) {
        KickedExit(ground = ground, onExit = onExit, sentence = Copy.common.errors.unknown)
    } else {
        RoomScreen(
            store = store,
            puzzle = puzzle,
            roomName = roomName,
            puzzleFacts = puzzleFacts,
            gameId = gameId,
            onExit = onExit,
            onShare = onShare,
            reactionEmojis = reactionEmojis,
            reconnectRetryAt = reconnectRetryAt,
            navigationPrefs = navPrefs.navigationPrefs,
            swipeTuning = navPrefs.swipeSensitivity.tuning,
            markStyle = navPrefs.boardMarkStyle,
            makesRoom = navPrefs.makesRoom,
            around = remember(gameId, crewNow, session, landing) {
                // Somebody who came for a clue is shown the board it is on.
                gameId?.let { AroundRoom(opensAs = it.takeIf { landing == null && askedAbout == null }, colours = roomColours(session.api, it, crewNow)) }
            },
            crewFinish = remember(crewFinish, crewInvite?.crew) { crewFinish?.of(crewInvite?.crew) },
            landing = landing,
            dressing = rememberRoomDressing(gameId, session.api, pictures, navPrefs),
            me = selfUserId,
            endingUnsaid = ending == GameEnding.Unsaid,
            asks = roomAsks,
            haptics = haptics,
            receiveReactionHaptics = reactionSettings.receiveHapticsEnabled,
            rebusHint = rebusHint,
            avatars = avatars,
            // The room check reaches a real server only over the live socket (design R8; PROTOCOL.md
            // §5, §10): the demo room runs the scripted transport, which DROPS checkPuzzle, so it must
            // not grow the row. `wsUrl != null` is the live-transport gate the driver keys on above.
            supportsRoomCheck = wsUrl != null,
            endgame = endgame,
            notices = notices,
            // The host's end-game (POST /games/{id}/abandon, PROTOCOL.md §12; mirrors RealRoom.endGame):
            // the server settles the terminal state and the `gameAbandoned` event reaches the store over
            // the live socket, so the room freezes through the same path a peer's abandon would.
            // Host-only is the server's to enforce; the facts sheet offers this only to the host. The
            // sheet has closed by the time a failure lands, so the room's notice says it (RoomNotice).
            // Null for the demo room, so its facts sheet never offers End game.
            onEndGame = gameId?.let { id ->
                {
                    scope.launch {
                        runCatching { session.api.abandonGame(id) }
                            .onFailure {
                                android.util.Log.w("CrossyRoom", "abandon failed: ${it::class.simpleName}")
                                if (it !is CancellationException) notices.post(RoomNotice.END_GAME_FAILED)
                            }
                    }
                }
            },
            // Kick (host, DELETE /games/{id}/members/{userId}; mirrors RealRoom.kick): the server
            // removes membership, writes the denylist, and disconnects their sockets. No frame tells
            // THIS host's socket, so the confirmed removal is reflected into the store at once instead
            // of at the next snapshot (PROTOCOL.md §12). The roster sheet has closed by the time a
            // failure lands, so the room's notice says it.
            onKick = { userId ->
                gameId?.let { id ->
                    scope.launch {
                        runCatching {
                            session.api.kickMember(id, userId)
                            store.removeParticipant(userId)
                        }.onFailure {
                            android.util.Log.w("CrossyRoom", "kick failed: ${it::class.simpleName}")
                            if (it !is CancellationException) notices.post(RoomNotice.REMOVE_FAILED)
                        }
                    }
                }
            },
            // Join in (spectator -> solver, POST /games/{id}/role, the only server-supported
            // transition): the session reseats this socket but announces nothing, so the store seats
            // self in the confirmed role at once; others see it at their next snapshot.
            onJoinIn = {
                gameId?.let { id ->
                    scope.launch {
                        runCatching { store.joinIn { session.api.changeRole(id, Role.SOLVER).role } }
                            .onFailure {
                                android.util.Log.w("CrossyRoom", "role change failed: ${it::class.simpleName}")
                                if (it !is CancellationException) notices.post(RoomNotice.joinInFailed(it.arrivalFailure()))
                            }
                    }
                }
            },
            // Who solved each square first (GET /games/{id}/analysis; mirrors iOS RealRoom.fetchAnalysis).
            // Null for the demo room (no gameId). Member-gated and completed-only server-side (PROTOCOL.md
            // section 12); a 404 during the completion race, transport weather, or a decode fault returns
            // null, and AnalysisModel tries a few times. INV-6-safe (userIds and numbers only).
            fetchAnalysis = gameId?.let { id ->
                suspend { runCatching { analysisFromView(session.api.gameAnalysis(id)) }.getOrNull() }
            },
            shareCard = shareCard,
        )
    }
    // The share sheet the chip opens: pure :ui over the link (ShareSheet), presented here so it can
    // close over the two platform acts its rows report — the system share sheet and the clipboard
    // (the app target owns both, AD-2). Guarded on the link and the code, so it exists only when
    // there is something to share.
    val link = shareLink
    if (shareOpen && link != null && inviteCode != null) {
        // The sheet's one link: Copy link, Share… and the QR all pass it on. A solved room's is the
        // solve's share link, not the invite, whose preview always reads "You're invited"
        // (SolvedShareLink; the invite if the mint fails). The demo room has no gameId, so no mint,
        // and keeps the invite. Remembered for this opening of the sheet, so a recomposition never
        // restarts the QR's wait; the next opening reads the room's status afresh.
        val sheetLink = remember(link, solvedShareLink) {
            ShareSheetLink(link, store.render.value.status, solvedShareLink)
        }
        ShareSheet(
            ground = ground,
            code = inviteCode,
            link = sheetLink,
            onSystemShare = {
                scope.launch {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, sheetLink.url())
                        // The system's sheet reads no page, so the invite brings its page's title and picture.
                        sheetLink.previewTitle?.let { title ->
                            putExtra(Intent.EXTRA_TITLE, title)
                            runCatching { withContext(Dispatchers.IO) { ShareCardExport.invite(context) } }.getOrNull()?.let {
                                clipData = ClipData.newRawUri(null, it)
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                        }
                    }
                    context.startActivity(Intent.createChooser(send, null))
                }
            },
            // The sheet closes on the tap. Android 13 and later confirms the copy itself; before 13 the
            // room's notice says Copied (RoomNotice.afterCopy).
            onCopyLink = {
                scope.launch {
                    val url = sheetLink.url()
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText(sheetLink.clipboardLabel, url))
                    RoomNotice.afterCopy(Build.VERSION.SDK_INT)?.let(notices::post)
                }
            },
            onDismiss = { shareOpen = false },
            screens = screens,
            onShowOnTv = { tvSheetOpen = true },
            crews = crewInvite,
        )
    }
    // Show on a TV: the camera sheet, its six squares in two threes. It closes itself once the code
    // is accepted; however it leaves, the room then says the TV is on its way (ScreensModel).
    if (tvSheetOpen && screens != null) {
        val camera = rememberCodeCamera()
        CodeBottomSheet(
            kind = CodeSheetKind.SCREEN,
            ground = ground,
            cursor = screens.cursor,
            camera = camera,
            scanner = { feed, modifier -> CodeScanner(feed, modifier) },
            send = { screens.pair(it) },
            onAccepted = { tvSheetOpen = false; screens.sheetClosed() },
            onDismiss = { tvSheetOpen = false; screens.sheetClosed() },
        )
    }
}

/** The room's three screen-seat calls over the REST client (ScreensPort). */
private class ScreensRoutes(private val api: crossy.api.CrossyApiClient, private val gameId: String) : ScreensPort {
    override suspend fun redeem(code: String): ScreensCall =
        runCatching { api.redeemScreen(gameId, code) }.fold(
            onSuccess = { ScreensCall.Done },
            onFailure = { ScreensCall.Refused(it.arrivalFailure().code) },
        )

    override suspend fun list(): List<ScreenSeatView>? = runCatching { api.screens(gameId).screens }.getOrNull()

    override suspend fun disconnect(seatId: String): Boolean = runCatching { api.revokeScreen(gameId, seatId) }.isSuccess
}
