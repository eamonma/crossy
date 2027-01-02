// The solve room (iOS SolveScreen, trimmed to the Wave A4 functional bar): the top bar, the Canvas
// grid, the active-clue bar, and the key deck, composed over one GameStore's StateFlow. A pure
// function of the render model plus the local selection; every intent flows through InputActions so
// the screen cannot drift from the navigation vectors, and every mutation goes to the store's
// command path (optimistic overlay, INV-10). Presence, cursor relay, and the terminal freeze all
// read the same render model the grid draws from.

package crossy.ui

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.togetherWith
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.withFrameMillis
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.design.AttributionSwitches
import crossy.design.IdentityRoster
import crossy.design.crosstopher.BoardWakeRun
import crossy.design.crosstopher.FinishWakeChooser
import crossy.design.crosstopher.FinishWakeRun
import crossy.design.crosstopher.MilestoneWatch
import crossy.design.crosstopher.WakeKind
import crossy.boards.BoardReading
import crossy.finishsound.FinishGrid
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.DisplayName
import crossy.protocol.GameStatus
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.RouteResult
import crossy.protocol.WirePersonality
import crossy.protocol.WireTitles
import crossy.store.BoardNavigation
import crossy.store.GameStore
import crossy.store.RenderModel
import crossy.store.SyncState
import crossy.store.endgame.EndgameData
import crossy.store.endgame.Reveal
import crossy.store.endgame.RoomOpening
import crossy.store.endgame.endgameData
import crossy.store.endgame.picksOnly
import crossy.ui.asks.width
import crossy.ui.finishsound.rememberFinishSound
import crossy.ui.inplace.ClueBarSays
import crossy.ui.inplace.DynamicClueBar
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import crossy.ui.inplace.RoomSays
import crossy.ui.inplace.Says
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import crossy.ui.around.AroundActs
import crossy.ui.around.AroundEveryone
import crossy.ui.around.AroundLayer
import crossy.ui.around.AroundLine
import crossy.ui.around.AroundLit
import crossy.ui.around.AroundLooked
import crossy.ui.around.AroundModel
import crossy.ui.around.AroundOne
import crossy.ui.around.AroundOpening
import crossy.ui.around.AroundPeople
import crossy.ui.around.AroundPicture
import crossy.ui.around.AroundRoom
import crossy.ui.around.LocalAroundClock
import crossy.ui.around.YourColour
import crossy.ui.around.aroundFacts
import crossy.ui.around.aroundTitle
import crossy.ui.around.slot
import crossy.ui.around.stepsBack
import crossy.ui.asks.AskClues
import crossy.ui.asks.AskContext
import crossy.ui.asks.AskLine
import crossy.ui.asks.AskLineView
import crossy.ui.asks.AskMenu
import crossy.ui.asks.AskMenuOnBoard
import crossy.ui.asks.AskMenuView
import crossy.ui.asks.AskPeople
import crossy.ui.asks.AskRoomModel
import crossy.ui.asks.AskTile
import crossy.ui.asks.isFilledIn
import crossy.ui.asks.label
import crossy.ui.asks.named
import crossy.store.VoteView
import crossy.ui.hands.HandAsked
import crossy.ui.hands.HandReading
import crossy.ui.hands.HandReadingLayer
import crossy.ui.hands.LocalFinishedHands
import crossy.ui.hands.roomHands
import crossy.ui.copy.Copy
import crossy.ui.ending.EndingSource
import crossy.ui.ending.PuzzleEnding
import crossy.ui.ending.SolvedBoard
import crossy.ui.ending.endingSquare
import crossy.ui.show.ShowFaces
import crossy.ui.vote.CheckVoteAct
import crossy.ui.vote.CheckVoteModel
import crossy.ui.vote.CheckWash
import crossy.ui.vote.KeyTurn
import crossy.ui.vote.OpenVote
import crossy.ui.vote.VoteKeys
import crossy.ui.vote.VoteLayer
import crossy.ui.vote.VoteWords
import crossy.ui.vote.lettersAway
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.LocalCrewAvatars
import crossy.ui.crews.LocalCrewsWaiting
import crossy.ui.crews.CrewsFinish
import crossy.ui.crews.FinishNextRow
import crossy.ui.crews.FinishPuzzleRow
import crossy.ui.personalities.PersonalitiesStaging
import crossy.ui.pictures.BoardPictures
import crossy.ui.pictures.BoardReach
import crossy.ui.pictures.RoomDressing
import crossy.ui.crews.FinishOfferModel
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Glances are spent for this game across room visits in the app session. */
private val spentRoomMilestones = mutableMapOf<String, Set<Double>>()

/** The room opens where its board stood already (a waiting room's), so the board is there from the first frame,
 *  with the cursor on [start] if somebody chose a square. */
data class RoomLanding(val start: GridSelection?)

@Composable
fun RoomScreen(
    store: GameStore,
    puzzle: ClientPuzzle,
    roomName: String?,
    modifier: Modifier = Modifier,
    // What the facts sheet says of the puzzle under the room's name.
    puzzleFacts: RoomPuzzleFacts = RoomPuzzleFacts(),
    onExit: () -> Unit = {},
    // The room's share intent, or null when there is no code to share (the demo room). The
    // composition root builds the short link and fires the system share sheet (RoomBar surfaces it).
    onShare: (() -> Unit)? = null,
    // The holder's personal reaction set (Wave 8.5; D25): the five the send fan offers, sourced from
    // GET /me's reactionSet (null -> the defaults) and threaded by the composition root. Read at
    // composition, so a Settings edit reaches the fan the next time a room is entered (live mid-room
    // propagation is not required). Defaults to the protocol five for the demo room and previews.
    reactionEmojis: List<String> = ReactionPolicy.defaultSet,
    // The wall-clock instant (epoch millis) the driver's next reconnect dial is due, or null when
    // none is scheduled (SessionDriver.onReconnectScheduled, threaded by the composition root). The
    // room bar counts it down while the weather is reconnecting; a stale value left after the socket
    // returns live is never rendered (the chip gates on sync), so no clear step is needed.
    reconnectRetryAt: Long? = null,
    // The person's typing-advance settings (personal-settings slice 1), threaded by the composition
    // root from the persisted NavigationSettingsStore. DEFAULT reproduces the pre-slice behavior
    // exactly, so the demo room and previews (which pass nothing) diverge from no navigation vector.
    navigationPrefs: BoardNavigation.NavigationPrefs = BoardNavigation.NavigationPrefs.DEFAULT,
    // The person's swipe-sensitivity choice as the grid's tuning (personal-settings), threaded by the
    // composition root from the persisted NavigationSettingsStore the same way navigationPrefs is.
    // STANDARD (the default) reproduces the pre-tuning swipe grammar, so the demo room and previews
    // (which pass nothing) keep the pinned behavior.
    swipeTuning: SwipeTuning = SwipeTuning.STANDARD,
    // How the board marks you and your friends (BoardMarkStyle), resolved by the composition root from
    // the Solving page's Board switch the same way swipeTuning is. TINT (the default) is the board the
    // demo room and previews (which pass nothing) have always drawn.
    markStyle: BoardMarkStyle = BoardMarkStyle.TINT,
    // The resolved-avatar bridge for the room's pucks (threaded from :app's AvatarImageCache).
    // The demo room and previews pass the no-cache provider, which renders every roster row as its
    // initial (PROTOCOL.md §4, the first-class fallback).
    avatars: RosterAvatars = RosterAvatars.none,
    // The host's end-game intent (POST /games/{id}/abandon), or null when there is nothing to end this
    // way (the demo room, or a non-host composition). The facts sheet offers End game only when the
    // self is host AND this is wired; a failed call reaches the room through [notices].
    onEndGame: (() -> Unit)? = null,
    // Kick a member (host, DELETE .../members/{id}) and a spectator's promote (POST .../role). Wired by
    // the composition root to the REST client; no-ops in the demo room. The roster sheet gates Kick to
    // the host on other people's rows, and Join in to a self-spectator; the server enforces both.
    onKick: (String) -> Unit = {},
    onJoinIn: () -> Unit = {},
    // Who solved each square first (GET /games/{id}/analysis mapped to the render shape), or null when
    // there is no game behind the room (the demo room, previews). The composition root closes over the
    // REST client and game id and does the wire->render mapping, keeping :ui out of the REST ring (the
    // AvatarImageCache/AAD-2 pattern). Asked once, as the game completes: it says who solved each square
    // first, for the finished board's colours and the pill's words.
    fetchAnalysis: (suspend () -> RoomAnalysis?)? = null,
    // The completion card share intent (design/post-game/SHARE.md; Wave 14.6), surfaced as the "Share
    // card" button under the finished board. Null when there is no game to share (the
    // demo room, previews): there the affordance never appears. The composition root closes over the REST
    // mint, the server card PNG download, and the system share sheet (the server card is the single visual
    // source of truth), keeping :ui out of the REST and FileProvider rings.
    shareCard: ShareCardAct? = null,
    // The solve's haptic player (DESIGN.md §7; the Vibrator-and-View-backed twin of iOS
    // SolveHaptics.shared). The composition root builds it from the live View and Vibrator; previews
    // and the demo room pass the inert NONE, so nothing buzzes off-device.
    haptics: SolveHapticPlayer = SolveHapticPlayer.NONE,
    // The receive-haptics preference (Wave 7.5; iOS ReactionSettings.receiveHapticsEnabled): a
    // received sticker taps softly only when this is on AND it lands near the active word. A stored
    // default, ON, with no Settings UI (matching iOS); the composition root reads it on room entry.
    receiveReactionHaptics: Boolean = true,
    // Whether this composition's transport carries `checkPuzzle` to a real server (design R8): the
    // live room passes true; the demo's scripted transport DROPS the command, so it (and every
    // preview) keeps the default and the facts sheet never grows the check row. Gates the row's
    // existence entirely, not just the send (iOS SolveScreen.supportsRoomCheck).
    supportsRoomCheck: Boolean = false,
    // The endgame's two reads (design/post-game/ENDGAME.md; Wave 18.6). With none (the demo room,
    // previews) a finished room stands at rest.
    endgame: EndgameHost = EndgameHost.NONE,
    // What the room says of itself (RoomNotice): the line a host action that failed after its sheet closed
    // says, and the Copy link confirmation, posted by the composition root, and the call's own lines,
    // posted here. In the clue bar. Null (previews) leaves only the room's own.
    notices: RoomNoticeModel? = null,
    gameId: String? = null,
    // The flare's clock in seconds (design/solve/FLARE.md): the call's hold and rest, the marks' five
    // seconds, the duck and the way back all read it. The monotonic clock on a device; a test or a
    // still passes its own, so the seconds pass when it says so.
    flareClock: () -> Double = ::reactionNow,
    // Whether this device still owes the rebus entry's first-time line (design/solve/REBUS.md R25),
    // persisted by the composition root beside the other device settings. Null (previews, tests, the
    // demo room) keeps it in memory for the room's life.
    rebusHint: RebusHintMemory? = null,
    // Whether the board makes room for a clue that names another (design/solve/SALIENCE.md Y4), the
    // Solving page's switch, resolved by the composition root the way markStyle is. Off, the named entry
    // keeps its resting tint and nothing steps back; a change takes effect at once (Y15).
    makesRoom: Boolean = true,
    // Everyone round the board (around/): whether the room opens that way, and the person's colour in it
    // (PROTOCOL.md section 12g). Null offers no colour, and never opens stepped back.
    around: AroundRoom? = null,
    // The crews' part of the finish, for an account that has them.
    crewFinish: CrewFinishRoom? = null,
    landing: RoomLanding? = null,
    // The account this phone is signed in to, which the welcome confirms. With it a finished room's page can say
    // what it says to its reader before the welcome. Null where none is known.
    me: String? = null,
    // The first answer did not say whether the game is over (an older server), so nobody knows before the welcome,
    // and the room is its board alone until then (FinishedOpening).
    endingUnsaid: Boolean = false,
    // Asking one person about one clue, and being asked (design/solve/ASKING.md). Null offers neither.
    asks: AskRoomModel? = null,
    // What the puzzle's maker had on its board and what it ends with (PROTOCOL.md section 12, "A picture on the board").
    dressing: RoomDressing = RoomDressing.NONE,
) {
    val render by store.render.collectAsStateWithLifecycle()
    val ground = currentGround()

    // The reconnect/resync chrome waits out a grace window (RoomWeather.RECONNECT_OVERLAY_GRACE_MS):
    // Railway's proxy cycles drop healthy sockets and reconnect-resync in ~200 ms, so a raw non-live
    // state would flicker the pill's word and dot and dim the board for a blink. One debounced flag
    // gates every announcement, so a resyncing<->reconnecting bounce cannot flash chrome and a
    // recovery to live clears it at once. `chromeSync` reads live until the window elapses; the raw
    // `render.sync` still drives input (the fan below, the store), which is never held back.
    val overlayFlag = remember(store) { RoomWeather.overlayGrace(store.render.map { it.sync }) }
    val overlayVisible by overlayFlag.collectAsStateWithLifecycle(initialValue = false)
    val chromeSync = if (overlayVisible) render.sync else SyncState.LIVE

    val geometry = remember(puzzle) { GridGeometry.from(puzzle) }
    val navGeom = remember(geometry) { BoardNavigation.Geometry(geometry.cols, geometry.rows, geometry.blocks) }
    var selection by remember(puzzle) {
        mutableStateOf(landing?.start?.takeIf { it.cell in 0 until geometry.cellCount && it.cell !in geometry.blocks } ?: InputActions.initialSelection(navGeom))
    }
    // The rebus entry in flight (design/solve/REBUS.md), null when none is open. Pure state through
    // SolveKeys: every way out but emptying it writes it, then moves (R13), and nothing of it reaches the
    // wire until it is written. The lens stands beside its square; the square previews the result (R7).
    var rebus by remember(puzzle) { mutableStateOf<RebusEntry?>(null) }
    val rebusMemory = rebusHint ?: remember { RebusHintMemory.InMemory() }
    // The first-time line (R25), decided as each entry opens; and the cap's refusals, each a shake.
    var rebusHintShown by remember(puzzle) { mutableStateOf(false) }
    var rebusRefusals by remember(puzzle) { mutableIntStateOf(0) }

    val values = remember(render) { boardValues(render, geometry) }
    val filled = values.keys
    // Pencil mode (D33): local to this device and this visit, off every time a room opens and never
    // persisted, so no one is left wondering why all their letters are grey. Each keystroke carries it
    // to the store (PencilInput.write); the board paints the composite's pencil letters in graphite.
    var pencilMode by remember(puzzle) { mutableStateOf(false) }
    val pencilCells = remember(render) { PencilInput.cells(render, geometry) }
    // The letters that were written by hand (D54), drawn as they were, and the one somebody is asking about.
    val hands = remember(render, geometry, ground) { roomHands(render, geometry, ground) }
    var handAsked by remember(puzzle) { mutableStateOf<HandAsked?>(null) }
    LaunchedEffect(handAsked) {
        if (handAsked == null) return@LaunchedEffect
        delay(HandAsked.STANDS_MS)
        handAsked = null
    }
    // The standing room-check marks the grid paints (PROTOCOL.md §10, D27), through the §10
    // overlay-suppression rule: a cell with a pending optimistic overlay renders the overlay, not the
    // mark (visibleCheckMarks = marks - overlayCells; iOS GridFrame.visibleCheckMarks). Indices only,
    // never values (INV-6). Empty until the first accepted check.
    val visibleCheckMarks = remember(render) {
        render.checkedWrong - render.overlay.map { it.cell }.toSet()
    }
    // A terminal room (completed or abandoned) freezes input and retires the deck (INV-4): one
    // condition, one predicate. `frozen` gates local mutation through InputActions; `deckRetired`
    // reads the same fact to remove the deck itself below.
    val frozen = deckRetired(render)
    val activeWord = remember(selection, geometry) { geometry.wordCells(selection.cell, selection.isAcross) }
    // The board's TalkBack semantics (the largest a11y gap; iOS CrossyGridView labels the grid, and
    // Android carries the active cell besides so the solve is drivable): the grid names its shape, and
    // a live description of the cursor's cell carries position, entered letter, and axis so a screen
    // reader hears where it stands and what it holds as the cursor travels.
    val gridA11yLabel = Copy.solve.grid.name(cols = geometry.cols, rows = geometry.rows)
    val activeCellA11y = remember(selection, values, geometry) {
        gridCursorDescription(
            row = selection.cell / geometry.cols + 1,
            column = selection.cell % geometry.cols + 1,
            letter = values[selection.cell],
            isAcross = selection.isAcross,
        )
    }
    // The room's name, or its untitled name from the grid (the bar's title and the facts sheet's label).
    val title = roomTitle(roomName, cols = geometry.cols, rows = geometry.rows)
    val presence = remember(render, ground) { Presence.marks(render.cursors, render.participants, render.selfUserId, ground) }
    val cursorTint =
        if (AttributionSwitches.colorInMotionEnabled) Presence.selfColor(render.participants, render.selfUserId, ground)
        else ground.tokens.ink
    // The active clue and, from its prose, the cells of every clue it cross-references (numeric refs
    // plus, when it is a revealer, the starred clues; D26). One resolution, so the bar and the board
    // tint read the same active clue. The grid tint is the only surface here: Android has no clue
    // rail (the clue slot shows just the active clue), so the adjacent-clue lift-up has no home yet.
    val activeEntry = remember(selection, puzzle) { activeClueEntry(puzzle, selection) }
    val activeClue = activeEntry?.let {
        ActiveClue(number = it.number, isAcross = selection.isAcross, prose = it.prose)
    }
    val referencedKeySet = remember(activeEntry, selection.isAcross, puzzle) {
        referencedKeys(activeEntry, selection.isAcross, puzzle.clues.across, puzzle.clues.down)
    }
    val crossReference = remember(referencedKeySet, puzzle) {
        referencedCells(referencedKeySet, puzzle.clues.across, puzzle.clues.down)
    }

    // The roster the bar and its sheet read (RosterList.membersFrom maps participants + live cursors +
    // the self id), and the two gates it decides: whether the self holds the spectator seat (the
    // watching edge, below) and whether it is host (the facts sheet's End game).
    val members = remember(render.participants, render.cursors, render.selfUserId) {
        RosterList.membersFrom(render.participants, render.cursors, render.selfUserId)
    }
    val spectating = RosterList.selfIsSpectator(members, render.selfUserId)
    val selfIsHost = RosterList.selfIsHost(members, render.selfUserId)
    // The pencil key stands where the deck does: a solver in a live room (D33).
    val pencilKeyShown = !frozen && !spectating && !(endingUnsaid && render.sync == SyncState.CONNECTING)

    // The clue browser's rows (ClueBrowser.rows): the active row marked, the crossing and
    // cross-referenced rows washed (D26), a filled word de-emphasized. Rebuilt when the selection, the
    // rendered fill set, or the referenced keys change.
    val acrossRows = remember(puzzle, selection, filled, referencedKeySet) {
        ClueBrowser.rows(puzzle.clues.across, isAcross = true, selection, filled, referencedKeySet)
    }
    val downRows = remember(puzzle, selection, filled, referencedKeySet) {
        ClueBrowser.rows(puzzle.clues.down, isAcross = false, selection, filled, referencedKeySet)
    }
    // The puzzle's largest clue number, which sizes the slot's run-in label column for the puzzle's life.
    val maxClueNumber = remember(puzzle) {
        (puzzle.clues.across + puzzle.clues.down).maxOfOrNull { it.number } ?: 1
    }

    // The facts sheet the time pill opens (iOS openFacts): a mid-solve surface only, gated to
    // `ongoing`, so a tap on a sealed terminal pill opens nothing.
    var factsOpen by remember(puzzle) { mutableStateOf(false) }

    // Ephemeral reactions (PROTOCOL.md §9; D24): a transient sticker book held HERE beside the
    // store, never inside it, so a snapshot or resync is provably unable to touch a sticker. The
    // store fans inbound reactions out on `reactions`; the fan's local echo places its own sticker
    // (the server never echoes a react). ReactionBook keeps the book a pure transform on an
    // immutable list, so Compose observes every placement, coalesce, and sweep.
    val reduceMotion = rememberReduceMotion()
    // The board's haptic grammar (DESIGN.md §7): one pure fold per room derives at most one moment per
    // observed (filled, selection) pair; whose hand moved is derived, never plumbed. Fed below from the
    // same composite the grid draws (the iOS observeHaptics observation point).
    val hapticFold = remember(puzzle) { SolveHapticFold() }
    var stickers by remember(puzzle) { mutableStateOf(emptyList<ReactionSticker>()) }
    var reactionSentAt by remember(puzzle) { mutableStateOf(emptyList<Double>()) }

    // The check vote (PROTOCOL.md §10, D32; vote/VoteLayer.kt). The store owns the vote. The room owns what plays after
    // it: what it came to, and the breath and the wash of a pass, whose marks are held back until then. Nothing of it
    // for a solo electorate, not for a frame.
    var voteAct by remember(puzzle) { mutableStateOf<CheckVoteAct>(CheckVoteAct.None) }
    var pendingVotePass by remember(puzzle) { mutableStateOf(false) }
    var revealing by remember(puzzle) { mutableStateOf<Int?>(null) }
    var isWashing by remember(puzzle) { mutableStateOf(false) }
    // Whether the clue list stands open over the room (the slot's door). The room owns it so a hardware Escape can
    // close it.
    var clueListOpen by remember(puzzle) { mutableStateOf(false) }
    val clueList = rememberClueListMotion()
    // The reaction fan in the verb row (design/solve/UX.md): the room owns the model so
    // a hardware Escape and a tap away can close it. Re-dressed when the personal five change.
    var fan by remember(reactionEmojis) { mutableStateOf(ReactionFanModel(reactionEmojis)) }
    // The held Backspace's repeat (17.6): any other key, the fan opening and the deck leaving stop it.
    val deckRepeat = remember(puzzle) { DeckRepeat() }
    // The polite TalkBack announcer (U10; twin of iOS announceVote): the vote's beats post through the
    // host view so a screen-reader solver hears the room's motion without focus theft. The words
    // are VoteWords'; only the posting lives here.
    val hostView = LocalView.current
    fun announceVote(line: String?) { line?.let { hostView.announceForAccessibility(it) } }
    // What the room has to say, each read out once as it is posted (inplace/Places.kt), and who has the clue bar's
    // words.
    val noticeScope = rememberCoroutineScope()
    val roomNotices = remember(puzzle, notices) { notices ?: RoomNoticeModel(Places(noticeScope, announce = ::announceVote), gameId.orEmpty()) }
    val clueBar = remember(puzzle) { DynamicClueBar() }
    // The person went on with the puzzle, and has the clue.
    fun goOnFromMessage() {
        val (place, said) = roomNotices.places.heading(roomNotices.gameId) ?: return
        if (clueBar.goOn(said)) roomNotices.places.finish(place)
    }
    // The person did something in the room, a key, a square or a swipe: whatever stands over the clue makes way for it
    // (design/solve/ASKING.md A27).
    fun actInRoom() {
        asks?.act()
        goOnFromMessage()
        clueBar.act()
    }
    // The reader's side of the vote, and the keyboard's way to its two keys and back.
    val voteKeys = remember(puzzle, store) {
        VoteKeys(noticeScope).also { it.cast = { vote, approve, id -> store.castCheckVote(approve, commandId = id, voteSeq = vote) } }
    }
    val keyTurn = remember(puzzle) { KeyTurn(noticeScope) }
    SideEffect {
        voteKeys.onFelt = haptics::play
        voteKeys.face.onFelt = { if (it == null) haptics.keyTick() else haptics.play(it) }
    }
    // The vote as the store has it. One found in a snapshot opens with no beat, and ends by its own `expiresAt`.
    fun standAtVote(vote: VoteView?) {
        if (vote == null || vote.isSolo) return voteKeys.stand(null)
        voteKeys.stand(OpenVote.of(vote, store.render.value.selfUserId, OpenVote.endOfFound(vote.expiresAt, System.currentTimeMillis(), voteKeys.face.time())))
    }
    val connections by store.welcomes.collectAsStateWithLifecycle()
    LaunchedEffect(voteKeys, render.checkVote) { standAtVote(render.checkVote) }
    LaunchedEffect(voteKeys, connections) {
        if (connections == 0) return@LaunchedEffect
        standAtVote(store.render.value.checkVote)
        voteKeys.reconnected()
    }
    // The room bar's height in px, so what lies under it sits just there (RoomBar opens the column).
    var roomBarHeight by remember { mutableIntStateOf(0) }
    // A disconnect/resync heals the vote wholesale via snapshot with no puzzleChecked event, so a
    // pending reveal armed at a passing close would strand and replay full vote chrome on a LATER solo
    // check (solo-zero-chrome, D32; fix 3). Every heal leaves LIVE first, so clear the flag there.
    fun forgetPass() {
        pendingVotePass = false
        if (revealing == null && voteAct == CheckVoteAct.Checking) voteAct = CheckVoteAct.None
    }
    LaunchedEffect(render.sync) { if (render.sync != SyncState.LIVE) forgetPass() }
    LaunchedEffect(voteAct) {
        if (voteAct == CheckVoteAct.None) return@LaunchedEffect
        // The newest thing has the clue bar's words, and an Undo that is still open is small beside them.
        goOnFromMessage()
        // A pass is followed by its marks at once. If they never come, nothing goes on saying that they will.
        if (voteAct == CheckVoteAct.Checking) {
            delay(PASS_WAITS_MS)
            forgetPass()
        }
    }
    // The reveal of a pass (D32; UX.md U6): a breath with the marks held back, then the wash in ascending order (the
    // grid has the stagger) with the success haptic timed to its start, and the count last. Under reduced motion the
    // marks and the count are there at once.
    LaunchedEffect(revealing) {
        val count = revealing ?: return@LaunchedEffect
        if (!reduceMotion) delay(CheckWash.BREATH_MS)
        haptics.play(SolveHaptic.VOTE_PASSED)
        if (!reduceMotion) {
            isWashing = true
            delay(CheckWash.MAX_MS)
        }
        voteAct = CheckVoteAct.Revealed(count)
        announceVote(VoteWords.closed(voteAct))
        isWashing = false
        revealing = null
    }
    val revealingBreath = !reduceMotion && revealing != null && !isWashing

    // The conflict flash (PROTOCOL.md §8, D02): the store detects the trigger, the grid animates the
    // ~300 ms wash in the writer's color. The book is held HERE beside the render model (the iOS
    // CrossyGridView wireFlashSink placement), never inside the store. The sink resolves the writer's
    // roster color the way RoomBar resolves a dot (wire color, else the identity hash) and reads the
    // latest participants off the store so the closure captures nothing stale. Recording is ID-1
    // gated inside FlashBook.record, so muting color-in-motion silences the flash at the source.
    var flashes by remember(puzzle) { mutableStateOf(FlashBook()) }
    fun nameInRoom(userId: String): String? = store.render.value.participants.firstOrNull { it.userId == userId }?.displayName
    DisposableEffect(store, ground, voteKeys) {
        store.onConflictFlash = { flash ->
            val writer = store.render.value.participants.firstOrNull { it.userId == flash.by }
            val identity = writer?.let { IdentityRoster.colorForWireColor(it.color) ?: IdentityRoster.color(it.userId) }
                ?: IdentityRoster.color(flash.by)
            flashes = flashes.record(flash.cell, ground.rosterColor(identity), reactionNow())
        }
        // The room's check landing (PROTOCOL.md §6, §10; D27): one soft thud when the marks paint for
        // everyone. The store fires this only for the live sequenced event (the onConflictFlash
        // pattern) — snapshot healing is history arriving and stays silent (the store's §7 seq gate),
        // so no gate is needed here. The marks and count themselves are state the grid and facts read.
        store.onPuzzleChecked = { checked ->
            if (pendingVotePass) {
                // A passing vote's reveal, above. A solo/bare check never sets this.
                pendingVotePass = false
                revealing = checked.wrongCells.size
            } else {
                // A solo auto-pass or a bare puzzleChecked (server rollout window): the check lands as
                // today, one soft thud, no vote chrome (D32 solo suppression; §10 tolerance).
                haptics.play(SolveHaptic.CHECK_LANDED)
            }
        }
        // The vote opened (D32): the firm click. Solo is suppressed at the source (a solo electorate of
        // one shows no chrome and no haptic, not for a frame): only a real multi-elector vote clicks.
        // Snapshot healing stays silent (the §7 seq gate).
        // Nothing is taken out of the hands: a list or a sheet stays, and the keyboard turns after it.
        store.onVoteOpened = { opened ->
            val vote = VoteView.opened(opened)
            if (!vote.isSolo) {
                voteAct = CheckVoteAct.None
                revealing = null
                isWashing = false
                voteKeys.stand(OpenVote.of(vote, store.render.value.selfUserId, OpenVote.endOfNew(opened.at, opened.expiresAt, voteKeys.face.time())), isNew = true)
                haptics.play(SolveHaptic.VOTE_OPENED) // one firm click: the floor is called
                announceVote(VoteWords.opened(CheckVoteModel.of(vote, store.render.value.selfUserId, ::nameInRoom)))
            }
        }
        // A ballot settled (D32; U9): a light tick per ballot. The store fires this only for a truly
        // applied cast (never on snapshot healing); the reader's own was felt as it was given here.
        store.onVoteCast = { cast ->
            if (cast.by != store.render.value.selfUserId || voteKeys.mine == null) haptics.play(SolveHaptic.VOTE_BALLOT)
        }
        // The vote closed (D32): a pass waits for the puzzleChecked that follows, whose wash has the success haptic
        // (U6). Anything else says its one calm line, with the count for whoever asked. A TERMINAL close is silent: the
        // completion or the room's end has its own words. The render still holds the vote as it was.
        store.onVoteClosed = { closed ->
            val vote = store.render.value.checkVote
            if (vote != null && !vote.isSolo) {
                val role = CheckVoteModel.of(vote, store.render.value.selfUserId, ::nameInRoom).viewerRole
                voteAct = CheckVoteAct.ofClose(closed.outcome, closed.reason, role, vote.approvals.size, vote.needed)
                pendingVotePass = voteAct == CheckVoteAct.Checking
                voteAct.haptic?.let(haptics::play)
                announceVote(VoteWords.closed(voteAct))
            }
        }
        store.onRefused = { voteKeys.refused(it.code, it.commandId) }
        onDispose {
            store.onConflictFlash = null
            store.onPuzzleChecked = null
            store.onVoteOpened = null
            store.onVoteCast = null
            store.onVoteClosed = null
            store.onRefused = null
        }
    }
    // The sweep (the FlashBook pattern): re-armed on every trigger, it sleeps to the soonest envelope
    // end, then retires everything past it. Under Reduce Motion the grid holds the wash static and
    // this sweep is the only thing that clears it, so the step reads for the envelope then leaves.
    LaunchedEffect(flashes) {
        val next = flashes.nextExpiry() ?: return@LaunchedEffect
        val waitMs = ((next - reactionNow()) * 1000).toLong()
        if (waitMs > 0) delay(waitMs + 20)
        flashes = flashes.sweep(reactionNow())
    }

    // The pref read live inside the long-lived collect without restarting it (the subscription must
    // not drop events on a toggle); selection is read live through its own state.
    val receiveHapticsState = rememberUpdatedState(receiveReactionHaptics)
    LaunchedEffect(store) {
        store.reactions.collect { event ->
            stickers = ReactionBook.place(stickers, event.userId, event.emoji, event.cell, reactionNow())
            // The receive tap (Wave 7.5; iOS wireReactionSink): an inbound sticker taps softly only
            // when the pref is on AND it lands on or beside the active word, so a lively room never
            // buzzes for a reaction across the board (ReactionProximity, the teammate-letter rule).
            if (receiveHapticsState.value &&
                ReactionProximity.landsNearActiveWord(event.cell, selection, geometry)
            ) {
                haptics.play(SolveHaptic.REACTION_LANDED)
            }
        }
    }
    // The sweep (the FlashBook pattern): re-armed on every mutation, it sleeps to the soonest end,
    // then retires everything past it; the layer's own exit fade already played by then.
    LaunchedEffect(stickers) {
        val next = ReactionBook.nextExpiry(stickers) ?: return@LaunchedEffect
        val waitMs = ((next - reactionNow()) * 1000).toLong()
        if (waitMs > 0) delay(waitMs + 20)
        stickers = ReactionBook.sweep(stickers, reactionNow())
    }

    // The completion moment (apps/ios/DESIGN.md §8; CompletionMoment): the celebration derives from
    // the store's status TRANSITIONS, observed here from render, never as a render fact (INV-3). The
    // gate is the exactly-once fold; it lives beside the render model as view state so a snapshot or
    // resync provably cannot touch it, and it fires the mosaic bloom and confetti exactly once per
    // completed room, never on a reconnect into an already-solved one.
    val roomStatus = RoomStatus.from(render.status)
    // Who solved each square first, asked once per completed room as the status turns, whether at a live
    // finish or on opening a solved room.
    val analysisModel = remember(puzzle) { AnalysisModel() }
    // Who solved the puzzle, for the sealed pill: the distinct first-correct owners once they have come,
    // the frozen stats' writer count before.
    val company = solvedCompany(analysisModel.bundle, render.stats?.participantCount)
    LaunchedEffect(roomStatus) {
        if (roomStatus != RoomStatus.COMPLETED) analysisModel.forget()
        else if (fetchAnalysis != null) analysisModel.load { fetchAnalysis() }
    }
    var gate by remember(puzzle) { mutableStateOf(CelebrationGate()) }
    // When the mosaic's bloom began, set by the gate's one firing (INV-3); null in a room opened solved.
    var bloomStartedAt by remember(puzzle) { mutableStateOf<Double?>(null) }
    var confettiStartedAt by remember(puzzle) { mutableStateOf<Double?>(null) }
    var celebrationFired by remember(puzzle) { mutableStateOf(false) }
    // A finish seen live with a TV in the room, decided as it lands: the TV has the names to say, so
    // the board turns to bisque and says no one's colour (ENDGAME.md ruling 52; fired late, owner
    // ruling 2026-12-19). The quiet reveal keeps it bisque until the TV's titles are over.
    var quietFinish by remember(puzzle) { mutableStateOf(false) }
    // The finish the titles ceremony runs from, in wall seconds (Reveal.finishClock): the moment this
    // phone heard the last square land, or the server's finish time when it caught up by a reconnect.
    var finishAt by remember(puzzle) { mutableStateOf<Double?>(null) }
    // The finish's titles ceremony holds the room: the bar takes no touch while it plays.
    var ceremony by remember(puzzle) { mutableStateOf(false) }
    // One board overlay for live finish, milestones, and replay finish. Its own clock outlasts
    // the bloom while the completed room hands the board to the replay.
    val finishWakeRun = remember(store) { FinishWakeRun() }
    var boardWake by remember(store) { mutableStateOf<BoardWakeRun?>(null) }
    fun showWake(candidate: BoardWakeRun) {
        boardWake = boardWake?.admit(candidate) ?: candidate
    }
    val milestones = remember(store, geometry, gameId) {
        val spent = gameId?.let(spentRoomMilestones::get).orEmpty()
        MilestoneWatch(geometry.cols, geometry.rows, geometry.blocks, spent)
    }
    val reduceMotionNow = rememberUpdatedState(reduceMotion)
    LaunchedEffect(store, milestones) {
        var lastCells: Map<Int, Cell>? = null
        var confirmed = emptySet<Int>()
        store.render.collect { next ->
            if (lastCells !== next.cells) {
                lastCells = next.cells
                confirmed = next.cells.filterValues { it.v != null }.keys
            }
            val liveSequence = next.seq.takeIf { next.sync == SyncState.LIVE && next.status == GameStatus.ONGOING }
            val glance = milestones.observe(liveSequence, confirmed, reduceMotionNow.value)
            if (gameId != null) {
                val spent = milestones.spent
                if (spent.isNotEmpty()) spentRoomMilestones[gameId] = spent
            }
            glance?.let { showWake(BoardWakeRun(it.block, it.gaze, WakeKind.MILESTONE, reactionNow())) }
        }
    }
    // The finished board has settled: after the moment on a live finish, and at once on a reconnect into
    // a room already solved (there is no moment to wait on).
    var finishSettled by remember(puzzle) { mutableStateOf(false) }

    // The endgame (Wave 18.6), once completed. Both reads are asked together and the bay waits for both,
    // so it never shows one form and then another (ENDGAME.md section 3).
    val finished = roomStatus == RoomStatus.COMPLETED
    var endgameState by remember(puzzle) { mutableStateOf<EndgameData>(EndgameData.Loading) }
    // The room's titles ride the picks (ENDGAME.md section 5.9); none for a room stored before them.
    var endgameTitles by remember(puzzle) { mutableStateOf<WireTitles?>(null) }
    // And what everyone was like (PERSONALITIES.md), none from a server that predates them.
    var endgamePeople by remember(puzzle) { mutableStateOf<List<WirePersonality>>(emptyList()) }
    LaunchedEffect(finished) {
        // They go out with the first word that the room is over, which may be before its socket's. A welcome that
        // says otherwise puts them back (INV-3: its finish is still to come).
        if (!finished) {
            endgameState = EndgameData.Loading
            endgameTitles = null
            endgamePeople = emptyList()
            return@LaunchedEffect
        }
        coroutineScope {
            val keystrokes = async { endgame.keystrokes() }
            val picks = async { endgame.picks() }
            val answer = picks.await()
            endgameState = endgameData(keystrokes.await(), answer.picksOnly())
            endgameTitles = (answer as? RouteResult.Ok)?.data?.titles
            endgamePeople = (answer as? RouteResult.Ok)?.data?.personalities.orEmpty()
        }
    }
    val reader = render.selfUserId ?: me
    // The room as it was opened, while its answers come.
    val opened = FinishedOpening(
        status = roomStatus, sync = render.sync, sawSolve = gate.sawSolve, endingUnsaid = endingUnsaid, data = endgameState,
        analysisIsComing = fetchAnalysis != null && analysisModel.isComing, firstAnswerSaidWho = FinishedOpening.saysWho(render.participants, reader),
    )
    val isWelcomed = render.sync != SyncState.CONNECTING
    val bare = opened.isBare
    // Before the welcome the play log's own letters stand for the room's.
    val finishedLetters = when {
        opened.boardWaits -> emptyMap()
        isWelcomed -> values
        else -> remember(endgameState) { (endgameState as? EndgameData.Play)?.keystrokes?.letters().orEmpty() }
    }
    val pictures = remember(puzzle) { BoardPictures(geometry, BoardReading.layers(puzzle.art), dressing.readPicture) }
    // What the puzzle ends with. The finish waits for it from the very moment of the last letter, before it has been
    // asked for, so that nothing of the finish is seen.
    val pixels = LocalDensity.current.density
    val solved by rememberUpdatedState(SolvedBoard(geometry, finishedLetters, closest = (endingSquare(geometry.cols, LocalConfiguration.current.screenWidthDp) * pixels).roundToInt(), art = pictures::art, hands = hands))
    val endingScope = rememberCoroutineScope()
    val assets = LocalContext.current.assets
    val ending = remember(puzzle) { dressing.askEnding?.let { PuzzleEnding(EndingSource(it, dressing.readPicture, ShowFaces(assets)::read), endingScope, board = { solved }) } }
    val sawLastLetterLand = finished && gate.sawSolve && !celebrationFired && render.finalCell != null
    val finishWaits = ending != null && (ending.holds || (!ending.hasBegun && sawLastLetterLand))
    LaunchedEffect(ending, finished, isWelcomed, dressing.isPlain, reduceMotion, ground) {
        // Asked once the room itself has said that the game is over, and never before (INV-6).
        if (ending == null || !finished || !isWelcomed) return@LaunchedEffect
        ending.want(dressing.isPlain, reduceMotion, ground)
        ending.begin(landedAt = if (sawLastLetterLand) reactionNow() else null, withTV = render.screens > 0)
    }
    // What its maker had on the board is drawn until the finish: a finished board has colours of its own.
    val isDressed = !dressing.isPlain && (!finished || finishWaits)
    LaunchedEffect(pictures, ground, isDressed, pixels) {
        pictures.prepare(ground, isPlain = !isDressed, closest = (GridCamera.MAX_CELL_POINTS * pixels).roundToInt())
    }
    val art = if (isDressed) pictures.art(ground) else null
    val reach = if (isDressed) pictures.reach else BoardReach.NONE
    // The roster as the endgame reads it: names and wire colours, so a presence change rebuilds
    // nothing under a play in progress.
    val endgameRoster = remember(render.participants) {
        render.participants.map { EndgamePerson(it.userId, it.displayName, it.color) }
    }
    val personalities = remember(endgamePeople, reader, render.completedAt, celebrationFired) {
        PersonalitiesStaging(endgamePeople, reader, render.completedAt, live = celebrationFired)
    }
    // What the finish offers its people (crews/FinishOffer.kt), once the titles have been given. Every
    // change of the finish is told to the crews, so an invitation that follows it is asked for more often
    // and kept for this screen.
    val knowsWho = isWelcomed || opened.firstAnswerSaidWho
    val finishedRoom = remember(finished, crewFinish, render.completedAt, render.participants, knowsWho) {
        if (finished && knowsWho) crewFinish?.finished(render.completedAt, render.participants, puzzle) else null
    }
    val finishOffer = remember(crewFinish?.crews) { crewFinish?.let { FinishOfferModel(it.crews) } }
    var titlesRun by remember(puzzle) { mutableStateOf(true) }
    var titlesGiven by remember(puzzle) { mutableStateOf(false) }
    // The puzzle that was solved, and the next one.
    val offered by remember(puzzle, finishOffer, finishedRoom) {
        derivedStateOf {
            if (!titlesGiven || finishedRoom == null || finishOffer == null) null else finishOffer.puzzleOffer(finishedRoom) to finishOffer.offer(finishedRoom)
        }
    }
    LaunchedEffect(finishOffer, finishedRoom) { if (finishedRoom != null) finishOffer?.learn(finishedRoom) }
    DisposableEffect(finishOffer) {
        finishOffer?.hasLeft = false
        onDispose { finishOffer?.hasLeft = true }
    }
    val knownCrews = crewFinish?.crews?.crews
    LaunchedEffect(finishedRoom, titlesRun, knownCrews) {
        val room = finishedRoom ?: return@LaunchedEffect
        if (!titlesRun) titlesGiven = true
        finishOffer?.let {
            it.crews.finish(CrewsFinish(room.gameId, it.crewId(room), room.completedAt, playing = !titlesGiven))
        }
    }
    // How this phone stages the titles, decided once as they arrive: alone in the room or not, with a
    // TV paired or not. Only at a finish this phone saw land (owner ruling 2026-12-19): a room opened
    // afterwards plays none by itself, nor does one opened to watch its replay.
    val revealScene = remember(endgameTitles) {
        val titles = endgameTitles
        if (titles == null || titles.reveal.isEmpty() || endgame.opening.asked == RoomOpening.REPLAY) {
            null
        } else {
            Reveal.scene(solo = endgameRoster.size <= 1, live = celebrationFired, screens = render.screens)
        }
    }

    val finishedAt = remember(render.completedAt) { render.completedAt?.let { runCatching { java.time.Instant.parse(it) }.getOrNull() } }
    val finishSound = rememberFinishSound(
        puzzle, isSolving = roomStatus == RoomStatus.ONGOING, ending, finishedAt, screens = render.screens, lessMotion = reduceMotion,
    )
    LaunchedEffect(roomStatus, render.sync, finishWaits) {
        if (finishWaits) return@LaunchedEffect
        val step = gate.observe(roomStatus, render.sync == SyncState.LIVE)
        gate = step.gate
        if (!step.fired) return@LaunchedEffect
        val now = reactionNow()
        celebrationFired = true
        quietFinish = render.screens > 0
        finishAt = Reveal.finishClock(
            firedAt = System.currentTimeMillis() / 1000.0 + (ending?.titlesWait(now) ?: 0.0),
            heardLive = render.finalCell != null,
            completedAt = finishedAt?.let { it.toEpochMilli() / 1000.0 },
        )
        // The §7 completion haptic rides the gate's one firing (INV-3), never the fold: the distinct
        // pattern the player renders as the board's celebration, played exactly once per completed room.
        haptics.play(SolveHaptic.COMPLETION)
        finishSound.begin(
            FinishGrid(geometry.cols, geometry.rows, geometry.blocks), heardLive = render.finalCell != null,
            finishedAt = finishedAt, screens = render.screens,
        )
        // The live finish rides the celebration gate's one firing (INV-3). A snapshot has no
        // finishing square, and Reduce Motion suppresses the wake.
        finishWakeRun.observeEdge(
            finalCell = render.finalCell,
            reduceMotion = reduceMotion,
            cols = geometry.cols,
            blocks = geometry.blocks,
            nowSeconds = now,
        )?.let {
            showWake(BoardWakeRun(it.block, it.gaze, WakeKind.FINISH, now))
        }
        // The bloom rides the gate's one firing (ID-1: a muted switch derives no wash).
        if (AttributionSwitches.completionMosaicEnabled) bloomStartedAt = now
        // The confetti is skipped whole under Reduce Motion (a static confetto is just litter); it
        // rides the same instant as the mosaic otherwise (owner ask 2026-07-11).
        if (AttributionSwitches.completionConfettiEnabled && !reduceMotion) confettiStartedAt = now
    }
    // The board's haptic moments (iOS observeHaptics): the same (filled, selection) the grid draws
    // feeds the fold, and the one moment it derives plays. Keyed on both plus the status so it fires on
    // either change and stays silent in a frozen room (a finished board is an object, not a solve). The
    // fold's first observation seeds and never buzzes, so the effect's first run is silent by construction.
    LaunchedEffect(filled, selection, roomStatus) {
        if (roomStatus != RoomStatus.ONGOING) return@LaunchedEffect
        hapticFold.observe(filled, selection, geometry)?.let { haptics.play(it) }
    }
    // The wake's beats are over: the board is the board again.
    LaunchedEffect(boardWake, reduceMotion) {
        val active = boardWake ?: return@LaunchedEffect
        if (!reduceMotion) delay(ceil((active.endsAt - reactionNow()) * 1000).toLong())
        if (boardWake == active) {
            finishWakeRun.finish()
            boardWake = null
        }
    }
    // The confetti unmounts when its drift ends (iOS nils confettiStartedAt on the same clock).
    LaunchedEffect(confettiStartedAt) {
        val start = confettiStartedAt ?: return@LaunchedEffect
        delay((ConfettiEnvelope.DURATION_SECONDS * 1000).toLong())
        if (confettiStartedAt == start) confettiStartedAt = null
    }
    // On the live finish the endgame waits out the mosaic's settle; on a reconnect into a solved room (no
    // celebration fired) it stands at once, the terminal state without a replayed moment.
    LaunchedEffect(roomStatus, celebrationFired, finishWaits) {
        if (roomStatus != RoomStatus.COMPLETED || finishWaits) {
            finishSettled = false
            return@LaunchedEffect
        }
        if (celebrationFired) delay((MosaicEnvelope.DURATION_SECONDS * 1000).toLong())
        finishSettled = true
    }

    // The mosaic palette: every filled cell to its writer's roster color, from the sequenced event log
    // (never the optimistic overlay), resolved the way Presence resolves a dot (GridMosaic). Rebuilt
    // only when the sequenced cells or the roster change, so the bloom paints stable color per frame.
    // The palette upgrades from last-writer to first-correct owners when the analysis lands (iOS owner
    // ruling 2026-07-13): before it the bloom paints the sequenced event log's last writer, and once GET
    // /analysis resolves it repaints in first-correct owner color. Both are a cell->userId map, so the
    // GridMosaic seam takes either; the bundle joins the key so the bloom repaints the frame it arrives on.
    val mosaic = remember(render.cells, render.participants, ground, bloomStartedAt, analysisModel.bundle) {
        bloomStartedAt?.let { startedAt ->
            val writers = analysisModel.bundle?.owners ?: sequencedWriters(render.cells)
            MosaicWash(colors = GridMosaic.colors(writers, render.participants, ground), startedAt = startedAt)
        }
    }
    // The confetti field: the room's writers in their roster colors (the people are the only color,
    // §1), spectators lending none, deterministically seeded so the drift is stable across renders.
    val confettiField = remember(render.participants, ground) {
        val colors = render.participants
            .filter { it.role != Role.SPECTATOR }
            .map { ground.rosterColor(IdentityRoster.colorForWireColor(it.color) ?: IdentityRoster.color(it.userId)) }
        ConfettiField.make(colors)
    }
    // The grid's live camera, reported up from CrossyGrid so the sticker overlay rides the same zoom
    // and pan (iOS threads its resolved camera into the sticker layer). Null at rest, so nothing moves.
    var gridCamera by remember(puzzle) { mutableStateOf<GridCamera?>(null) }

    // Everyone round the board, a step back from it, and your colour there (around/).
    val aroundClock = LocalAroundClock.current
    val stepping = remember(puzzle) { AroundModel(aroundClock) }
    val yourColour = remember(puzzle, around) { YourColour(around?.colours) }
    // Everybody who has been in the room since it was opened (AroundEveryone).
    val aroundWere = remember(puzzle) { HashSet<String>() }
    var removing by remember(puzzle) { mutableStateOf<RosterMember?>(null) }
    stepping.reduceMotion = reduceMotion

    // Fire a reaction at the current cursor cell: the 5/s sliding-window cap decides, an accepted
    // send echoes locally at once (the server never echoes, §9) and goes to the wire. A capped
    // attempt sends nothing and echoes nothing.
    fun fireReaction(emoji: String, cell: Int = selection.cell) {
        val self = render.selfUserId ?: return
        val now = reactionNow()
        if (!ReactionSendCap.allows(reactionSentAt, now)) return
        reactionSentAt = ReactionSendCap.record(reactionSentAt, now)
        stickers = ReactionBook.place(stickers, self, emoji, cell, now)
        store.react(emoji, cell)
        // A light confirmation under the fan's fire (iOS fireReaction; Wave 7.5): the send is the only
        // reaction haptic that never gates, it is your own hand.
        haptics.play(SolveHaptic.REACTION_SENT)
    }

    // The input env is rebuilt per intent so it reads the latest filled set, freeze, and prefs.
    fun env() = InputEnv(navGeom, filled, selection, frozen, navigationPrefs)

    // The cursor relay (iOS SolveScreen.relayCursor): every selection change goes to the room,
    // throttled to the wire's 10/s cap with a leading send and one coalesced trailing send that
    // always carries the latest position (PROTOCOL.md §9). The store refuses sends while connecting,
    // holds them while reconnecting and re-sends the newest after every reconnect welcome.
    val relayScope = rememberCoroutineScope()
    val relay = remember(puzzle) { CursorRelayThrottle() }
    var trailingRelay by remember(puzzle) { mutableStateOf<Job?>(null) }

    fun relayCursor(sel: GridSelection) {
        // Spectators never send (their cursors are suppressed by default, DESIGN.md §15; iOS
        // relayCursor's spectating gate): browsing stays local, nothing reaches the wire.
        if (spectating) return
        when (val verdict = relay.selectionChanged(reactionNow())) {
            is CursorRelayThrottle.Verdict.Send -> store.moveCursor(sel.cell, sel.direction)
            is CursorRelayThrottle.Verdict.ScheduleTrailing -> {
                trailingRelay?.cancel() // one pending trailing send at a time (iOS relayTrailing)
                trailingRelay = relayScope.launch {
                    delay((verdict.afterSeconds * 1000).toLong())
                    relay.trailingFired(reactionNow())
                    // Read the latest selection at fire time; a stale final cursor would lie.
                    store.moveCursor(selection.cell, selection.direction)
                }
            }
            CursorRelayThrottle.Verdict.Coalesce -> Unit
        }
    }

    fun keyMode() = KeyMode(rebus, pencilMode)

    // Every input step lands here: the cursor, the mode, the writes in the step's pencil mode, and the
    // rebus entry's edges. An entry opening speaks what it holds and, until this device has written a
    // rebus square once, the first-time line (R25, R26); a write of one spends that line; a refused
    // letter plays the light error, shakes the lens and says the cap (R9).
    fun applyStep(step: KeyStep) {
        // Whatever acts on the puzzle is somebody back at the board.
        stepping.close()
        val before = rebus
        val after = step.mode.rebus
        rebus = after
        pencilMode = step.mode.pencil
        if (step.writes.isNotEmpty() || step.selection != selection) {
            PencilInput.write(store, step.writes, pencil = step.pencilWrite)
            selection = step.selection
            relayCursor(step.selection)
        }
        if (before != null && step.writes.any { it is GridMutation.Place && it.cell == before.cell }) rebusMemory.markWritten()
        if (after != null && after.cell != before?.cell) {
            rebusRefusals = 0
            rebusHintShown = !rebusMemory.written
            val speech = rebusFieldSpeech(after.letters)
            hostView.announceForAccessibility(if (rebusHintShown) "$speech ${Copy.solve.rebus.hint}" else speech)
        }
        if (step.rebusFull) {
            rebusRefusals += 1
            haptics.play(SolveHaptic.REBUS_FULL)
            hostView.announceForAccessibility(Copy.solve.rebus.full(count = RebusField.CAP))
        }
    }

    // A move (a clue step, a swipe, a jump, a friend's cursor, a flare): an open rebus entry writes
    // first, then the move runs against the board as written (R13).
    fun moveAway(move: (InputEnv) -> InputEffect) = applyStep(SolveKeys.move(env(), keyMode(), move))

    // One key into the room's input, from the deck or a hardware keyboard (SolveKeys, the one path
    // both take): the rebus entry, pencil, and every cursor rule through InputActions. False hands the
    // key back.
    fun performKey(action: HardwareKeyAction): Boolean {
        keyTurn.press()
        actInRoom()
        val step = SolveKeys.perform(action, env(), keyMode()) { values[it] }
        applyStep(step)
        return step.handled
    }
    // A long-lived loop (the held Backspace's repeat, the key listener) reads the latest board through
    // this, never the board of the composition it started in (RoomDeckBackspaceTests). A lambda, not a
    // function reference: the compiler may remember a reference to a local function across
    // compositions, and it would keep the first composition's board.
    val latestPerformKey = rememberUpdatedState { action: HardwareKeyAction -> performKey(action) }

    // A verb key (design/solve/UX.md): previous and next step the word cycle, the direction bar
    // switches the axis exactly as a tap on the current square does, and pencil toggles the mode (D33).
    // A clue step and the direction bar are moves, so an open rebus entry writes first (R13).
    fun onVerb(verb: VerbKey) {
        keyTurn.press()
        stepping.close()
        actInRoom()
        when (verb) {
            VerbKey.PREVIOUS_CLUE -> moveAway { InputActions.previousWord(it) }
            VerbKey.NEXT_CLUE -> moveAway { InputActions.nextWord(it) }
            VerbKey.DIRECTION -> moveAway { InputActions.toggleDirection(it) }
            VerbKey.PENCIL -> pencilMode = !pencilMode
            VerbKey.REACT -> Unit
        }
    }

    // Declared ahead of what calls the room, which stands with the flare below: the clue whose menu is up.
    var askMenu by remember(puzzle) { mutableStateOf<AskMenu?>(null) }

    val ongoing = render.status == GameStatus.ONGOING

    // MARK: The flare (design/solve/FLARE.md)

    // The flare's clock, read through the latest lambda so a long-lived loop never keeps a stale one.
    val flareClockState = rememberUpdatedState(flareClock)
    fun flareNow(): Double = flareClockState.value()
    // The clue at a square in a direction, from the puzzle this phone holds: null for a black square, a
    // square off the grid, or one no clue runs through that way (F4, F15).
    val flareClueAt: (Int, Boolean) -> FlareClue? = remember(puzzle) {
        { cell, isAcross ->
            (if (isAcross) puzzle.clues.across else puzzle.clues.down)
                .firstOrNull { cell in it.cellIndices }
                ?.let { FlareClue(it.number, isAcross, it.prose, it.cellIndices) }
        }
    }
    fun flareClueAnyWay(selection: GridSelection): FlareClue? =
        flareClueAt(selection.cell, selection.isAcross) ?: flareClueAt(selection.cell, !selection.isAcross)
    // The shelf (what shows), the duck (the board stepping back) and the call key's model. View state
    // beside the store, never in it: a snapshot cannot carry a flare.
    var shelf by remember(puzzle) { mutableStateOf(FlareShelf()) }
    var duck by remember(puzzle) { mutableStateOf(BoardDuck()) }
    var flareButton by remember(puzzle) { mutableStateOf(FlareButton()) }
    var rosterOpen by remember(puzzle) { mutableStateOf(false) }
    // F16: a flare that arrives while the board is not on screen shows nothing and is not kept. A
    // sheet (the facts, the roster), the clue list, or the app away.
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val boardOnScreen = !factsOpen && !clueListOpen && !rosterOpen && !finished
    val flareContext = rememberUpdatedState(
        FlareContext(render.selfUserId, render.status == GameStatus.ONGOING, boardOnScreen, flareClueAt),
    )
    fun nameOf(userId: String): String? = store.render.value.participants.firstOrNull { it.userId == userId }?.displayName
    LaunchedEffect(store) {
        store.flares.collect { event ->
            val resumed = lifecycleOwner.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)
            val context = flareContext.value.let { if (resumed) it else it.copy(boardOnScreen = false) }
            val now = flareNow()
            val step = shelf.receive(event, now, context)
            shelf = step.shelf
            val shown = step.shelf.shown
            when (val arrival = step.arrival) {
                is FlareShelf.Arrival.New -> {
                    duck = duck.requested(BoardDuck.Request(arrival.forward), now, reduceMotionNow.value)
                    shown?.let { hostView.announceForAccessibility(FlareWords(it.callers, it.clue, ::nameOf).announce) }
                }
                FlareShelf.Arrival.Joined ->
                    shown?.let { hostView.announceForAccessibility(FlareWords(it.callers, it.clue, ::nameOf).announce) }
                FlareShelf.Arrival.None -> Unit
            }
        }
    }
    // F10, F2: the game leaving `ongoing` clears the marks and the line at once and takes the call key
    // away, mid-hold included.
    LaunchedEffect(render.status) {
        if (render.status != GameStatus.ONGOING) {
            shelf = shelf.dismissed()
            duck = BoardDuck()
            flareButton = flareButton.cancelled()
        }
    }
    // The line's life (F10, F12): up while the marks hold or the way back stands, then out with the
    // marks; the shelf empties once both have left.
    var flareLineUp by remember(puzzle) { mutableStateOf(false) }
    LaunchedEffect(shelf) {
        val shown = shelf.shown
        if (shown == null) {
            flareLineUp = false
            return@LaunchedEffect
        }
        flareLineUp = flareNow() < shown.lineHoldUntil
        val hold = shown.lineHoldUntil - flareNow()
        if (hold > 0) delay((hold * 1000).toLong())
        flareLineUp = false
        val end = (shelf.endsAt() ?: return@LaunchedEffect) - flareNow()
        if (end > 0) delay((end * 1000).toLong())
        shelf = shelf.dismissed()
    }
    // The marks' strength and the duck's depth, one frame at a time while either moves; read inside the
    // grid's draw and the stickers' layer only, so the motion never recomposes the room.
    val flareFrame = remember(puzzle) { mutableStateOf(FlareFrame.REST) }
    val shownFlare = shelf.shown
    LaunchedEffect(shownFlare?.arrivedAt, shownFlare?.holdUntil, shownFlare == null, duck, reduceMotion) {
        fun sample() {
            val t = flareNow()
            flareFrame.value = FlareFrame(shownFlare?.marksOpacity(t, reduceMotion) ?: 0f, duck.depth(t))
        }
        sample()
        if (shownFlare == null && duck.startedAt == null) return@LaunchedEffect
        val arrived = maxOf(duck.endsAt() ?: 0.0, shownFlare?.let { it.arrivedAt + FlareClock.fadeIn(reduceMotion) } ?: 0.0)
        while (flareNow() < arrived) withFrameMillis { sample() }
        sample()
        val flare = shownFlare ?: return@LaunchedEffect
        val hold = flare.holdUntil - flareNow()
        if (hold > 0) delay((hold * 1000).toLong())
        val gone = flare.holdUntil + FlareClock.fadeOut(reduceMotion)
        while (flareNow() < gone) withFrameMillis { sample() }
        sample()
    }
    // The board's view of the flare (F8): the word washed in the newest caller's colour, each caller's
    // square solid with their initial, colours as their pucks show them.
    val boardFlare = remember(shownFlare, render.participants, ground) {
        shownFlare?.let { shown ->
            fun colourOf(id: String) = ground.rosterColor(puckIdentity(id, render.participants.firstOrNull { it.userId == id }?.color))
            BoardFlare(
                word = shown.clue.cells.toSet(),
                wash = colourOf(shown.newest.userId),
                squares = shown.callers.associate { caller ->
                    caller.cell to FlareSquare(FlarePaint.solid(colourOf(caller.userId), ground), DisplayName.initialOf(nameOf(caller.userId) ?: ""))
                },
            )
        }
    }
    // The board makes room for a clue that names another (design/solve/SALIENCE.md): friends and
    // stickers step back by half and the named entry comes forward, while you are on the clue. The
    // squares a call is marking stay forward with it (Y6).
    val called = remember(boardFlare) { boardFlare?.let { it.word + it.squares.keys }.orEmpty() }
    val salience = key(puzzle) {
        rememberBoardSalience(
            SalienceFacts(
                on = makesRoom,
                live = render.status == GameStatus.ONGOING,
                cell = selection.cell,
                word = activeWord,
                linked = crossReference,
                friends = presence.size,
                called = called,
            ),
            reduceMotion = reduceMotion,
            clock = flareClock,
        )
    }
    // The way back lapses on its own clock (F12): recompose the line when it does.
    var backLapsed by remember(puzzle) { mutableIntStateOf(0) }
    LaunchedEffect(shownFlare?.wentAt) {
        val went = shownFlare?.wentAt ?: return@LaunchedEffect
        val wait = went + FlareClock.BACK_SECONDS - flareNow()
        if (wait > 0) delay((wait * 1000).toLong())
        backLapsed += 1
    }
    // What the line says (F11, F12): who is here, the clue's label and text, go unless the called word
    // is already the viewer's own, and the way back while it stands.
    val flareLine = shownFlare?.let { shown ->
        backLapsed // read: the way back's lapse recomposes the line
        val words = FlareWords(shown.callers, shown.clue, ::nameOf)
        val onWord = flareClueAt(selection.cell, selection.isAcross)?.let {
            it.number == shown.clue.number && it.isAcross == shown.clue.isAcross
        } ?: false
        val back = shown.wentFrom?.takeIf { shown.offersBack(flareNow()) }?.let { flareClueAnyWay(it) }?.let { FlareWords.back(it) }
        FlareLineContent(
            people = shown.callers.reversed().map { caller ->
                val person = render.participants.firstOrNull { it.userId == caller.userId }
                FlareLinePerson(
                    caller.userId,
                    DisplayName.initialOf(nameOf(caller.userId) ?: ""),
                    ground.rosterColor(puckIdentity(caller.userId, person?.color)),
                    person?.avatarUrl,
                )
            },
            here = words.here,
            tag = words.tag,
            clue = shown.clue.prose,
            wash = boardFlare?.wash ?: ground.tokens.ink,
            goTo = if (onWord || back != null) null else words.goTo,
            back = back,
        )
    }
    // F12: go moves the viewer's own cursor as if they had put it there; back returns it; dismiss
    // clears this screen only. Each is a move, so an open rebus entry writes first (R13).
    fun goToFlare() {
        val (next, target) = shelf.go(selection, flareNow()) ?: return
        shelf = next
        moveAway { InputEffect(target) }
    }
    fun backFromFlare() {
        val (next, from) = shelf.back(flareNow()) ?: return
        shelf = next
        moveAway { InputEffect(from) }
    }
    // F4, F5: the cursor's square and direction (the other direction when no word runs this way), one
    // light haptic, the quiet line, and the standing fan kept up so the key is seen resting.
    // Who can ask about a clue (ASKING.md A4), and whom (A3).
    val canAsk = asks != null && render.selfUserId != null && render.sync != SyncState.CONNECTING && AskPeople.isOffered(!spectating, render.status)
    val askPeople = remember(members, asks?.crews, render.selfUserId) { AskPeople.of(members, asks?.crews.orEmpty(), render.selfUserId) }
    val askClues = remember(puzzle) { AskClues(puzzle) }
    // The call itself, from the call key or from a clue's menu (ASKING.md A7). Where somebody of the room is away,
    // the line that says the room was called has their faces (A8).
    fun call(target: GridSelection) {
        store.flare(target.cell, target.direction)
        haptics.play(SolveHaptic.FLARE_SENT)
        val clue = flareClueAt(target.cell, target.isAcross) ?: return
        val away = if (canAsk) AskPeople.away(members, store.departed, render.selfUserId) else emptyList()
        roomNotices.post(if (away.isEmpty()) RoomNotice.flareSent(clue) else RoomNotice.roomCalled(clue, away))
    }
    fun sendFlare() {
        call(FlareTarget.of(selection) { cell, isAcross -> flareClueAt(cell, isAcross) != null })
        fan = fan.kept(reactionNow())
    }
    // F3: the hold completes on the frame clock, exactly once.
    LaunchedEffect(flareButton.isHolding) {
        if (!flareButton.isHolding) return@LaunchedEffect
        while (true) {
            withFrameMillis { }
            val step = flareButton.ticked(flareNow())
            if (step.effect == FlareButton.Effect.SEND) {
                flareButton = step.button
                sendFlare()
                break
            }
            if (!flareButton.isHolding) break
        }
    }
    // F1, F2: the call key, for a seated player in a live room once the room knows them. Its face is
    // their own marker, their initial on their colour, as their puck shows it.
    val selfId = render.selfUserId
    val self = render.participants.firstOrNull { it.userId == selfId }
    val callKey = if (pencilKeyShown && selfId != null && render.sync != SyncState.CONNECTING) {
        CallKey(
            initial = DisplayName.initialOf(self?.displayName ?: ""),
            colour = ground.rosterColor(puckIdentity(selfId, self?.color)),
            button = flareButton,
            now = { flareNow() },
            onDown = {
                flareButton = flareButton.pressed(flareNow())
                fan = fan.kept(reactionNow())
            },
            onUp = {
                val step = flareButton.released(flareNow())
                flareButton = step.button
                when (step.effect) {
                    FlareButton.Effect.HINT -> roomNotices.post(RoomNotice.FLARE_HOLD_HINT)
                    FlareButton.Effect.SEND -> sendFlare()
                    FlareButton.Effect.NONE -> Unit
                }
            },
            onActivate = {
                val step = flareButton.activated(flareNow())
                flareButton = step.button
                if (step.effect == FlareButton.Effect.SEND) sendFlare()
            },
        )
    } else {
        null
    }
    // The key leaving (the game over, the seat changed, the fan folded) cancels a hold in flight (F2).
    LaunchedEffect(callKey == null, fan.isOpen) {
        if (callKey == null || !fan.isOpen) flareButton = flareButton.cancelled()
    }

    // MARK: Asking about a clue (design/solve/ASKING.md)

    // A press held on a square opens the menu of the word it is in, the way the cursor is going, and the cursor
    // moves there (A1). A move, so an open rebus entry writes first (REBUS.md R13).
    fun holdSquare(cell: Int) {
        actInRoom()
        if (!canAsk) return
        val clue = askClues.held(cell, selection.isAcross) ?: return
        val menu = AskMenu.of(clue, askPeople, flareButton.isResting(flareNow()), cell) ?: return
        haptics.play(SolveHaptic.SQUARE_HELD)
        fan = ReactionFanModel(fan.emojis)
        menu.selection?.let { moveAway { _ -> InputEffect(it) } }
        askMenu = menu
    }
    // The same choices by name, for a screen reader: on the board and the clue slot for the clue the cursor is on,
    // and on each row of the clue list. No cursor moves (A5).
    fun askByName(clue: FlareClue) {
        clueListOpen = false
        askMenu = AskMenu.of(clue, askPeople, flareButton.isResting(flareNow()))
    }
    fun chooseFromMenu(choice: AskMenu.Choice, menu: AskMenu) {
        askMenu = null
        when (choice) {
            AskMenu.Choice.Everyone -> {
                val step = flareButton.activated(flareNow())
                flareButton = step.button
                if (step.effect == FlareButton.Effect.SEND) call(AskPeople.called(menu.clue, selection, filled))
            }
            is AskMenu.Choice.Person -> asks?.let { relayScope.launch { it.ask(choice.person, menu.clue.named) } }
        }
    }
    val currentClue = askClues.at(selection.cell, selection.isAcross)
    val offersAsking = canAsk && !askPeople.isEmpty
    val askActions = if (!offersAsking || currentClue == null) emptyList() else listOf(
        androidx.compose.ui.semantics.CustomAccessibilityAction(Copy.asking.menu.ask(label = currentClue.label)) { askByName(currentClue); true },
    )
    // The puzzle ended under an open menu (A4).
    LaunchedEffect(canAsk) { if (!canAsk) askMenu = null }

    // What waits (A11 to A15). An ask says whether its clue is filled in by this room's own live board (A6).
    val filledNow = rememberUpdatedState(filled)
    if (asks != null) {
        val context = rememberUpdatedState(AskContext(askClues, filled, members, ongoing))
        val welcomes by store.welcomes.collectAsStateWithLifecycle()
        DisposableEffect(asks, askClues) {
            asks.isFilled = { name -> askClues.of(name)?.isFilledIn(filledNow.value) }
            asks.onAsked = { haptics.play(SolveHaptic.ASKED) }
            onDispose { asks.leave() }
        }
        LaunchedEffect(asks, store) { store.asked.collect { announceVote(asks.receive(it, context.value)) } }
        LaunchedEffect(asks, welcomes) { if (welcomes > 0) asks.refresh() }
        LaunchedEffect(asks, ongoing, welcomes > 0) { if (welcomes > 0 && !ongoing) asks.end() }
        // The line takes turns with a call's, which is first, and waits for the board (A14).
        val isLineFree = shownFlare == null && boardOnScreen
        LaunchedEffect(asks, isLineFree) { asks.freeLine(isLineFree) }
        // Being on a clue and leaving it, or the room, ends an ask that found it filled in (A13).
        LaunchedEffect(asks, welcomes > 0, currentClue?.named) { if (welcomes > 0) asks.stand(currentClue?.named) }
        // Pressed its way here by an ask, and the room has its board: the cursor goes to the clue as if the reader
        // had put it there (A18). A finished room opens as one, and says nothing (A19).
        LaunchedEffect(asks, asks.landing, welcomes > 0) {
            if (asks.landing == null || welcomes == 0) return@LaunchedEffect
            val there = asks.takeLanding(askClues, filledNow.value) ?: return@LaunchedEffect
            if (!ongoing) return@LaunchedEffect
            clueListOpen = false
            factsOpen = false
            moveAway { InputEffect(there.at) }
            there.filled?.let { asks.arrivedOnFilled(it.named) }
        }
    }
    val askMarks = remember(asks?.book, filled, members, ongoing) {
        if (ongoing) asks?.book?.marks(askClues, filled, members).orEmpty() else emptyMap()
    }

    // The line goes with its ask (A25).
    if (asks != null) LaunchedEffect(asks, askMarks) { asks.keepLine(askMarks) }

    // A hardware keyboard (design/solve/ACCESSIBILITY.md A8): a seated player's keys,
    // through the web's keyboard map. Android repeats every held key: Delete and the
    // arrows take their repeats (a held Delete its held step), the rest are swallowed as iOS sends one
    // press. A key whose press the room took keeps its release too.
    val keysEnabled = !bare && !spectating
    val keysEnabledState = rememberUpdatedState(keysEnabled)
    // Who may open a rebus entry (R4): a host or a solver, in a live room.
    val rebusAllowed = pencilKeyShown && keysEnabled
    val rebusAllowedState = rememberUpdatedState(rebusAllowed)
    val heldKeys = remember(puzzle) { mutableSetOf<Int>() }
    fun onHardwareKey(event: androidx.compose.ui.input.key.KeyEvent): Boolean {
        val native = event.nativeKeyEvent
        if (native.action == android.view.KeyEvent.ACTION_UP) return heldKeys.remove(native.keyCode)
        if (native.action != android.view.KeyEvent.ACTION_DOWN || !keysEnabledState.value) return false
        val char = native.unicodeChar
        val press = HardwareKeyPress.fromKeyCode(
            native.keyCode,
            if (char > 0) String(Character.toChars(char)) else "",
            shift = native.isShiftPressed,
            ctrl = native.isCtrlPressed,
            alt = native.isAltPressed,
            meta = native.isMetaPressed,
        )
        val context = HardwareKeyContext(
            rebusOpen = rebus != null,
            fanOpen = fan.isOpen,
            clueListOpen = clueListOpen,
            canRebus = rebusAllowedState.value,
        )
        val held = native.repeatCount > 0
        if (held && !press.key.repeatsWhenHeld) return native.keyCode in heldKeys
        val action = HardwareKeyMap.action(press, context, held) ?: return false
        // Typing waits until the list closes.
        if (clueListOpen && action != HardwareKeyAction.CloseClueList) return false
        heldKeys.add(native.keyCode)
        when (action) {
            HardwareKeyAction.CloseFan -> fan = ReactionFanModel(fan.emojis)
            HardwareKeyAction.CloseClueList -> clueListOpen = false
            else -> {
                deckRepeat.cancel()
                latestPerformKey.value(action)
            }
        }
        return true
    }
    val latestHardwareKey = rememberUpdatedState { event: androidx.compose.ui.input.key.KeyEvent -> onHardwareKey(event) }

    // MARK: Rebus (design/solve/REBUS.md)

    // R17: a room that completes or ends, or a seat that becomes a spectator, closes the entry without
    // writing.
    LaunchedEffect(frozen, spectating) {
        if (frozen || spectating) rebus = null
    }
    // The entry as the board shows it (R7): its letters in its square, in the mode they will be
    // written in; an emptied entry an empty square.
    val composing = rebus?.takeIf { !frozen && !spectating }
    val shownValues = remember(values, composing) {
        composing?.let { e -> if (e.letters.isEmpty()) values - e.cell else values + (e.cell to e.letters) } ?: values
    }
    val shownPencil = remember(pencilCells, composing, pencilMode) {
        composing?.let { if (pencilMode) pencilCells + it.cell else pencilCells - it.cell } ?: pencilCells
    }
    val shownHands = remember(hands, composing) { composing?.let { hands - it.cell } ?: hands }
    // The ring the composing square and its lens share (R6, R7): the cursor's own colour, deepened to
    // read on the paper as the outlined style's rims are.
    val rebusRing = remember(ground, cursorTint) { ground.rim(cursorTint) }
    // TalkBack's Rebus, on the board and the clue slot (R27): open an entry, or Done while one is open.
    val rebusActions = if (rebusAllowed) {
        listOf(
            androidx.compose.ui.semantics.CustomAccessibilityAction(
                if (rebus != null) Copy.solve.rebus.commit else Copy.solve.rebus.start,
            ) { latestPerformKey.value(HardwareKeyAction.Deck(DeckKey.Rebus)) },
        )
    } else {
        emptyList()
    }
    val roomFocus = remember { FocusRequester() }
    LaunchedEffect(roomFocus) { runCatching { roomFocus.requestFocus() } }
    // The solve area's top in the room box, so a tap away from the standing fan reads in the layout's
    // own coordinates.
    var solveAreaTop by remember { mutableFloatStateOf(0f) }
    var verbRowFrame by remember { mutableStateOf<androidx.compose.ui.geometry.Rect?>(null) }
    // Where the board stands in the solve area, for stepping back from it.
    var aroundPlace by remember { mutableStateOf<BoardPlace?>(null) }
    fun aroundPicture(): AroundPicture? {
        val place = aroundPlace ?: return null
        return AroundPicture.of(stepping.motion, stepping.back ?: return null, stepping.colours, place.camera(gridCamera), place.at, geometry.rows, geometry.cols)
    }

    // MARK: Everyone round the board (around/)

    // Nothing stands over the board that has to be seen through.
    val aroundClear = !factsOpen && !clueListOpen && !rosterOpen
    val roomsCrew = around?.colours?.crew
    val everyone = remember(members, roomsCrew, render.selfUserId, ongoing) {
        AroundEveryone.of(members, roomsCrew, render.selfUserId, isOver = !ongoing, were = aroundWere)
    }
    SideEffect { members.mapTo(aroundWere) { it.userId } }
    val aroundMembers = everyone.all
    val pickedMember = stepping.picked?.takeIf { stepping.isOpen }?.let { id -> aroundMembers.firstOrNull { it.userId == id } }
    val writers = remember(render.cells) { sequencedWriters(render.cells) }
    fun squaresOf(person: RosterMember): Set<Int> = writers.filterValues { it == person.userId }.keys
    // The squares whoever is pressed has filled, and the one they are on.
    val lit = remember(pickedMember, everyone, writers, selection, ground) {
        pickedMember?.takeIf { it.userId !in everyone.toCome }?.let { person ->
            val on = if (person.userId == render.selfUserId) selection.cell else person.cursor?.cell
            AroundLit(person.userId, squaresOf(person) + listOfNotNull(on), ground.rosterColor(puckIdentity(person.userId, person.wireColor)), ground)
        }
    }
    LaunchedEffect(lit) { stepping.lit(lit) }
    LaunchedEffect(stepping) {
        stepping.leave = { if (rebus != null) latestPerformKey.value(HardwareKeyAction.Deck(DeckKey.Rebus)) }
        stepping.onSettledAway = { haptics.play(SolveHaptic.TRAVEL_TICK) }
    }
    LaunchedEffect(stepping.isMoving) { while (stepping.isMoving) withFrameNanos { stepping.tick(it / 1e9) } }
    // A finish is a finish on this board, so it is back at once. A card or a list over it brings it back the way a
    // press does.
    LaunchedEffect(ongoing) { if (!ongoing) stepping.drop() }
    LaunchedEffect(aroundClear) { if (!aroundClear) stepping.close() }
    LaunchedEffect(stepping.isLooking) {
        if (!stepping.isLooking) return@LaunchedEffect
        delay(AroundOpening.LOOK_MS)
        stepping.close()
    }
    // How the room opens, asked again as any of it changes until it has been settled. A picture of who is here is
    // nothing to a screen reader, which has the board itself.
    val touchExploration = rememberTouchExploration()
    var aroundOpened by remember(puzzle) { mutableStateOf(false) }
    // Everybody the room said is here has been given a place, or there is none to give.
    val everybodyStands = stepping.isMeasured && stepping.here == everyone.here.size
    LaunchedEffect(render.sync, everybodyStands, aroundClear, stepping.canStep, stepping.here, ongoing, around) {
        if (aroundOpened) return@LaunchedEffect
        val opensAs = around?.opensAs
        val how = AroundOpening.of(
            isLive = render.sync == SyncState.LIVE && everybodyStands, isClear = aroundClear, isOver = !ongoing,
            canStep = stepping.canStep, hasCompany = stepping.here > 1, hasLooked = opensAs == null || AroundLooked.has(opensAs),
            isHost = selfIsHost, hasStarted = render.firstFillAt != null, isAllowed = opensAs != null && !touchExploration,
        )
        if (how == AroundOpening.NOT_YET) return@LaunchedEffect
        aroundOpened = true
        if (how == AroundOpening.NEVER || opensAs == null) return@LaunchedEffect
        AroundLooked.set(opensAs)
        stepping.open(how)
    }
    // What is free is asked as the board steps back, and again as anybody's colour changes. A press on your own place
    // asks only where nobody has said.
    val coloursWorn = if (stepping.isShown && ongoing) everyone.here.map { it.slot } else null
    LaunchedEffect(coloursWorn, yourColour) { if (coloursWorn == null) yourColour.close() else yourColour.open() }
    val isYours = pickedMember != null && pickedMember.userId == render.selfUserId
    LaunchedEffect(isYours, yourColour) { if (isYours) yourColour.press() else yourColour.letGo() }
    LaunchedEffect(yourColour.heard) { announceVote(yourColour.heard) }
    // A screen reader hears who was pressed as the line says it.
    LaunchedEffect(pickedMember?.userId) {
        val person = pickedMember ?: return@LaunchedEffect
        val isSelf = person.userId == render.selfUserId
        announceVote("${aroundTitle(person, isSelf)} ${aroundFacts(person, isSelf, person.userId in everyone.toCome, squaresOf(person).size, yourColour.says(person.slot, render.selfUserId))}")
    }
    fun takeColour(slot: Int) {
        val me = aroundMembers.firstOrNull { it.userId == render.selfUserId } ?: return
        haptics.play(SolveHaptic.TRAVEL_TICK)
        // The change outlives their place being let go of.
        relayScope.launch { yourColour.take(slot, from = me.slot) { store.recolour(me.userId, RoomColour.wire(it)) } }
    }
    fun goTo(cursor: RosterCursor) = moveAway { InputEffect(GridSelection(cursor.cell, cursor.isAcross)) }
    val aroundActs = AroundActs(
        press = { id ->
            val free = stepping.free.indices.firstOrNull { AroundOne.free(it).id == id }
            if (free == null) stepping.pick(id) else if (stepping.offers) takeColour(stepping.free[free])
        },
        goTo = { person -> person.cursor?.takeIf { person.userId != render.selfUserId }?.let { { goTo(it) } } },
        remove = { person -> if (selfIsHost && person.userId !in everyone.toCome && RosterList.canKick(person, render.selfUserId)) ({ removing = person }) else null },
    )
    val pressAround = rememberUpdatedState { point: Offset ->
        val id = aroundPicture()?.hit(point, stepping.standing, stepping.fan.takeIf { stepping.offers })
        if (id == null) stepping.close() else aroundActs.press(id)
    }
    // The system's back goes in to the board before it leaves the room, and leans it there under the finger.
    PredictiveBackHandler(enabled = stepping.isOpen) { gesture ->
        try {
            gesture.collect { stepping.lean(it.progress) }
            stepping.close()
        } catch (e: CancellationException) {
            stepping.stand()
            throw e
        }
    }
    removing?.let { person ->
        RosterRemoveDialog(person, ground, onDismiss = { removing = null }) {
            removing = null
            onKick(person.userId)
        }
    }

    val density = LocalDensity.current.density
    Box(
        modifier = modifier
            .fillMaxSize()
            .onPreviewKeyEvent { latestHardwareKey.value(it) }
            .focusRequester(roomFocus)
            .focusable()
            // A tap away from the standing fan closes it, and the touch still lands where it fell.
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    val row = verbRowFrame ?: return@awaitEachGesture
                    val point = Offset(down.position.x / density, down.position.y / density - solveAreaTop)
                    if (fan.phase == ReactionFanModel.Phase.TAP_OPEN && !row.inflate(SolveLayout.FAN_HOLD_SLACK).contains(point)) {
                        fan = fan.tapAway()
                    }
                }
            },
    ) {
      Column(modifier = Modifier.fillMaxSize().background(ground.tokens.canvas.toColor())) {
        RoomBar(
            title = title,
            participants = render.participants,
            cursors = render.cursors,
            selfUserId = render.selfUserId,
            // The debounced connection state (RoomWeather.overlayGrace): the pill reads live until a
            // lost connection has stood past the grace window, so a fast reconnect never flickers it.
            sync = chromeSync,
            status = render.status,
            firstFillAt = render.firstFillAt,
            // The clock freezes at either terminal instant (ID-2): completion by design, and a
            // host-ended room stops at the abandonment rather than ticking over a dead board.
            freezeAt = render.completedAt ?: render.abandonedAt,
            solvedSeconds = render.stats?.headlineSolveSeconds,
            ground = ground,
            company = company,
            // The welcome brings the time a finished room took, and says whether there is one that runs.
            timeKnown = isWelcomed || !(finished || bare),
            avatars = avatars,
            onExit = onExit,
            onShare = onShare,
            // The tap opens the facts sheet mid-solve only (iOS gates openFacts to `ongoing`).
            onTapTime = { if (render.status == GameStatus.ONGOING) factsOpen = true },
            // Go to a member's cursor: jump the local selection (the camera follows) exactly as a clue
            // step does. A move, so an open rebus entry writes first (R13); the cursor relays.
            onGoTo = ::goTo,
            onKick = onKick,
            onJoinIn = onJoinIn,
            reconnectRetryAt = reconnectRetryAt,
            onRosterOpenChange = { rosterOpen = it },
            // While the board is solved on, with room round it, alone or not. A finished board is the
            // endgame's, and its faces keep their list.
            onStepBack = if (ongoing && stepping.canStep) ({ if (aroundClear) stepping.toggle() }) else null,
            // The finish's titles ceremony holds the room: the bar's exit and share wait until it is over.
            modifier = Modifier.onSizeChanged { roomBarHeight = it.height }
                .then(if (ceremony) Modifier.swallowTouches() else Modifier),
        )
        // The room-facts sheet (iOS RoomFactsSheet), presented off the time pill's tap while ongoing:
        // the room name, the live clock, and the host's End game under a two-beat confirm. A
        // ModalBottomSheet, so it renders as its own surface over the room and dismisses on swipe-down
        // or outside tap. End game shows only for a host with the intent wired (the demo room has none).
        if (factsOpen && render.status == GameStatus.ONGOING) {
            RoomFactsSheet(
                ground = ground,
                content = RoomFactsContent.make(
                    title,
                    puzzleFacts,
                    // The mid-solve check record (R10).
                    checkCount = render.checkCount,
                ),
                // The check row (any host or solver on a live transport, R8/§5) above the host's
                // end-game (§12); its enable gate reads the SEQUENCED empty-cell count (R9: overlays
                // excluded, mirroring the server's own filledCount gate).
                operations = FactsOperations.make(
                    isHost = selfIsHost && onEndGame != null,
                    isSpectator = spectating,
                    supportsCheck = supportsRoomCheck,
                    emptyCells = geometry.playableCellCount - render.filledCount,
                ),
                firstFillAt = render.firstFillAt,
                freezeAt = render.completedAt ?: render.abandonedAt,
                // The confirm-time race resolves in layers (design R2): fullness re-derives from
                // SEQUENCED state at the confirm tap (a teammate emptying a cell between render and
                // confirm quietly falls back to the disabled row), and a server GRID_NOT_FULL stays
                // silent (§11 non-fatal). The send is the store's intent (R1, no overlay entry).
                // Multiplayer proposes a public vote, so the check control holds to propose (U3, D32);
                // solo auto-passes and keeps the confirm. The grid-full gate re-derives at the propose
                // moment (R2); a GRID_NOT_FULL / VOTE_PENDING answer is non-fatal and silent (§11).
                isSolo = render.isSoloRoom,
                onCheckPuzzle = {
                    if (store.render.value.filledCount == geometry.playableCellCount) store.checkPuzzle()
                },
                onEndGame = { onEndGame?.invoke() },
                onDismiss = { factsOpen = false },
                // The person's own switch for this room, where they have a phone that is told (ASKING.md A21).
                isMuted = asks?.takeIf { it.hasPhone }?.isMuted,
                onMute = { muted -> asks?.let { relayScope.launch { it.mute(muted) } } },
                isPlainGrid = dressing.isPlain.takeIf { pictures.isDressed },
                onPlainGrid = dressing.onPlain,
            )
        }
        // A completed room draws the endgame: the board where it stood, the record in the space the
        // keyboard left.
        if (finished) CompositionLocalProvider(LocalFinishedHands provides hands) {
            EndgameRoom(
                puzzle = puzzle,
                speedMemory = endgame.speedMemory,
                data = if (opened.boardWaits) EndgameData.Loading else opened.drawn,
                roster = endgameRoster,
                letters = finishedLetters,
                ground = ground,
                reduceMotion = reduceMotion,
                // A live finish's bloom plays on the uncovered board first; the log appears, at rest,
                // once it settles (at once on a room opened already solved).
                settled = finishSettled,
                onStepTick = { haptics.keyTick() },
                shareCard = shareCard,
                reactionEmojis = reactionEmojis,
                onReact = if (render.selfUserId != null) {
                    { emoji, cell -> fireReaction(emoji, cell ?: selection.cell) }
                } else null,
                boardOverlay = {
                    ReactionStickerLayer(
                        stickers = stickers,
                        geometry = geometry,
                        camera = null,
                        reduceMotion = reduceMotion,
                        modifier = Modifier.fillMaxSize(),
                    )
                    boardWake?.takeUnless { reduceMotion }?.let {
                        BoardWakeLayer(it, geometry, ground, Modifier.matchParentSize(), fitBoard = finishSettled)
                    }
                },
                modifier = Modifier.weight(1f).fillMaxWidth(),
                opening = endgame.opening,
                // The phone remote for the room's shared replay, once this member is known.
                remote = render.selfUserId?.let { me ->
                    remember(store, me) {
                        EndgameRemote(
                            me = me,
                            frames = store.partyFrames,
                            now = { crossy.store.PartyFrame.Snapshot(store.render.value.playback, store.render.value.screens) },
                            send = store::movePlayback,
                            nameOf = { id -> store.render.value.participants.firstOrNull { it.userId == id }?.displayName },
                        )
                    }
                },
                onReplayFinish = { cell ->
                    FinishWakeChooser.wake(true, cell, reduceMotion, geometry.cols, geometry.blocks)?.let {
                        showWake(BoardWakeRun(it.block, it.gaze, WakeKind.FINISH, reactionNow()))
                    }
                },
                titles = endgameTitles?.let { titles ->
                    TitlesStaging(
                        titles = titles,
                        scene = revealScene,
                        me = reader,
                        solveSeconds = (endgameState as? EndgameData.Play)?.keystrokes?.durationSeconds,
                        finishAt = finishAt,
                    )
                },
                owners = analysisModel.bundle?.owners,
                onCeremony = { held -> ceremony = held },
                onTitles = { titlesRun = it },
                personalities = personalities,
                ending = ending,
                after = offered?.let { (puzzleOffer, offer) ->
                    if (finishedRoom == null || finishOffer == null || crewFinish == null) return@let null
                    listOfNotNull(
                        puzzleOffer?.let { EndgameAfterRow(EndgameAfterRow.Kind.PUZZLE, finishOffer.puzzleAnswers) { FinishPuzzleRow(finishedRoom, finishOffer, it) } },
                        offer?.let { EndgameAfterRow(EndgameAfterRow.Kind.NEXT, finishOffer.nextAnswers) { FinishNextRow(finishedRoom, crewFinish, finishOffer, it) } },
                    )
                }.orEmpty(),
                bloomBoard = { boardModifier ->
                    // Fired late (owner ruling 2026-12-19): where the titles will play, or a TV in the
                    // room will stage them, the finish turns the board to bisque in place of the bloom.
                    // The bisque is the quiet phone's plain state, in place of the grey bloom.
                    val firedAt = bloomStartedAt
                    if (firedAt != null && celebrationFired && (quietFinish || revealScene != null)) {
                        KilnFinish(
                            geometry, ground, remember(endgameRoster, ground) { EndgamePeople(endgameRoster, ground) },
                            values, firedAt, reduceMotion, boardModifier,
                        )
                    } else Box(boardModifier) {
                        CrossyGrid(
                            geometry = geometry,
                            values = values,
                            hands = hands,
                            selection = null,
                            activeWord = emptySet(),
                            presence = emptyMap(),
                            ground = ground,
                            cursorTint = cursorTint,
                            flashes = flashes,
                            mosaic = mosaic,
                            art = art,
                            reduceMotion = reduceMotion,
                            gridContentDescription = gridA11yLabel,
                            markStyle = markStyle,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                },
            )
        } else {
            // Home Row (design/solve/UX.md): every band and key frame from one pure function of the solve
            // area's size and the font scale (SolveLayout), so the clue can move nothing. The area is the
            // room below its bar and above the navigation bar (the shell pads both insets), so the
            // layout's safe area is zero on both edges.
            BoxWithConstraints(
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .stepsBack(
                        stepping,
                        isOver = { y -> aroundPlace?.let { y < it.floor } == true },
                        isWhole = { aroundPlace?.let { it.camera(gridCamera).scale <= it.least * 1.005f } == true },
                        ratio = { aroundPlace?.let { place -> stepping.back?.let { AroundLayer.ratio(place.camera(gridCamera), it, geometry.cols) } } },
                        press = { pressAround.value(it) },
                    )
                    .onGloballyPositioned { solveAreaTop = it.positionInParent().y / density },
            ) {
                val fontScale = LocalDensity.current.fontScale
                val solveLayout = remember(maxWidth, maxHeight, fontScale) {
                    SolveLayout.make(maxWidth.value, maxHeight.value, SolveSafeArea(0f, 0f), SlotTextSize.fromFontScale(fontScale))
                }
                LaunchedEffect(solveLayout) { verbRowFrame = solveLayout.verbRow }
                // The deck arrives the way the system keyboard does (17.1b): the instrument rises from just
                // below the screen's bottom edge on the chrome spring while the board and slot fade in
                // place. Reduce Motion cross-fades in place.
                // Where nobody has said that there is a solve, the board comes alone, and the rest when somebody has.
                val arrival = remember(puzzle) { Animatable(0f) }
                val boardArrival = remember(puzzle) { Animatable(0f) }
                suspend fun Animatable<Float, *>.arrive() {
                    if (reduceMotion) animateTo(1f, tween(200)) else animateTo(1f, spring(1f, 438.6f))
                }
                LaunchedEffect(boardArrival) { boardArrival.arrive() }
                LaunchedEffect(arrival, bare) { if (!bare) arrival.arrive() }
                // The board sits on its band's floor, as large as fits (L5); a board whose fit would put
                // cells under the legibility floor fills the band and pans in it.
                val gridFrame = solveLayout.boardFrame(geometry.rows, geometry.cols)
                // What passes the grid has all the width there is.
                val boardFrame = if (reach == BoardReach.NONE) gridFrame else gridFrame.copy(left = solveLayout.boardBand.left, right = solveLayout.boardBand.right)
                val place = remember(boardFrame, solveLayout, geometry, reach) { BoardPlace.of(boardFrame, solveLayout, geometry, reach) }
                SideEffect { aroundPlace = place }
                val standing = everyone.standing
                LaunchedEffect(place, standing, yourColour.free) {
                    stepping.measure(place.board, solveLayout.boardBand, standing, yourColour.free)
                }
                if (stepping.isShown) {
                    CompositionLocalProvider(LocalCrewAvatars provides avatars) {
                        AroundPeople(
                            stepping, aroundMembers, render.selfUserId, picture = ::aroundPicture,
                            width = maxWidth.value, ground = ground, acts = aroundActs,
                        )
                    }
                }
                val away = { if (stepping.isShown) 1f - stepping.motion.depth.toFloat() else 0f }
                Box(
                    Modifier
                        .layoutFrame(boardFrame)
                        // Away, the small board in the middle is one way back and nothing to read.
                        .then(if (stepping.isOpen) Modifier.clearAndSetSemantics {} else Modifier)
                        .graphicsLayer {
                            alpha = if (landing == null) boardArrival.value else 1f
                            standsBack(stepping, place, gridCamera, geometry.cols)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                        CrossyGrid(
                            geometry = geometry,
                            values = shownValues,
                            selection = selection.takeUnless { bare },
                            activeWord = if (bare) emptySet() else activeWord,
                            presence = presence,
                            avatars = avatars,
                            ground = ground,
                            cursorTint = cursorTint,
                            crossReference = if (bare) emptySet() else crossReference,
                            // Held back through the reveal breath so a passing vote reads "Checking…" first, then
                            // the marks wash in ascending (U6); shown as today otherwise.
                            checkedWrong = if (revealingBreath) emptySet() else visibleCheckMarks,
                            washingChecks = isWashing,
                            flashes = flashes,
                            reduceMotion = reduceMotion,
                            // What is on it is said after its name, drawn or not.
                            gridContentDescription = listOfNotNull(gridA11yLabel, pictures.words).joinToString(". "),
                            activeCellDescription = activeCellA11y.takeUnless { bare },
                            swipeTuning = swipeTuning,
                            markStyle = markStyle,
                            // Pencil letters in graphite (D33). The underline marks the mode on the square.
                            pencil = shownPencil,
                            hands = shownHands,
                            pencilUnderline = pencilKeyShown && pencilMode,
                            ringedCell = composing?.cell,
                            ringColor = rebusRing,
                            accessibilityActions = rebusActions + askActions,
                            // Someone calling the room (FLARE.md F8, F9): the two marks and the duck.
                            flare = boardFlare,
                            duck = duck,
                            flareFrame = { flareFrame.value },
                            salience = salience,
                            modifier = Modifier.fillMaxSize(),
                            fillsFrame = true,
                            art = art,
                            reach = reach,
                            onCamera = { gridCamera = it },
                            whole = stepping.isShown,
                            away = away,
                            light = { stepping.light },
                            yields = { stepping.isOpen || stepping.motion.isHeld },
                            // A tap moves the cursor, writing an open rebus entry first (R13); a tap on the
                            // composing square keeps its value to add to (R18).
                            onCellTap = { cell ->
                                actInRoom()
                                if (!bare) SolveKeys.tap(env(), keyMode(), cell)?.let { applyStep(it) }
                                handAsked = HandAsked.after(handAsked, cell, shownHands)
                            },
                            // A press held on a square opens the menu of its clue (ASKING.md A1).
                            onCellHold = { if (!bare) holdSquare(it) },
                            // A grid swipe drives the same navigation the deck and clue chevrons do (iOS
                            // SelectionModel.swipe): along the solving axis is next/prev word, across it toggles.
                            // A move, so an open rebus entry writes first (R13).
                            onSwipe = { intent ->
                                actInRoom()
                                if (!bare) moveAway { InputActions.swipe(it, intent) }
                            },
                        )
                        // The sticker overlay ABOVE the grid, sized to it, on the camera it is drawn with, and cut
                        // off where it is: reactions render at their cell as native emoji. It never hit-tests, so
                        // grid taps pass through untouched.
                        ReactionStickerLayer(
                            stickers = stickers,
                            geometry = geometry,
                            camera = place.camera(gridCamera),
                            reduceMotion = reduceMotion,
                            modifier = Modifier
                                .fillMaxSize()
                                .throughBoardWindow(geometry, camera = { gridCamera }, away = away, reach = reach)
                                // Stickers step back with the board while it ducks (FLARE.md F9) and while it
                                // makes room for a linked clue (SALIENCE.md Y6); the deeper wins (Y17).
                                .graphicsLayer { alpha = minOf(BoardDuck.treatment(flareFrame.value.depth), salience.stickers) },
                        )
                        // The wake shares the grid's camera and dimensions with the stickers.
                        boardWake?.takeUnless { reduceMotion }?.let { wake ->
                            BoardWakeLayer(
                                run = wake,
                                geometry = geometry,
                                ground = ground,
                                camera = gridCamera,
                                modifier = Modifier.fillMaxSize().throughBoardWindow(geometry, camera = { gridCamera }, away = away, reach = reach),
                            )
                        }
                        // Reconnecting (and the pre-welcome connecting state) dims the board (DESIGN.md §8;
                        // RoomWeather.boardDimmed): a paper wash at 0.45, never a modal or a spinner. It carries
                        // no pointer input, so taps still reach the grid and the fan beneath it; input stays live
                        // and the store holds it gracefully (PROTOCOL.md §8). Reads the debounced `chromeSync`, so
                        // the wash waits out the grace window and never blinks over a ~200 ms reconnect.
                        if (RoomWeather.boardDimmed(chromeSync)) {
                            Box(
                                Modifier
                                    .matchParentSize()
                                    .background(ground.tokens.canvas.toColor().copy(alpha = RoomWeather.boardDimOpacity.toFloat())),
                            )
                        }
                        HandReadingLayer(
                            handAsked?.takeUnless { stepping.isShown || bare }?.let { asked ->
                                asked.reading(shownHands, shownValues)?.let { HandReading(asked.cell, it) }
                            },
                            geometry, gridCamera, ground, Modifier.fillMaxSize(),
                        )
                        // The rebus lens (R6 to R9, R25 to R28), beside its square on the grid's camera,
                        // over everything the board carries. Read after the board (R27).
                        RebusLensLayer(
                            entry = composing,
                            isAcross = selection.isAcross,
                            geometry = geometry,
                            camera = gridCamera,
                            ground = ground,
                            ring = rebusRing.toColor(),
                            pencil = pencilMode,
                            hint = rebusHintShown,
                            full = rebusRefusals,
                            reduceMotion = reduceMotion,
                            onKeep = { rebus = SolveKeys.keep(keyMode()).rebus },
                            onDone = { latestPerformKey.value(HardwareKeyAction.Deck(DeckKey.Rebus)) },
                            modifier = Modifier.fillMaxSize(),
                        )
                        AskMenuOnBoard(
                            askMenu, geometry, gridCamera, ground, avatars, reduceMotion, onChoose = ::chooseFromMenu, onDismiss = { askMenu = null },
                            modifier = Modifier.fillMaxSize(),
                        )
                }
                val askedSmall = asks?.line?.takeIf { ongoing && !it.isWhole && shownFlare == null && pickedMember == null && !clueBar.isSaying }
                // The clue bar, short of a vote's small pair of keys at its end.
                val lineSlot = solveLayout.clueSlot.let { it.copy(right = it.right - clueBar.pair.value) }
                if (!bare) ClueSlot(
                    layout = solveLayout,
                    clue = activeClue,
                    ground = ground,
                    maxClueNumber = maxClueNumber,
                    list = clueList,
                    modifier = Modifier.layoutFrame(solveLayout.clueSlot).graphicsLayer { alpha = arrival.value }
                        .then(if ((pickedMember != null || clueBar.isSaying) && !clueList.isOut) Modifier.clearAndSetSemantics {} else Modifier),
                    // The clue keeps its slot while a rebus entry composes (R8); Rebus is an action on it (R27).
                    accessibilityActions = rebusActions + askActions,
                    acrossRows = ClueBrowser.marked(acrossRows, askMarks),
                    downRows = ClueBrowser.marked(downRows, askMarks),
                    isOpen = clueListOpen,
                    onOpenChange = { clueListOpen = it },
                    // A move, so an open rebus entry writes first (R13); it relays.
                    onJump = { row ->
                        actInRoom()
                        moveAway { InputEffect(ClueBrowser.landing(row, filled)) }
                    },
                    asks = ClueRowAsks(
                        avatars,
                        onAsk = if (!offersAsking) null else { row ->
                            askClues.at(row.firstCell, row.isAcross)?.let(::askByName)
                        },
                        onDismiss = { row -> askClues.at(row.firstCell, row.isAcross)?.let { asks?.dismiss(it.named) } },
                        places = roomNotices.places,
                        gameId = roomNotices.gameId,
                    ),
                    mark = currentClue?.let { askMarks[it.named] },
                    // It keeps its end of the bar while the list is up, so that the clue's words stay where they are.
                    asked = askedSmall?.let { line ->
                        line.showing?.let { AskTile(it, line.more, asks!!::openLine) }
                    },
                    isSaying = clueBar.isSaying && !clueList.isOut,
                    small = clueBar.tile,
                    pair = clueBar.pair,
                )
                // A menu asked for by name opens from the clue slot.
                Box(Modifier.layoutFrame(solveLayout.clueSlot)) {
                    AskMenuView(askMenu?.takeIf { it.cell == null }, ground, avatars, reduceMotion, ::chooseFromMenu) { askMenu = null }
                }
                // Whoever is pressed round the board, in the clue's place.
                AnimatedContent(
                    pickedMember?.userId,
                    Modifier.layoutFrame(lineSlot),
                    transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(160)) },
                    label = "",
                ) { id ->
                    val person = id?.let { aroundMembers.firstOrNull { member -> member.userId == it } } ?: return@AnimatedContent
                    val isSelf = person.userId == render.selfUserId
                    AroundLine(
                        person, isSelf, isToCome = person.userId in everyone.toCome, squaresOf(person).size, yours = yourColour.says(person.slot, render.selfUserId), ground = ground, avatars = avatars,
                        type = solveLayout.slotType, goTo = aroundActs.goTo(person), remove = aroundActs.remove(person),
                        joinIn = if (isSelf && person.isSpectator) onJoinIn else null,
                    )
                }
                // What the room has to say, in the bar. Whoever is pressed round the board has the words before it.
                LaunchedEffect(pickedMember != null) { if (pickedMember != null) goOnFromMessage() }
                val isAside = clueList.isOut || pickedMember != null && clueBar.tile > 0.dp
                // A clue dismissed in the list says so on its own row, with its Undo.
                val isOnItsRow = clueList.isOut && roomNotices.places.heading(roomNotices.gameId)?.second?.clue != null
                if (!bare) ClueBarSays(
                    roomNotices.places, roomNotices.gameId, clueBar, solveLayout.slotType, ground, avatars,
                    end = askedSmall?.showing?.let { AskTile(it, askedSmall.more) {}.width(solveLayout.slotType) + AskTile.GAP } ?: 0.dp,
                    onAsk = { person, called -> asks?.let { relayScope.launch { it.ask(person, called.clue.named) } } },
                    onGoOn = ::goOnFromMessage,
                    isAside = isAside, waits = isAside && !isOnItsRow,
                    modifier = Modifier.layoutFrame(lineSlot)
                        // Read right after the clue.
                        .semantics { isTraversalGroup = true; traversalIndex = 1f },
                )
                // The instrument: the letter rows (or what stands in their frame) and the verb row, one
                // object that rises together. A terminal status or a seat change crossfades the letter
                // rows' frame while the reaction key stands.
                val deckState = when {
                    frozen -> DeckState.ENDED
                    spectating -> DeckState.WATCHING
                    else -> DeckState.KEYS
                }
                if (!bare) Box(
                    Modifier
                        // The clue list comes down over it, and no key is reached through the list.
                        .zIndex(-1f)
                        .then(if (clueList.isOut) Modifier.clearAndSetSemantics {} else Modifier)
                        .fillMaxSize()
                        .lettersAway(keyTurn, reduceMotion)
                        .graphicsLayer { translationY = (1f - arrival.value) * solveLayout.deckRise * density }
                        // The instrument reads after the clue slot and the line that says someone is here
                        // (FLARE.md F18), its keys in their own order.
                        .semantics {
                            isTraversalGroup = true
                            traversalIndex = 2f
                        },
                ) {
                    Crossfade(targetState = deckState) { state ->
                        Box(Modifier.fillMaxSize()) {
                            when (state) {
                                DeckState.KEYS -> LetterRows(
                                    layout = solveLayout,
                                    ground = ground,
                                    rebusActive = rebus != null,
                                    repeat = deckRepeat,
                                    onKey = { latestPerformKey.value(HardwareKeyAction.Deck(it)) },
                                    // The per-press tick at touch-DOWN (iOS KeyHaptics), fired for every deck key.
                                    onKeyTick = { haptics.keyTick() },
                                    onHeldBackspace = { latestPerformKey.value(HardwareKeyAction.HeldBackspace) },
                                    onRepeatTick = { haptics.repeatTick() },
                                )
                                // The spectator edge (iOS watchingZone): the Watching line and Join in stand in
                                // the letter rows' frame.
                                DeckState.WATCHING -> Box(Modifier.layoutFrame(solveLayout.letterDeck), contentAlignment = Alignment.Center) {
                                    WatchingZone(ground, roomNotices, onJoinIn)
                                }
                                // A host-ended room's one quiet line where the letters stood.
                                DeckState.ENDED -> Box(Modifier.layoutFrame(solveLayout.letterDeck), contentAlignment = Alignment.Center) {
                                    AbandonedNotice(ground)
                                }
                            }
                        }
                    }
                    // The verb row: the reaction key stands in every status and seat, at the same frame;
                    // the verb keys and pencil stand where the deck does (a solver in a live room).
                    VerbRow(
                        layout = solveLayout,
                        ground = ground,
                        fan = fan,
                        onFan = { next ->
                            if (next.isOpen && !fan.isOpen) deckRepeat.cancel()
                            fan = next
                        },
                        onFire = { fireReaction(it) },
                        // Before the first welcome there is no cursor to aim at.
                        enabled = render.sync != SyncState.CONNECTING,
                        showsVerbKeys = deckState == DeckState.KEYS,
                        isAcross = selection.isAcross,
                        pencilOn = pencilMode,
                        reduceMotion = reduceMotion,
                        onVerb = { onVerb(it) },
                        onKeyTick = { haptics.keyTick() },
                        onAnyDown = { deckRepeat.cancel() },
                        call = callKey,
                    )
                }
                // A check vote: two keys where the letters are, or a small pair in the clue bar.
                if (!bare) VoteLayer(
                    voteKeys, keyTurn, clueBar, solveLayout, ground, avatars, render.checkVote, voteAct, render.selfUserId,
                    isBusy = rebus != null || clueListOpen || fan.isOpen || factsOpen || rosterOpen || askMenu != null, reduceMotion = reduceMotion,
                    // Whoever has voted and gone is still somebody who voted.
                    member = { id ->
                        members.firstOrNull { it.userId == id }?.copy(connected = true)
                            ?: RosterMember(id, "", wireColor = "", avatarUrl = null, isHost = false, isSpectator = false, connected = true, cursor = null)
                    },
                    announce = ::announceVote, onTurn = { deckRepeat.cancel() },
                )
            }
        }
      }
      // The completion confetti over the WHOLE room (not the grid), between the room and any chrome
      // (§1: people between): a restrained roster-colored drift riding the celebration's instant. The
      // model owns its clock (never set under Reduce Motion, nilled when the drift ends), so this
      // layer simply unmounts; it is hit-inert, so every touch still reaches the room beneath it.
      confettiStartedAt?.let { start ->
          ConfettiOverlay(
              field = confettiField,
              startedAt = start,
              modifier = Modifier.matchParentSize(),
          )
      }
      // A finished room, and one nobody has said is not, have no clue bar: what the room has to say is on paper under the
      // room's own bar.
      if (finished || bare) RoomSays(
          roomNotices, Modifier.align(Alignment.TopCenter).padding(top = with(LocalDensity.current) { roomBarHeight.toDp() }),
      )
      // After the back chevron and the count beside it, so the way out of the room never leaves.
      val waiting = LocalCrewsWaiting.current
      val lineStart = FLARE_LINE_START.dp + if (waiting == 0) 0.dp else with(LocalDensity.current) { 10.sp.toDp() * "$waiting".length }
      // The line that says someone is here (FLARE.md F11, F12): in the room bar's own frame, after its
      // back chevron, so it covers neither the board nor the keys and moves nothing. A dismiss, a
      // newer flare or the game ending clears it at once; it leaves by itself with the marks.
      val lastLine = remember(puzzle) { arrayOfNulls<FlareLineContent>(1) }
      flareLine?.let { lastLine[0] = it }
      if (shownFlare != null) AnimatedVisibility(
          visible = flareLineUp && flareLine != null,
          enter = fadeIn(tween((FlareClock.fadeIn(reduceMotion) * 1000).toInt())),
          exit = fadeOut(tween((FlareClock.fadeOut(reduceMotion) * 1000).toInt())),
          modifier = Modifier
              .align(Alignment.TopStart)
              .padding(start = lineStart, end = 8.dp)
              .fillMaxWidth()
              .height(with(LocalDensity.current) { roomBarHeight.toDp() })
              // Read after the clue slot and before the keys (F18).
              .semantics {
                  isTraversalGroup = true
                  traversalIndex = 1f
              },
      ) {
          (flareLine ?: lastLine[0])?.let { content ->
              FlareLine(
                  content = content,
                  ground = ground,
                  avatars = avatars,
                  onGo = { goToFlare() },
                  onBack = { backFromFlare() },
                  onDismiss = { shelf = shelf.dismissed() },
                  modifier = Modifier.fillMaxSize(),
              )
          }
      }
      // The line that says somebody asked (ASKING.md A14), in the same place and on its turn.
      val askedNow = asks?.line?.takeIf { it.isWhole && ongoing && shownFlare == null && boardOnScreen }?.showing
      val lastAsked = remember(puzzle) { arrayOfNulls<AskLine.Showing>(1) }
      askedNow?.let { lastAsked[0] = it }
      AnimatedVisibility(
          visible = askedNow != null,
          enter = fadeIn(tween((FlareClock.fadeIn(reduceMotion) * 1000).toInt())),
          exit = fadeOut(tween(120)),
          modifier = Modifier
              .align(Alignment.TopStart)
              .padding(start = lineStart, end = 8.dp)
              .fillMaxWidth()
              .semantics {
                  isTraversalGroup = true
                  traversalIndex = 1f
              },
      ) {
          (askedNow ?: lastAsked[0])?.let { asked ->
              val action = asks?.lineAction(selection, filled) ?: AskLine.Action.None
              AskLineView(
                  asked, action,
                  backTo = (action as? AskLine.Action.Back)?.let { FlareWords.back(flareClueAnyWay(it.to) ?: asked.clue) },
                  height = with(LocalDensity.current) { roomBarHeight.toDp() }, ground = ground, avatars = avatars,
                  onPress = { asks?.pressLine(selection, filled)?.let { target -> moveAway { InputEffect(target) } } },
                  onDismiss = { asks?.dismiss(asked.clue.named) },
              )
          }
      }
    }
}

/** Where the room draws its board, in dp of the solve area: the grid has the whole of its frame, and [fit] is the
 *  camera it stands at there until somebody moves it. */
private class BoardPlace(
    /** The grid's corner. */
    val at: Offset,
    val fit: GridCamera,
    /** As far out as it goes. */
    val least: Float,
    /** The whole board, as it is solved on. */
    val board: androidx.compose.ui.geometry.Rect,
    /** What is over the board ends here. */
    val floor: Float,
) {
    /** The board's own camera, or the whole of it where nobody has moved it. */
    fun camera(moved: GridCamera?): GridCamera = moved ?: fit

    companion object {
        fun of(frame: androidx.compose.ui.geometry.Rect, layout: SolveLayout, geometry: GridGeometry, reach: BoardReach): BoardPlace {
            val at = frame.topLeft
            val limits = BoardLimits(frame.width, frame.height, geometry.rows, geometry.cols, reach = reach)
            val fit = limits.opening
            val unit = GridModule.UNIT * fit.scale
            return BoardPlace(
                at, fit, limits.minScale,
                androidx.compose.ui.geometry.Rect(
                    at + Offset(fit.offsetX, fit.offsetY), androidx.compose.ui.geometry.Size(geometry.cols * unit, geometry.rows * unit),
                ),
                floor = layout.boardBand.bottom,
            )
        }
    }
}

/** The room's own board, on its way back from its place and there again. The layer is the board's frame. */
private fun GraphicsLayerScope.standsBack(stepping: AroundModel, place: BoardPlace, moved: GridCamera?, cols: Int) {
    val back = stepping.back
    if (!stepping.isShown || back == null) return
    val motion = stepping.motion
    val layer = AroundLayer.of(place.camera(moved), place.at, back, motion.depth.toFloat(), cols)
    transformOrigin = TransformOrigin(0f, 0f)
    scaleX = layer.scale
    scaleY = layer.scale
    translationX = layer.x * density
    translationY = layer.y * density
    alpha *= motion.opacity.toFloat()
}

/** How long "Checking" stands for marks that do not come. */
private const val PASS_WAITS_MS = 5_000L

/** The room bar's back chevron and its gap (RoomBar): the line that says someone is here starts after
 *  them, so the way out of the room never leaves. */
private const val FLARE_LINE_START: Float = 12f + 28f + 6f

/** The spectator edge (iOS SolveScreen `watchingZone`; EXPERIENCE.md Watching): the full live room,
 *  read-only, one affordance. The quiet Watching word names the seat and the Join in pill promotes it
 *  (changeRole spectator -> solver, the only server-supported transition, PROTOCOL.md §12); the words
 *  are plain (ID-5). Sits where the deck would, so the room's shape holds when the seat changes. */
@Composable
private fun WatchingZone(ground: GridGround, notices: RoomNoticeModel, onJoinIn: () -> Unit) {
    val tokens = ground.tokens
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(tokens.canvas.toColor())
            .padding(horizontal = 10.dp)
            .padding(top = 10.dp, bottom = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            Copy.room.spectator.status,
            color = tokens.number.toColor(),
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
        Says(notices.places, Place.JoinIn(notices.gameId), Modifier.fillMaxWidth()) { Surface(
            color = tokens.cell.toColor(),
            contentColor = tokens.ink.toColor(),
            shape = RoundedCornerShape(23.dp),
            modifier = Modifier
                .fillMaxWidth()
                .pointerInput(Unit) { detectTapGestures { onJoinIn() } },
        ) {
            Text(
                Copy.room.spectator.joinIn,
                color = tokens.ink.toColor(),
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(vertical = 13.dp),
            )
        } }
    }
}

/** The board's spoken state as the cursor moves: row and column from 1 at the top left, the square's
 *  letter (a rebus square's letters) or that it is empty, and the direction typing moves. */
internal fun gridCursorDescription(row: Int, column: Int, letter: String?, isAcross: Boolean): String =
    if (letter != null) {
        Copy.solve.grid.cursor(row = row, column = column, letter = letter, direction = directionCode(isAcross))
    } else {
        Copy.solve.grid.cursorEmpty(row = row, column = column, direction = directionCode(isAcross))
    }

/** A terminal room retires its key deck for everyone (iOS SolveScreen / RoomTerminal.deckRetired;
 *  #205 solved, #235 host-ended): once the render model reports completed or abandoned the deck
 *  leaves and never returns. A pure function of the render model, so the retirement lands on the
 *  first frame the model reports terminal — the welcome that carries the terminal status retires
 *  the deck with no flash, exactly as a mid-solve completion does. One predicate covers both
 *  terminal statuses (`!= ONGOING`), so the host-ended case (#235) needs no view logic beyond the
 *  solved case (#205). Mutation was already refused by the store and InputActions (INV-4); this is
 *  the rendered truth. Selection stays for browsing. */
/** What stands in the letter rows' frame: the keys for a seated player in a live room, else the line
 *  the room's state says (iOS SolveScreen's deck states). The verb row's reaction key stands in all. */
internal enum class DeckState { KEYS, WATCHING, ENDED }

internal fun deckRetired(render: RenderModel): Boolean = render.status != GameStatus.ONGOING

/** The board's rendered composite as a cell to glyph map, blocks and empty cells omitted. Reads the
 *  store's INV-10 composite (sequenced state painted with the overlay) through GameStore.renderValue. */
/** The clue running through the cursor on its axis: the one whose cell list contains the selection,
 *  on the solving axis. Null when no clue names the cell (a lone cell or a gap), which renders an
 *  empty bar and tints nothing. The bar label and the cross-reference resolution both read this one
 *  clue, so they can never disagree on which clue is active. */
private fun activeClueEntry(puzzle: ClientPuzzle, selection: GridSelection): Clue? {
    val list = if (selection.isAcross) puzzle.clues.across else puzzle.clues.down
    return list.firstOrNull { selection.cell in it.cellIndices }
}
