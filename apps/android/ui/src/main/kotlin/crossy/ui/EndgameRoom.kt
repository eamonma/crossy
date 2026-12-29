// The endgame on Android (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md): a finished room played
// back. This is the surface's one entry. It takes what the device holds (the two routes' answers, the
// grid and its clues, the roster and its colours) and draws the form that follows from it (ENDGAME.md
// section 3):
//
//   the play          both routes answered: the board, the log and the word detail
//   the stepped list  reduced motion with the keystrokes: the picks as a list with next and previous
//   the list          the keystrokes are not this person's (a later joiner): the picks on the board
//   at rest           neither route answered, or the answers are still on their way: the finished
//                     board, no play control, no notice
//
// The phone layout (ENDGAME-SURFACE.md section 6): the board stands exactly where it stood while
// solving, never moved, shrunk or covered, and the record lives in the space the keyboard left.
// Every finished room draws this, as on iOS and the web.

package crossy.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import crossy.protocol.ClientPuzzle
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.KeystrokesResponse
import crossy.protocol.PicksResponse
import crossy.protocol.RouteResult
import crossy.store.endgame.EndgameData
import crossy.store.endgame.EndgameForm
import crossy.store.endgame.GridWord
import crossy.store.endgame.LogRow
import crossy.store.endgame.BoardTouch
import crossy.store.endgame.Clock
import crossy.store.endgame.ClockNumbers
import crossy.store.endgame.HOLD_AFTER_MS
import crossy.store.endgame.PlayLog
import crossy.store.endgame.TAP_SLOP_DP
import crossy.store.endgame.boardTouch
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.clockDigits
import crossy.store.endgame.indexWords
import crossy.store.endgame.litCells
import crossy.store.endgame.logRows
import crossy.store.endgame.picksOfWord
import crossy.store.endgame.renderPicks
import crossy.store.endgame.stepRow
import crossy.store.endgame.wordKey
import crossy.store.endgame.wordUnderLine
import crossy.store.endgame.wordsInOrder
import crossy.store.endgame.OpeningSlot
import crossy.store.endgame.RoomOpening
import crossy.store.endgame.Reveal
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import crossy.ui.copy.Copy
import crossy.ui.personalities.PersonalitiesRoom
import crossy.ui.personalities.PersonalitiesStaging
import crossy.ui.personalities.PersonalitiesView
import crossy.ui.personalities.PersonalityLight
import crossy.ui.personalities.PersonalityPlace
import crossy.ui.personalities.PersonalityPress
import crossy.ui.personalities.PersonalityScroll
import crossy.ui.personalities.PersonalityTarget
import crossy.ui.personalities.PersonalityWordsSet
import crossy.ui.personalities.rememberPersonalityPress
import kotlin.math.min

/** The two reads, closed over by the composition root (the AAD-2 split: :ui never sees the REST
 *  client). */
class EndgameHost(
    val keystrokes: suspend () -> RouteResult<KeystrokesResponse>,
    /** The picks, and the room's titles when it has them. */
    val picks: suspend () -> RouteResult<PicksResponse>,
    // How the room was opened (Watch replay plays from the top), taken once by the play.
    val opening: OpeningSlot = OpeningSlot(RoomOpening.ROOM),
    /** Where the play's chosen speed is remembered on the device (section 2.6). */
    val speedMemory: EndgameSpeedMemory = EndgameSpeedMemory.NONE,
) {
    companion object {
        /** No game behind the room (previews, the demo room): both answers absent, so a finished room
         *  stands at rest. */
        val NONE = EndgameHost(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })
    }
}

/** The room's shared replay for the phone remote (PROTOCOL.md §9a): who this member is, the store's
 *  playback frames and where the room stands now, the wire's send, and members' names. */
class EndgameRemote(
    val me: String,
    val frames: kotlinx.coroutines.flow.Flow<crossy.store.PartyFrame>,
    val now: () -> crossy.store.PartyFrame.Snapshot,
    val send: (crossy.protocol.MovePlaybackMessage) -> Unit,
    val nameOf: (String) -> String?,
)

internal val EndgameActionsHeight = 56.dp

/** The strip under the board, the play's controls until they are measured, and the least of the stepped
 *  list an offer at the foot leaves. */
private val STRIP = 48.dp
private val PLAY_HEAD = 58.dp
private val LIST_LEAST = 120.dp

/** Where the board and the bay go in the space below the room's bar: the board where Home Row's solve
 *  screen stood it (SolveLayout.boardFrame over the same space and text size), so a live finish
 *  hands the board over without a jump, the whole grid fitted where the solve board would pan; the
 *  bay from just under the board to the top of the actions. */
internal data class EndgameFrame(val boardX: Dp, val boardY: Dp, val boardW: Dp, val boardH: Dp, val bayY: Dp, val bayH: Dp) {
    companion object {
        fun of(width: Dp, height: Dp, cols: Int, rows: Int, textSize: SlotTextSize = SlotTextSize.LARGE): EndgameFrame {
            val layout = SolveLayout.make(width.value, height.value, SolveSafeArea(0f, 0f), textSize)
            val board = layout.boardFrame(rows, cols, minimumCell = 0f)
            val bayY = (board.bottom + 8f).dp
            return EndgameFrame(
                board.left.dp, board.top.dp, board.width.dp, board.height.dp,
                bayY, (height - EndgameActionsHeight - bayY).coerceAtLeast(0.dp),
            )
        }
    }
}

/**
 * The endgame for a finished room. [letters] is the finished board as the game view holds it, for the
 * forms without keystrokes. [settled] is false while a live finish's bloom still plays: then the
 * board is [bloomBoard] (the solve's grid and its mosaic) and the bay is empty, and the log appears, at
 * rest, once it settles. Nothing opens over the board.
 */
@Composable
fun EndgameRoom(
    puzzle: ClientPuzzle,
    data: EndgameData,
    roster: List<EndgamePerson>,
    letters: Map<Int, String>,
    ground: GridGround,
    reduceMotion: Boolean,
    modifier: Modifier = Modifier,
    settled: Boolean = true,
    onStepTick: () -> Unit = {},
    bloomBoard: @Composable (Modifier) -> Unit = {},
    onShareCard: (() -> Unit)? = null,
    reactionEmojis: List<String> = ReactionPolicy.defaultSet,
    onReact: ((String, Int?) -> Unit)? = null,
    boardOverlay: @Composable BoxScope.() -> Unit = {},
    onReplayFinish: (Int) -> Unit = {},
    opening: OpeningSlot? = null,
    remote: EndgameRemote? = null,
    titles: TitlesStaging? = null,
    /** Who put each square right first, by the analysis; null until it has come. The finished board of
     *  somebody without the keystrokes wears these people's colours. */
    owners: Map<Int, String>? = null,
    /** The finish's titles ceremony holds the room, or lets it go: the room's own bar follows. */
    onCeremony: (Boolean) -> Unit = {},
    /** The finish is still giving its titles, or has not come to them; false once they are over. */
    onTitles: (Boolean) -> Unit = {},
    /** What stands over the actions at the foot, with the bay laid out in what it leaves. */
    foot: @Composable () -> Unit = {},
    /** What everyone was like (design/post-game/PERSONALITIES.md); null while the picks are on their way. */
    personalities: PersonalitiesStaging? = null,
    // Where the chosen speed is remembered on the device (section 2.6).
    speedMemory: EndgameSpeedMemory = EndgameSpeedMemory.NONE,
) {
    var follower by remember(puzzle) { mutableStateOf<RoomFollower?>(null) }
    // The speed control's choice (section 2.6): the device's remembered step, 1x until changed. The
    // head's control and the TV menu both choose it; the play takes it up at once.
    var chosenSpeed by remember(speedMemory) { mutableStateOf(EndgameSpeed.stored(speedMemory)) }
    val chooseSpeed: (Double) -> Unit = { speed ->
        chosenSpeed = speed
        EndgameSpeed.store(speed, speedMemory)
    }
    val geometry = remember(puzzle) { GridGeometry.from(puzzle) }
    val words = remember(puzzle) {
        indexWords(
            puzzle.clues.across.map { GridWord(ClueRef(it.number, Direction.ACROSS), it.cellIndices, it.text) },
            puzzle.clues.down.map { GridWord(ClueRef(it.number, Direction.DOWN), it.cellIndices, it.text) },
        )
    }
    val people = remember(roster, ground) { EndgamePeople(roster, ground) }
    // Names alone decide the sentences, so a theme change repaints and rebuilds nothing.
    val names = remember(roster) { EndgamePeople(roster, ground) }
    val wirePicks = when (data) {
        is EndgameData.Play -> data.picks
        is EndgameData.List -> data.picks
        else -> emptyList()
    }
    val picks = remember(wirePicks, names) { renderPicks(wirePicks, names::nameOf, EndgameSentenceCatalog) }
    val play = data as? EndgameData.Play
    val log = remember(play?.keystrokes) { play?.keystrokes?.let { PlayLog(it) } }
    val rows = remember(log, picks, words) {
        if (log == null || play == null) emptyList() else logRows(log, play.keystrokes.rows, picks, words)
    }
    // Each row's position: the one the play's clock gives it, so the list and the play agree about
    // every board.
    val positions = remember(rows, log) { log?.let { Clock.positions(rows, it) } }
    val dots = remember(picks) { picks.flatMap { it.pick.cells }.toSet() }
    val form = EndgameForm.of(data, reduceMotion)
    var cluesOpen by remember(puzzle) { mutableStateOf(false) }
    var clueRequest by remember(puzzle) { mutableStateOf<GridWord?>(null) }
    var openClue by remember(puzzle) { mutableStateOf<ClueRef?>(null) }
    var reactionCell by remember(puzzle) { mutableStateOf<Int?>(null) }
    // The titles (ENDGAME.md section 5.9): the finish's ceremony over the settled board, then kept
    // glazed on it.
    val members = remember(roster) { roster.map { it.userId } }
    val kilnBoard = remember(geometry) { crossy.store.endgame.Kiln.Board(geometry.cols, geometry.rows, geometry.blocks) }
    val reveal = rememberTitlesReveal(titles, members, settled, kilnBoard)
    val ceremony = rememberUpdatedState(onCeremony)
    LaunchedEffect(reveal.holding) { ceremony.value(reveal.holding) }
    val titlesRun = !settled || data == EndgameData.Loading || !reveal.over
    val tellTitles = rememberUpdatedState(onTitles)
    LaunchedEffect(titlesRun) { tellTitles.value(titlesRun) }
    val restGlaze = if (reveal.over) reveal.rest else RestScene.NONE
    // Whose each square is, for the closing wave's glaze: the log's first right letters, else the
    // analysis's owners.
    val ownerOf = remember(log, owners) { { cell: Int -> log?.ownerOf(cell) ?: owners?.get(cell) } }
    // What everyone was like, once the ceremony is over on this phone, or on the TV and this phone's own board
    // has fired: nothing says who while either runs.
    val told = remember(personalities) { personalities?.told() }
    var press by remember(puzzle) { mutableStateOf(PersonalityPress()) }
    val said = told?.takeIf { !titlesRun && reveal.moment == null }?.let { PersonalitiesRoom(it, press, personalities?.live == true) { next -> press = next } }
    // Whose each square is, whole, for a person's light.
    val placed = remember(log, owners, geometry) {
        if (log == null) owners.orEmpty() else (0 until geometry.cols * geometry.rows).mapNotNull { c -> log.ownerOf(c)?.let { c to it } }.toMap()
    }
    // The quiet phone's page shows no one's colour until its reveal is over (ENDGAME.md rulings 50
    // and 52): the log under the board draws everyone in the neutral. The board under the reveal's
    // own plain board keeps them, so they fade back in at rest as before; the reveal keeps them too.
    val plainPeople = remember(people) { people.plain() }
    val bayPeople = if (Reveal.plainPage(reveal.scene, reveal.over)) plainPeople else people

    BoxWithConstraints(modifier.fillMaxSize()) {
        val textSize = SlotTextSize.fromFontScale(LocalDensity.current.fontScale)
        val frame = EndgameFrame.of(maxWidth, maxHeight, geometry.cols, geometry.rows, textSize)
        val boardModifier = Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH)
        // The bay arrives with a short fade once the board has settled.
        val arrive = remember { Animatable(if (reduceMotion) 1f else 0f) }
        LaunchedEffect(settled) { if (settled) arrive.animateTo(1f, tween(240)) }
        // The Marquee's names, stacked in the bay's top, take more of it than the head: the log gives way.
        var marqueeClear by remember { mutableStateOf(0.dp) }
        var marqueeInBay by remember { mutableStateOf(false) }
        var footHeight by remember { mutableStateOf(0.dp) }
        // The sentence shares the bay with the play's controls, the credits and what stands at the foot.
        val hasCredits = settled && reveal.said.isNotEmpty() && !reveal.showing && reveal.moment == null
        val isPlay = form == EndgameForm.PLAY && log != null
        var headHeight by remember { mutableStateOf(PLAY_HEAD) }
        val measurer = rememberTextMeasurer()
        val density = LocalDensity.current
        val least = remember(told, people, ground, maxWidth, density) {
            with(density) { told?.let { PersonalityWordsSet.least(it, people, ground, (maxWidth - 40.dp).roundToPx(), measurer, density).toDp() } }
        }
        val wordsPlace = least?.let {
            PersonalityPlace.of(
                bay = (frame.bayH - footHeight).value, strip = STRIP.value + if (hasCredits) marqueeClear.value else 0f, head = headHeight.value,
                least = it.value, credits = hasCredits && marqueeInBay, offer = footHeight > 0.dp,
            )
        }
        val footMost = when {
            least == null -> frame.bayH
            isPlay -> frame.bayH - headHeight - least
            else -> frame.bayH - LIST_LEAST
        }.coerceIn(minOf(PersonalityPlace.OFFER_LEAST.dp, frame.bayH), frame.bayH)
        // On a page too short for both the credits step aside, and come back with the offer closed.
        val marqueeUp = hasCredits && !(isPlay && said != null && marqueeInBay && wordsPlace?.overControls == true)
        val bayModifier = Modifier
            .offset(y = frame.bayY)
            .fillMaxWidth()
            .height((frame.bayH - footHeight).coerceAtLeast(0.dp))
            .graphicsLayer { alpha = arrive.value }
            .padding(top = if (marqueeUp) marqueeClear else 0.dp)

        if (!settled) {
            bloomBoard(boardModifier)
        } else if (isPlay && log != null) {
            PlayForm(
                geometry, ground, log, rows, picks, words, people, dots, boardModifier, bayModifier, onStepTick,
                clueRequest = clueRequest,
                onClueHandled = { clueRequest = null },
                onOpenClueChanged = { openClue = it },
                onReactionCellChanged = { reactionCell = it },
                onReplayFinish = onReplayFinish,
                opening = opening,
                remote = remote,
                onFollower = { follower = it },
                letters = letters,
                restGlaze = restGlaze,
                chosenSpeed = chosenSpeed,
                onChooseSpeed = chooseSpeed,
                bayPeople = bayPeople,
                said = said,
                wordsPlace = wordsPlace,
                placed = placed,
                onHeadHeight = { headHeight = it },
            )
        } else {
            ListForm(
                geometry, ground, log, rows, positions, picks, words,
                people, dots, letters, boardModifier, bayModifier, onStepTick,
                showMoments = form == EndgameForm.STEPPED_LIST || form == EndgameForm.LIST,
                clueRequest = clueRequest,
                onClueHandled = { clueRequest = null },
                onOpenClueChanged = { openClue = it },
                onReactionCellChanged = { reactionCell = it },
                restGlaze = restGlaze,
                reduceMotion = reduceMotion,
                bayPeople = bayPeople,
                owners = if (form == EndgameForm.LIST) owners.orEmpty() else emptyMap(),
                said = said,
                placed = placed,
            )
        }
        Box(boardModifier, content = boardOverlay)
        // Over the bar while the log has the bay; a word's own view says Show on TV or Close itself.
        follower?.takeIf { openClue == null }?.let { f ->
            RemoteLine(
                f, ground,
                onOpenShown = { shown -> clueRequest = words[wordKey(ClueRef(shown.word.num, if (shown.word.dir == crossy.party.WordDirection.Across) Direction.ACROSS else Direction.DOWN))] },
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = EndgameActionsHeight + footHeight + 2.dp),
            )
        }
        // Never over the board: what does not fit in the bay scrolls in itself. An open word needs the bay.
        Box(
            Modifier.align(Alignment.BottomCenter).padding(bottom = EndgameActionsHeight).heightIn(max = footMost)
                .onSizeChanged { footHeight = with(density) { it.height.toDp() } },
        ) { if (openClue == null) foot() }
        EndgameActions(
            ground = ground,
            onOpenClues = { cluesOpen = true },
            onShareCard = onShareCard,
            hasReactions = onReact != null,
            modifier = Modifier.align(Alignment.BottomCenter),
            remote = follower?.takeIf { it.face != RemoteFace.HIDDEN },
            // The TV menu holds the speed where the play runs (iOS RoomTVSlot); nothing plays in a list.
            speed = chosenSpeed.takeIf { form == EndgameForm.PLAY && log != null },
            onChooseSpeed = chooseSpeed,
        )
        if (onReact != null) {
            ReactionFan(
                onPick = { emoji -> onReact(emoji, reactionCell) },
                ground = ground,
                emojis = reactionEmojis,
                reduceMotion = reduceMotion,
                solidCapsule = true,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = 4.dp),
            )
        }
        // The Marquee: the room's titles as credits in its head, once the reveal is not playing.
        if (marqueeUp) {
            EndgameMarquee(reveal, people, ground, frame, Modifier.fillMaxWidth()) { clear, inBay ->
                marqueeClear = clear
                marqueeInBay = inBay
            }
        }
        if (settled) {
            TitlesRevealLayer(
                reveal, frame, maxWidth, geometry, ground, people, letters, reduceMotion,
                owners = ownerOf,
            )
        }
    }
    if (cluesOpen) {
        EndgameClueSheet(puzzle, openClue, ground, onDismiss = { cluesOpen = false }) {
            clueRequest = words[wordKey(it)]
            cluesOpen = false
        }
    }
}

@Composable
private fun PlayForm(
    geometry: GridGeometry,
    ground: GridGround,
    log: PlayLog,
    rows: List<LogRow>,
    picks: List<RenderedPick>,
    words: Map<String, GridWord>,
    people: EndgamePeople,
    dots: Set<Int>,
    boardModifier: Modifier,
    bayModifier: Modifier,
    onStepTick: () -> Unit,
    clueRequest: GridWord?,
    onClueHandled: () -> Unit,
    onOpenClueChanged: (ClueRef?) -> Unit,
    onReactionCellChanged: (Int?) -> Unit,
    onReplayFinish: (Int) -> Unit,
    opening: OpeningSlot?,
    remote: EndgameRemote?,
    onFollower: (RoomFollower?) -> Unit,
    letters: Map<Int, String>,
    restGlaze: RestScene,
    chosenSpeed: Double,
    onChooseSpeed: (Double) -> Unit,
    /** The people the bay draws: plain on a quiet phone mid-reveal (ENDGAME.md ruling 52). */
    bayPeople: EndgamePeople = people,
    /** What everyone was like, where it stands, and whose each square is for the light. */
    said: PersonalitiesRoom? = null,
    wordsPlace: PersonalityPlace? = null,
    placed: Map<Int, String> = emptyMap(),
    onHeadHeight: (Dp) -> Unit = {},
) {
    val stage = remember(log) { StageState(log) }
    val density = androidx.compose.ui.platform.LocalDensity.current
    val runUp = with(density) { PlayFeel.RUN_UP_DP.dp.toPx().toDouble() }
    // A roster landing or changing builds the rows again; the new controller takes up where the old
    // one stood, so a play under way goes on with its captions (ruling 2026-12-13).
    val last = remember { arrayOfNulls<PlayController>(1) }
    val replayFinish = rememberUpdatedState(onReplayFinish)
    val controller = remember(log, rows) {
        PlayController(log, rows, stage, ClockNumbers.ANDROID, runUp, arrival = opening, speed = chosenSpeed) { replayFinish.value(it) }
    }
    // A choice from the head or the TV menu reaches the play at once, from where it stands.
    LaunchedEffect(controller, chosenSpeed) { controller.choose(chosenSpeed) }
    SideEffect {
        val old = last[0]
        if (old !== controller) {
            if (old != null) controller.takeOver(old)
            last[0] = controller
        }
    }
    LaunchedEffect(controller, clueRequest) {
        clueRequest?.let {
            controller.openClue(it)
            onClueHandled()
        }
    }
    val detail = controller.detail
    LaunchedEffect(detail) { onOpenClueChanged(detail?.clue) }
    val target by remember(controller) {
        derivedStateOf {
            val cells = controller.detail?.cells ?: stage.lit.sorted().ifEmpty {
                (controller.frame.ink downTo 0).firstNotNullOfOrNull { row ->
                    litCells(rows.getOrNull(row)).takeIf { it.isNotEmpty() }
                }.orEmpty()
            }
            cells.getOrNull(cells.size / 2)
        }
    }
    SideEffect { onReactionCellChanged(target) }
    // With a TV in the room, the play is the room's remote (RoomFollower over the follow fold).
    val scope = rememberCoroutineScope()
    val view = androidx.compose.ui.platform.LocalView.current
    val follower = remember(controller, remote) {
        remote?.let { r ->
            RoomFollower(
                me = r.me,
                fp = crossy.store.endgame.sharedRows(rows).fingerprint,
                kinds = RoomFollower.kinds(rows),
                handle = controller.handle.asRemote(),
                send = r.send,
                // The play form never shows under Reduce Motion (the stepped list does), so this
                // follower glides and plays.
                reduceMotion = false,
                nameOf = r.nameOf,
                times = rows.map { it.t },
                clueName = { w -> Copy.solve.clueName(number = w.num, direction = if (w.dir == crossy.party.WordDirection.Across) "across" else "down") },
                schedule = { ms, block -> scope.launch { kotlinx.coroutines.delay(ms); block() } },
                say = { line -> @Suppress("DEPRECATION") view.announceForAccessibility(line) },
            )
        }
    }
    val rests = controller.atFinish && detail == null && follower?.quiet != true
    val light = said?.takeIf { rests }?.light(placed, people)
    EndgameBoard(
        geometry, ground, log, stage, people,
        boardModifier.pointerInput(controller) {
            // One rule, play running or not (ENDGAME-SURFACE.md section 2.4): a clear tap opens the
            // word under it; a still touch from HOLD_AFTER during play is a hold, twice the speed
            // until it lifts; anything else does nothing.
            awaitEachGesture {
                val down = awaitFirstDown()
                var moved = 0f
                var lift: PointerInputChange? = null
                var gone = false
                // Follow the touch until it lifts or leaves; false once it has.
                suspend fun androidx.compose.ui.input.pointer.AwaitPointerEventScope.next(): Boolean {
                    val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id }
                    if (change == null) {
                        gone = true
                        return false
                    }
                    moved = maxOf(moved, (change.position - down.position).getDistance())
                    if (!change.pressed) lift = change
                    return change.pressed
                }
                // Until HOLD_AFTER the touch may still be a tap.
                val early = withTimeoutOrNull(HOLD_AFTER_MS) {
                    while (next()) Unit
                    true
                }
                var boosted = false
                if (early == null && boardTouch(moved.toDp().value.toDouble(), HOLD_AFTER_MS, controller.playing) == BoardTouch.HOLD) {
                    controller.boost(true)
                    boosted = true
                }
                while (lift == null && !gone && next()) {
                    // A hold that travels is a drag, and ends.
                    if (boosted && moved.toDp().value >= TAP_SLOP_DP) {
                        controller.boost(false)
                        boosted = false
                    }
                }
                if (boosted) {
                    controller.boost(false)
                    return@awaitEachGesture
                }
                val up = lift ?: return@awaitEachGesture
                val touch = boardTouch(moved.toDp().value.toDouble(), up.uptimeMillis - down.uptimeMillis, controller.playing)
                if (touch == BoardTouch.OPEN_WORD) {
                    stageCellAt(geometry, size.width.toFloat(), up.position.x, up.position.y)?.let { controller.openAt(it) }
                }
            }
        },
        dots = dots,
        description = controller.boardLabel,
        light = light,
    )
    RestGlazeOver(restGlaze, stage, log, geometry, ground, letters, people, boardModifier, animate = true, light = light)
    DisposableEffect(follower) {
        onFollower(follower)
        onDispose { follower?.stop() }
    }
    LaunchedEffect(follower) {
        val f = follower ?: return@LaunchedEffect
        val r = remote ?: return@LaunchedEffect
        f.heard(r.now())
        r.frames.collect { f.heard(it) }
    }
    PlayBay(controller, picks, words, bayPeople, ground, geometry.playableCellCount, onStepTick, bayModifier, follower, onChooseSpeed, said, wordsPlace, onHeadHeight)
}

/** The remote's one line over the bar (iOS RoomRemote): who is showing which word, a tap opening it
 *  on this phone; who just moved the replay, for a beat; or, stepped out of the room's replay, Back
 *  to the room and Play from here for everyone. Nothing while the phone simply follows. */
@Composable
internal fun RemoteLine(f: RoomFollower, ground: GridGround, onOpenShown: (RoomShownWord) -> Unit, modifier: Modifier) {
    val ink = ground.tokens.ink.toColor()
    val paper = ground.tokens.cell.toColor()
    val capsule = Modifier
        .clip(androidx.compose.foundation.shape.CircleShape)
        .background(paper)
        .border(1.dp, ground.tokens.gridLine.toColor(), androidx.compose.foundation.shape.CircleShape)
    val shown = f.shown
    val mover = f.mover
    when {
        f.out -> WaysBack(
            listOf(
                WayBack(Copy.endgame.remote.back, f.roomTime?.let { Copy.endgame.remote.tvAt(time = it) }.orEmpty(), Copy.endgame.remote.back, f::back),
                WayBack(Copy.endgame.remote.playHere, Copy.endgame.remote.forEveryone, Copy.endgame.remote.playHereSpoken, f::playFromHere),
            ),
            ground, capsule, modifier,
        )
        // The room plays rows this phone does not have, so there is nothing to go back to.
        f.face == RemoteFace.OUT_OF_DATE -> WaysBack(
            listOf(WayBack(Copy.endgame.remote.playHereSpoken, Copy.endgame.remote.outOfDate, Copy.endgame.remote.playHereSpoken, f::playFromHere)),
            ground, capsule, modifier,
        )
        shown != null -> Text(
            shown.line,
            color = ink,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = modifier
                .then(capsule)
                .clickable(onClickLabel = Copy.endgame.remote.openShown, role = androidx.compose.ui.semantics.Role.Button) { onOpenShown(shown) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
        )
        mover != null -> Text(
            mover.line,
            color = ink,
            fontSize = 14.sp,
            modifier = modifier.then(capsule).padding(horizontal = 16.dp, vertical = 10.dp),
        )
        else -> Unit
    }
}

/** One way back to the room's replay: what it does, and a quiet line under it. */
private class WayBack(val title: String, val line: String, val spoken: String, val go: () -> Unit)

/** The ways back side by side in one capsule, their words as large as fit. */
@Composable
private fun WaysBack(ways: List<WayBack>, ground: GridGround, capsule: Modifier, modifier: Modifier) {
    val ink = ground.tokens.ink.toColor()
    BoxWithConstraints(modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
        val room = maxWidth / ways.size - 28.dp
        val title = fittedStyle(ways.map { it.title }, TextStyle(fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold), room, List<Int>::max)
        val line = fittedStyle(ways.map { it.line }, EndgameType.small.copy(lineHeight = 16.sp), room, List<Int>::max)
        Row(capsule.height(IntrinsicSize.Min), verticalAlignment = Alignment.CenterVertically) {
            ways.forEachIndexed { i, way ->
                if (i > 0) Box(Modifier.width(1.dp).fillMaxHeight().padding(vertical = 10.dp).background(ground.tokens.gridLine.toColor()))
                Column(
                    Modifier
                        .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = way.go)
                        .semantics(mergeDescendants = true) {
                            contentDescription = way.spoken
                            // What the spoken name says already is not said again.
                            if (way.line.isNotEmpty() && !way.spoken.endsWith(way.line)) stateDescription = way.line
                        }
                        .heightIn(min = 48.dp)
                        .padding(horizontal = 13.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(way.title, color = ink, style = title, maxLines = 1, softWrap = false)
                    if (way.line.isNotEmpty()) Text(way.line, color = ground.tokens.number.toColor(), style = line, maxLines = 1, softWrap = false)
                }
            }
        }
    }
}

/** Wait for the press to end: the release (null if cancelled) and the farthest the finger went. */
private suspend fun androidx.compose.ui.input.pointer.AwaitPointerEventScope.awaitRelease(
    down: PointerInputChange,
): Pair<PointerInputChange?, Float> {
    var moved = 0f
    while (true) {
        val event = awaitPointerEvent()
        val change = event.changes.firstOrNull { it.id == down.id } ?: return null to moved
        moved = maxOf(moved, (change.position - down.position).getDistance())
        if (!change.pressed) return change to moved
    }
}

@Composable
private fun ListForm(
    geometry: GridGeometry,
    ground: GridGround,
    log: PlayLog?,
    rows: List<LogRow>,
    positions: DoubleArray?,
    picks: List<RenderedPick>,
    words: Map<String, GridWord>,
    people: EndgamePeople,
    dots: Set<Int>,
    letters: Map<Int, String>,
    boardModifier: Modifier,
    bayModifier: Modifier,
    onStepTick: () -> Unit,
    showMoments: Boolean,
    clueRequest: GridWord?,
    onClueHandled: () -> Unit,
    onOpenClueChanged: (ClueRef?) -> Unit,
    onReactionCellChanged: (Int?) -> Unit,
    restGlaze: RestScene,
    reduceMotion: Boolean,
    /** The people the bay draws: plain on a quiet phone mid-reveal (ENDGAME.md ruling 52). */
    bayPeople: EndgamePeople = people,
    /** Who put each square right first, for somebody without the keystrokes. */
    owners: Map<Int, String> = emptyMap(),
    /** What everyone was like, and whose each square is for the light. */
    said: PersonalitiesRoom? = null,
    placed: Map<Int, String> = emptyMap(),
) {
    val stage = remember(log) { StageState(log) }
    val announce = rememberAnnouncer()
    // With a log, the moments are its pick rows and end row, and a moment's position is the one the
    // play's clock gives that row, so the list and the play agree about every board. Without one, they
    // are the picks as sent and the finished board.
    val moments = remember(log, rows, picks) {
        if (log != null) {
            rows.mapIndexedNotNull { i, row ->
                when (row) {
                    is LogRow.Pick -> Moment(i, row.t, row.pick)
                    is LogRow.End -> Moment(i, row.t, null)
                    is LogRow.Word -> null
                }
            }
        } else {
            picks.mapIndexed { i, p -> Moment(i, p.pick.atSeconds, p) } +
                Moment(picks.size, picks.lastOrNull()?.pick?.atSeconds ?: 0.0, null)
        }
    }
    val openable = remember(rows) { wordsInOrder(rows) }
    var current by remember(moments) { mutableIntStateOf(moments.last().row) }
    var detail by remember { mutableStateOf<RowWord?>(null) }
    var lastCell by remember { mutableStateOf<Int?>(null) }
    var label by remember { mutableStateOf(Copy.solve.grid.name(cols = geometry.cols, rows = geometry.rows)) }

    fun draw(moment: Moment) {
        if (log != null && positions != null) {
            val at = positions.getOrElse(moment.row) { log.count.toDouble() }
            // A short cross-fade, never a sweep.
            stage.show(at, StageMotion.FADE)
            stage.light(litCells(rows.getOrNull(moment.row)))
            label = Copy.endgame.board.moment(
                time = clockDigits(log.toSeconds(at)),
                placed = log.placedAt(log.indexAt(at)),
                total = geometry.playableCellCount,
            )
        } else {
            // Without the keystrokes the board does not change; the pick's squares light.
            stage.light(moment.pick?.pick?.cells ?: emptyList())
        }
        stage.atRest = moment.pick == null
    }

    fun choose(moment: Moment, aloud: Boolean) {
        current = moment.row
        if (detail != null) {
            detail = null
            stage.clearOverride()
        }
        draw(moment)
        if (aloud) announce(spokenMoment(moment.seconds, moment.pick))
    }

    LaunchedEffect(moments) {
        if (detail == null) moments.firstOrNull { it.row == current }?.let { draw(it) }
    }
    LaunchedEffect(clueRequest) {
        clueRequest?.let {
            detail = openable.firstOrNull { word -> word.clue == it.clue } ?: RowWord(it.clue, it.cells, emptyList())
            lastCell = null
            onClueHandled()
        }
    }
    val openClue = detail?.clue
    LaunchedEffect(openClue) { onOpenClueChanged(openClue) }
    val target = detail?.cells ?: stage.lit.sorted()
    SideEffect { onReactionCellChanged(target.getOrNull(target.size / 2)) }
    LaunchedEffect(detail) {
        if (log == null) detail?.let { stage.light(it.cells, heavy = true) }
    }

    fun closeDetail() {
        detail = null
        lastCell = null
        stage.clearOverride()
        moments.firstOrNull { it.row == current }?.let { draw(it) }
    }

    // One person's squares, on the finished board; a moment chosen or a word takes them off it.
    val rests = current == moments.last().row && detail == null
    val light = said?.takeIf { rests }?.light(placed, people)
    val stood = remember { booleanArrayOf(false) }
    LaunchedEffect(rests) {
        if (stood[0] && !rests) said?.release()
        stood[0] = rests
    }
    val wordsScroll = remember { PersonalityScroll() }
    val pressWords = rememberPersonalityPress(said, wordsScroll)
    EndgameBoard(
        geometry, ground, log, stage, people,
        if (log == null) boardModifier else boardModifier.pointerInput(log) {
            awaitEachGesture {
                val down = awaitFirstDown()
                val (up, _) = awaitRelease(down)
                up ?: return@awaitEachGesture
                val cell = stageCellAt(geometry, size.width.toFloat(), up.position.x, up.position.y) ?: return@awaitEachGesture
                // In the list the chosen moment is the line (ENDGAME-SURFACE.md section 2.7).
                val open = detail
                val line = if (open == null) rows.getOrNull(current) else null
                detail = boardWord(cell, openable, line, open?.clue, lastCell) ?: return@awaitEachGesture
                lastCell = cell
            }
        },
        letters = if (log == null) letters else emptyMap(),
        owners = owners,
        dots = dots,
        description = label,
        light = light,
    )
    RestGlazeOver(restGlaze, stage, log, geometry, ground, letters, people, boardModifier, animate = !reduceMotion, light = light)
    BoxWithConstraints(bayModifier) {
        val wordsWidth = maxWidth - 40.dp
        val open = detail
        if (open == null) {
            if (showMoments) MomentsBay(
                moments = moments,
                current = current,
                people = bayPeople,
                ground = ground,
                steps = log != null,
                onChoose = { choose(it, aloud = false) },
                wordForMoment = { moment -> if (log != null) wordUnderLine(rows, moment.row, openable) else null },
                onOpenWord = { word ->
                    lastCell = null
                    detail = word
                },
                onStep = { direction ->
                    val next = if (log != null) {
                        moments.firstOrNull { it.row == stepRow(rows, current, direction) }
                    } else {
                        val at = moments.indexOfFirst { it.row == current }
                        moments[(at + direction + moments.size) % moments.size]
                    }
                    next?.let {
                        choose(it, aloud = true)
                        onStepTick()
                    }
                },
                foot = if (log == null) Copy.endgame.moments.replayKept else null,
                head = said?.let { said ->
                    {
                        PersonalitiesView(
                            said, bayPeople, ground, wordsWidth, tall = null, wordsScroll, enabled = true,
                            onPress = { target ->
                                // A person's squares are the finished board's.
                                if (target is PersonalityTarget.Person && current != moments.last().row) choose(moments.last(), aloud = false)
                                pressWords(target)
                            },
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                        )
                    }
                },
                modifier = Modifier.fillMaxSize(),
            )
        } else if (log != null) {
            WordDetail(
                word = open,
                clueText = words[wordKey(open.clue)]?.text.orEmpty(),
                log = log,
                stage = stage,
                people = bayPeople,
                picks = picksOfWord(picks, words[wordKey(open.clue)] ?: GridWord(open.clue, open.cells)),
                ground = ground,
                sweep = false,
                backLabel = Copy.endgame.moments.name,
                onClose = ::closeDetail,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            words[wordKey(open.clue)]?.let { FinishedClueDetail(it, ground, ::closeDetail) }
        }
    }
}

/** The earned squares, glazed, and the animals, while the board shows the finished grid: not while
 *  play or a step stands earlier in the log, and not under an open word. */
@Composable
private fun RestGlazeOver(
    rest: RestScene,
    stage: StageState,
    log: PlayLog?,
    geometry: GridGeometry,
    ground: GridGround,
    letters: Map<Int, String>,
    people: EndgamePeople,
    boardModifier: Modifier,
    animate: Boolean,
    light: PersonalityLight?,
) {
    if (rest.empty) return
    val finished = stage.override == null && !stage.strong && (log == null || stage.pos >= log.count - 1e-9)
    val shown by androidx.compose.animation.core.animateFloatAsState(if (finished) 1f else 0f, tween(if (animate) 200 else 0))
    // While one person is lit the other tiles step away with their squares, one person's fading into another's
    // as the board under them does. The animals stay.
    Crossfade(light, boardModifier.graphicsLayer { alpha = shown }, tween(PersonalityLight.FADE_MS), label = "") { lit ->
        RestKiln(remember(rest, lit) { RestScene(PersonalityLight.glazes(rest.tiles, lit), emptyList()) }, geometry, ground, people, letters, Modifier.fillMaxSize())
    }
    RestKiln(remember(rest) { RestScene(emptyList(), rest.animals) }, geometry, ground, people, letters, boardModifier.graphicsLayer { alpha = shown })
}
