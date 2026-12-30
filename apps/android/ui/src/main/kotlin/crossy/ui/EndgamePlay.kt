// The play (design/post-game/ENDGAME-SURFACE.md sections 2 and 7.1): the board, a log, and the
// strip under the board where a moment is told. Pressing play runs the board on the Metronome clock,
// one keystroke rate a play; the log's rows arrive under the line like a chat feed, and a pick's
// sentence is set in the strip, one at a time.
//
// [PlayController] is the Compose side of [crossy.store.endgame.Player], which holds the one
// position: every frame asks it once (`frame`) and paints the log, the board, the lit squares and the
// captions from that one answer. A finger on the log, a glide and rest read the board off the log by
// the player's own scrub. What is lit is the caption row's squares during play, and the row on the
// line at rest.
//
// The person's gestures reach the player through its own hand (`pressToggle`, `pressStep`, `browse`,
// the drag, `openPeek` and `closePeek`), each reporting one touch. Code that drives the play uses
// [PlayController.handle], which reports none.

package crossy.ui

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.semantics.ScrollAxisRange
import androidx.compose.ui.semantics.verticalScrollAxisRange
import androidx.compose.foundation.overscroll
import androidx.compose.foundation.rememberOverscrollEffect
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.ui.draw.drawBehind
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.rememberSplineBasedDecay
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.crosstopher.replayArrivedAtFinish
import crossy.store.endgame.CaptionRoom
import crossy.store.endgame.CaptionUp
import crossy.store.endgame.ClockNumbers
import crossy.store.endgame.DrawnRow
import crossy.store.endgame.EndgameKey
import crossy.store.endgame.GridWord
import crossy.store.endgame.KeyCommand
import crossy.store.endgame.LogRect
import crossy.store.endgame.LogRow
import crossy.store.endgame.LogTarget
import crossy.store.endgame.OpeningSlot
import crossy.protocol.Direction
import crossy.store.endgame.arrive
import crossy.store.endgame.PlayLog
import crossy.store.endgame.Player
import crossy.store.endgame.PlayerHandle
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.TAP_MS
import crossy.store.endgame.clockDigits
import crossy.store.endgame.isLogTap
import crossy.store.endgame.keyCommand
import crossy.store.endgame.litCells
import crossy.store.endgame.logTarget
import crossy.store.endgame.wordKey
import crossy.store.endgame.wordUnderLine
import crossy.store.endgame.wordsInOrder
import crossy.store.endgame.StoryParts
import crossy.store.endgame.WordRing
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs

/** The play's device numbers beside the clock's (crossy.store.endgame.ClockNumbers.ANDROID). */
internal object PlayFeel {
    /** Travel to a stepped pick, in seconds. A pause glides forward in 0.6 of it. */
    const val GLIDE_S = 0.3
    /** A held step button repeats after the first, then at the second. */
    const val STEP_REPEAT_FIRST_MS = 400L
    const val STEP_REPEAT_MS = 240L
    /** A horizontal swipe on the log steps between picks from this far. */
    const val SWIPE_DP = 40f
    /** A log within this many pixels of a row's centre is at rest on it. */
    const val AT_REST_PX = 2.0
    /** The run-up to the first row. */
    const val RUN_UP_DP = 44f
    /** A room just opened stands still this long: whatever comes to its page in that time is there at once. */
    const val OPENING_MS = 700L
    const val MARKS_MS = 200
    /** The fade at the log's top and bottom edges. */
    const val EDGE_FADE_DP = 28f
    /** The head's top margin, where the screen reader's moments list lies. */
    const val READER_STRIP_DP = 8f
    /** A row out of the line's reach is muted to this. */
    const val MUTED_ALPHA = 0.40f
    /** The caption room's top, under the log's edge fade. */
    const val ROOM_TOP_DP = 6f
    /** From the room's foot to the line: half a word row and a little air, so a caption never sits
     *  on the row on the line. */
    const val ROOM_CLEAR_DP = 30f
    /** The veil's soft foot, where the page under the room comes back. */
    const val VEIL_FOOT_DP = 9f

    /** The midpoint from the board to the bottom bar, expressed in the log viewport's coordinates.
     *  A tall row can raise it, and the caption room can lower it, never so far that the row on the
     *  line runs under the bar, or under what lies over the page's foot ([covered]). It keeps to the middle
     *  of what is left where a row is too tall for that, and [lift] has the row's end. */
    fun logLine(height: Double, above: Double, captionFloor: Double, rowTail: Double, covered: Double = 0.0): Double {
        val middle = (height - above) / 2
        val open = height - covered
        val lowest = if (covered > 0) maxOf(open - rowTail, open / 2) else open - rowTail
        return maxOf(minOf(middle, lowest), minOf(captionFloor, lowest)).coerceIn(0.0, height)
    }

    /** How much further up the log is drawn so that the end of the row on the [line] is over what covers the page's
     *  foot, which leaves [open] of the page. Nothing for a row that is clear of it; between two rows, between what
     *  each of them needs. [y] is a place on the log, [centres] and [height] its rows'. */
    fun lift(y: Double, centres: DoubleArray, height: (Int) -> Float, line: Float, open: Float): Float {
        if (centres.isEmpty()) return 0f
        fun needs(row: Int) = maxOf(0f, line + height(row) / 2 - open)
        val after = centres.indexOfFirst { it >= y }
        if (after == 0) return needs(0)
        if (after < 0) return needs(centres.size - 1)
        val (from, to) = centres[after - 1] to centres[after]
        val along = if (to > from) ((y - from) / (to - from)).toFloat() else 1f
        return needs(after - 1) + (needs(after) - needs(after - 1)) * along
    }

    /** The least line for the caption room above it: under the room's top and its clear band, two
     *  halves `gap` apart, each two lines tall or the room's `tallest` caption, whichever is more,
     *  and a hair for rounding. */
    fun captionFloor(top: Double, clear: Double, gap: Double, line: Double, tallest: Double): Double =
        top + clear + gap + 2 * (maxOf(2 * line, tallest) + 1)
}

/**
 * Everything the play holds, on [Player]. One position: [frame] is the player's answer for the last
 * frame or intent, and the board, the lit squares, the log and the captions are all drawn from it.
 */
@Stable
internal class PlayController(
    val log: PlayLog,
    val rows: List<LogRow>,
    val stage: StageState,
    val numbers: ClockNumbers,
    runUp: Double,
    // How the room was opened; Watch replay presses play once the log first stands.
    private val arrival: OpeningSlot? = null,
    // The chosen speed the play starts at (section 2.6): the device's remembered step.
    speed: Double = EndgameSpeed.STANDARD,
    private val onReplayFinish: (Int) -> Unit = {},
) {
    val endRow = rows.size - 1
    val openable: List<RowWord> = wordsInOrder(rows)
    val player = Player(log, rows, numbers, speed = speed, glideSeconds = PlayFeel.GLIDE_S, runUp = runUp, atRest = PlayFeel.AT_REST_PX)

    /** The play's one door for code that drives it: a move through it is drawn here and reports no
     *  touch. */
    val handle = PlayerHandle(player, redraw = { refresh() }, clock = { now() })

    /** Row centres on the log, in pixels from the log's top. Measured once laid out. */
    private var centres = DoubleArray(rows.size)
    private val measured = BooleanArray(rows.size)
    var laidOut by mutableStateOf(false)
        private set

    /** The player's answer for the frame on screen. */
    var frame by mutableStateOf(player.frame(now()))
        private set

    /** Play or a glide is under way: the frame loop runs. */
    var running by mutableStateOf(false)
        private set

    val playing: Boolean get() = frame.playing

    /** The board rests on the finished room: no play, no drag, no glide. */
    var atFinish by mutableStateOf(false)
        private set

    /** The word in the detail, or null when the log has the bay. */
    var detail by mutableStateOf<RowWord?>(null)
        private set

    /** What the image of the board says. Set at rest and on a step, never per frame. */
    var boardLabel by mutableStateOf("")
        private set

    var playable = 0

    /** A row's centre from layout. Once every row is measured the player takes the layout; a
     *  changed centre after that (a new font scale, a wrap) is a new layout, the log keeping its
     *  place. */
    fun place(row: Int, centre: Double) {
        if (laidOut) {
            if (centres[row] == centre) return
            centres = centres.copyOf().also { it[row] = centre }
            player.layout(centres)
            refresh()
            return
        }
        centres[row] = centre
        measured[row] = true
        if (measured.all { it }) {
            player.layout(centres.copyOf())
            laidOut = true
            val old = takingOver
            takingOver = null
            if (old != null) {
                player.resume(old.player, now())
            } else {
                player.land(endRow)
                arrival?.take()?.let { player.arrive(it, now()) }
            }
            refresh(motion = StageMotion.INSTANT)
        }
    }

    /** A controller this one replaces, waiting for this one's layout. */
    private var takingOver: PlayController? = null

    /** The player an open word belongs to: the one replaced until this one takes over from it, so
     *  the word's pause and resume go with the play ([Player.resume]). */
    private val peeker: Player get() = takingOver?.player ?: player

    /**
     * Take up where the controller for the room's previous rows stood. The rows are built again when
     * the roster lands or changes (a name sets a sentence's length, and so its read time), and play
     * goes on from the same position: the captions up keep their ages in wall seconds and their
     * halves, and a wait under way keeps what is left of HOLD_CAP ([Player.resume]). An open word
     * stays open, and the player's subscribers go on hearing.
     */
    fun takeOver(old: PlayController) {
        detail = old.detail
        lastCell = old.lastCell
        chosenSpeed = old.chosenSpeed
        held = old.held
        if (old.laidOut && old.rows.size == rows.size) {
            centres = old.centres.copyOf()
            measured.fill(true)
            laidOut = true
            player.resume(old.player, now())
            refresh(motion = StageMotion.INSTANT)
        } else {
            takingOver = old
        }
    }

    /** Only the playback clock can land the last square for the replay wake. */
    fun tick(nanos: Long) {
        val before = frame.pos
        val playing = frame.playing && player.isPlaying
        refresh(nanos / 1e9, null, nanos)
        if (replayArrivedAtFinish(playing, before, frame.pos, log.count)) {
            log.events.lastOrNull()?.let { onReplayFinish(it.cell) }
        }
    }

    /**
     * Ask the player for the frame at `t` and draw it: a motion that has run out is settled first, so
     * play hands the log back at rest on the finished board with the finish caption up.
     */
    private fun refresh(t: Double = now(), motion: StageMotion? = null, nanos: Long = System.nanoTime()) {
        var f = player.frame(t)
        if (f.finished) {
            player.settle(t)
            f = player.frame(t)
        }
        player.tick(t)
        frame = f
        running = player.motion is Player.Motion.Playing || player.motion is Player.Motion.Gliding
        atFinish = laidOut && player.motion == Player.Motion.Still && player.atRestOnFinish(t)
        // An open word owns the board: the log goes on settling under it (a pause's glide), but
        // draws nothing there until the word closes.
        if (detail != null) return
        val how = motion ?: when {
            f.instant -> StageMotion.INSTANT
            f.playing -> StageMotion.PLAY
            else -> StageMotion.FADE
        }
        stage.show(f.pos, how, nanos)
        // During play the moment up is lit while it stands, its outline growing with a stretch told
        // live (Live.cells); at rest the row on the line. No veil while playing.
        stage.veiled = !f.playing
        val litRow = rows.getOrNull(f.lit)
        stage.light(
            if (f.playing && litRow is LogRow.Pick) crossy.store.endgame.Live.cells(litRow.pick.pick, log, f.pos)
            else litCells(litRow),
        )
        stage.atRest = player.atRestOnFinish(t)
        if (!running && player.motion == Player.Motion.Still) describe()
    }

    /** How much of the page under the caption room gives way to the caption up. */
    fun veil(): Float = CaptionRoom.veil(shown(frame.caption)).toFloat()

    /** A moment shows once: while its caption is up its row is not drawn, and it comes back in step
     *  with the caption's fade. How much of row `i` is hidden. */
    fun hidden(i: Int): Float {
        val up = frame.caption?.takeIf { it.row == i } ?: return 0f
        return CaptionRoom.veil(shown(up)).toFloat()
    }

    private fun shown(up: CaptionUp?): Double = up?.let { CaptionRoom.shown(it.age, it.opacity, numbers.arrive) } ?: 0.0

    // ---- Play ------------------------------------------------------------------------------------

    /** The play button, Space: play from where the log sits (from the top on the finished board), or
     *  pause, the log gliding forward onto the row in flight, never back. */
    fun toggle() {
        if (!laidOut) return
        player.pressToggle(now())
        refresh()
    }

    /** Play, driven by code: through [handle], so no touch. */
    fun play() {
        if (!laidOut) return
        handle.play()
    }

    /** Pause, driven by code: through [handle], so no touch. */
    fun pause() = handle.pause()

    /** The fold's play key, while the open word is up on the TV (WORD-ON-TV.md): the room plays on
     *  from where it rests, which takes the word down; this phone closes the word and follows. */
    fun playOnFromFold() {
        closeDetail()
        // A close that resumed this phone's own play told the room nothing: hold it, then press
        // play as a person would, which the follower sends.
        if (player.isPlaying) pause()
        toggle()
    }

    /** A still touch on the board during play: twice the chosen speed while it lasts. */
    fun boost(on: Boolean) {
        player.boost(on, now())
        held = player.boosted
        refresh()
    }

    /** The speed control's choice (section 2.6), taken up at once; a play goes on from where it is. */
    fun choose(speed: Double) {
        player.choose(speed, now())
        chosenSpeed = player.chosenSpeed
        refresh()
    }

    /** What the speed control reads, as state: the frame alone does not change at rest. */
    var chosenSpeed by mutableStateOf(player.chosenSpeed)
        private set
    var held by mutableStateOf(false)
        private set

    // ---- The log under a finger, and steps -------------------------------------------------------

    /** A finger takes the log over and pauses play; under it the board is the scrub, with no fade
     *  (EndgamePage draws the page along). */
    fun grab() {
        if (!laidOut) return
        player.beginDrag(now())
        refresh()
    }

    /** The log is here, under the finger or thrown. */
    fun scrubTo(y: Double) {
        player.dragTo(y)
        refresh()
    }

    /** Let go: the log carries on at the finger's speed, to rest on `row`. */
    fun letGo(row: Int) {
        player.letGo(row, now())
        refresh()
    }

    /** A finger, or the throw after it, has brought the log to rest. */
    fun letDown() {
        player.landed(now())
        refresh()
    }

    val isScrubbing: Boolean get() = player.motion == Player.Motion.Dragging

    /** Thrown onto Finished board. */
    val isComingHome: Boolean get() = (player.motion as? Player.Motion.Coasting)?.row == endRow

    /** At rest on Finished board. */
    val isAtEnd: Boolean get() = laidOut && player.motion == Player.Motion.Still && player.atRestOnFinish(now())

    /** Playing, travelling by itself, or at rest short of Finished board: no finger has the log. */
    val isElsewhere: Boolean get() = when (player.motion) {
        Player.Motion.Dragging, is Player.Motion.Coasting -> false
        Player.Motion.Still -> !isAtEnd
        else -> true
    }

    /** A tapped moment opens its named word. With no word, it lands under the line. */
    fun tapMoment(row: Int) {
        val word = momentWord(row)
        if (word != null) {
            openDetail(word)
        } else {
            player.browse(row, now(), travel = true)
            refresh()
        }
    }

    fun momentWord(row: Int): RowWord? = wordUnderLine(rows, row, openable)

    /** A moment in the list, Up or Down: put a row under the line at once, with the board at its
     *  moment. */
    fun land(row: Int) {
        player.browse(row, now(), travel = false)
        refresh(motion = StageMotion.INSTANT)
    }

    /** Step between picks: a button or a swipe travels there, a key or a screen reader lands. */
    fun step(direction: Int, travel: Boolean): Int {
        val target = player.pressStep(direction, now(), travel)
        refresh(motion = if (travel) null else StageMotion.INSTANT)
        return target
    }

    /** Down and Up on a keyboard: one row on, landing at once. */
    fun move(direction: Int): Int {
        val row = (player.currentRow(now()) + direction).coerceIn(0, endRow)
        land(row)
        return row
    }

    /** Enter: the word under the line, or the first clue a pick there names. */
    fun openUnderLine() {
        wordUnderLine(rows, player.currentRow(now()), openable)?.let { openDetail(it) }
    }

    private fun describe() {
        boardLabel = Copy.endgame.board.moment(
            time = clockDigits(log.toSeconds(stage.pos)),
            placed = log.placedAt(log.indexAt(stage.pos)),
            total = playable,
        )
    }

    // ---- The word detail -------------------------------------------------------------------------

    /** Open a word. Play pauses, and closing the word resumes it ([Player.openPeek]). `tapped` is the
     *  board square that chose it, if a board tap did; it rides on the word until the word closes. */
    fun openDetail(word: RowWord, tapped: Int? = null) {
        if (detail == null) {
            peeker.openPeek(now())
            refresh()
            stage.atRest = false
        }
        detail = word
        lastCell = tapped
    }

    /** The clue browser knows every grid word, even one without a finished row in the log. */
    fun openClue(word: GridWord) {
        val key = wordKey(word.clue)
        val detailWord = openable.firstOrNull { wordKey(it.clue) == key }
            ?: RowWord(word.clue, word.cells, emptyList())
        if (detailWord.cells.isNotEmpty()) openDetail(detailWord)
    }

    fun closeDetail() {
        if (detail == null) return
        detail = null
        lastCell = null
        // The board goes back to the log's moment, and play goes on if it was on.
        stage.clearOverride()
        refresh(motion = StageMotion.INSTANT)
        peeker.closePeek(now())
        if (peeker.isPlaying) refresh()
    }

    private var lastCell: Int? = null

    /** A clear tap on a square, play running or not: the word [boardWord] chooses (ENDGAME-SURFACE.md
     *  section 2.7), read against the row under the line while no word is open. */
    fun openAt(cell: Int) {
        val open = detail
        val line = if (open == null) rows.getOrNull(player.currentRow(now())) else null
        val word = boardWord(cell, openable, line, open?.clue, lastCell) ?: return
        openDetail(word, tapped = cell)
    }

    private companion object {
        fun now(): Double = System.nanoTime() / 1e9
    }
}

/** "plays in 0:48" at rest, "0:31 left" during play. */
internal fun playLeftLine(frame: Player.Frame, length: Double): String =
    if (!frame.playing) Copy.endgame.play.length(time = clockDigits(length))
    else Copy.endgame.play.left(time = clockDigits(frame.left))

/** The bay of the play: the log's head, then the log, or a word's detail in their place. */
@Composable
internal fun PlayBay(
    controller: PlayController,
    picks: List<RenderedPick>,
    words: Map<String, crossy.store.endgame.GridWord>,
    people: EndgamePeople,
    ground: GridGround,
    playable: Int,
    onStepTick: () -> Unit,
    modifier: Modifier = Modifier,
    // The phone remote, with a TV in the room: the word's Show on TV and Close.
    follower: RoomFollower? = null,
    // The speed control's choice (section 2.6); the room keeps it and remembers it.
    onChooseSpeed: (Double) -> Unit = {},
    // What follows the last row (EndgameTail).
    after: EndgameAfter,
    // A page too short for a log under the strip and the controls: the strip lies over the log's top.
    isShort: Boolean = false,
    onHeadHeight: (Dp) -> Unit = {},
    // How much of the page's foot the room's remote lies over (RemoteLine).
    covered: Dp = 0.dp,
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val muted = tokens.number.toColor()
    val view = LocalView.current
    controller.playable = playable

    // The play's frame loop: one frame from the player a frame while play or a glide runs.
    LaunchedEffect(controller, controller.running) {
        while (controller.running) withFrameNanos { controller.tick(it) }
    }

    fun announce(row: Int) {
        val r = controller.rows.getOrNull(row) ?: return
        // While play runs nothing is announced; a step says its sentence, politely.
        view.announceForAccessibility(spokenMoment(r.t, (r as? LogRow.Pick)?.pick))
    }

    fun step(direction: Int, travel: Boolean) {
        val target = controller.step(direction, travel)
        onStepTick()
        announce(target)
    }

    // A hardware keyboard (ENDGAME-SURFACE.md section 2.4): the bay takes focus so its keys reach the
    // play without a touch first.
    val focus = remember { FocusRequester() }
    LaunchedEffect(focus) { runCatching { focus.requestFocus() } }
    BoxWithConstraints(
        modifier = modifier
            .semantics { isTraversalGroup = true }
            .focusRequester(focus)
            .onKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                val key = endgameKey(event.key) ?: return@onKeyEvent false
                when (val command = keyCommand(key, wordOpen = controller.detail != null)) {
                    KeyCommand.Toggle -> controller.toggle()
                    is KeyCommand.Step -> step(command.direction, travel = false)
                    is KeyCommand.Move -> announce(controller.move(command.direction))
                    KeyCommand.OpenUnderLine -> controller.openUnderLine()
                    KeyCommand.Close -> controller.closeDetail()
                    null -> return@onKeyEvent false
                }
                true
            }
            .focusable(),
    ) {
        val detail = controller.detail
        // The room's bay starts 8 dp below the board and ends at the top of its actions.
        val pageHeight = maxHeight + 8.dp
        // For a screen reader, after the board the first thing reached is the picks, as a list in
        // time order, before the controls and the log. It lies beneath the log and draws nothing.
        if (detail == null) {
            MomentsForReader(controller, onChoose = { row ->
                controller.land(row)
                announce(row)
            })
        }
        // The TV stages, the phones glance (section 2.8, rule 17): while this phone follows a room
        // that plays on a TV the log steps away, laid out still so it comes back where it was; the
        // board, the strip and the controls stay.
        val quiet = follower?.quiet == true
        val logShown by androidx.compose.animation.core.animateFloatAsState(if (quiet) 0f else 1f, androidx.compose.animation.core.tween(220))
        // At rest on a moment that names a word, with a TV in the room, the strip offers that word to
        // the TV (rule 18). Nothing while playing or in a word's view.
        val frame = controller.frame
        val lift = if (detail == null && !frame.playing) {
            EndgameLift.word(controller.rows.getOrNull(frame.lit))?.takeIf { follower?.wordControl(it.tvWord()) != null }
        } else {
            null
        }
        // A person's light goes as the board leaves its rest.
        val rests = detail == null && !quiet && controller.atFinish
        val stood = remember(controller) { booleanArrayOf(false) }
        LaunchedEffect(controller, rests) {
            if (stood[0] && !rests) after.said?.release()
            stood[0] = rests
        }
        val strip: @Composable () -> Unit = {
            if (lift != null && follower != null) {
                Box(Modifier.fillMaxWidth().height(STRIP).padding(horizontal = 12.dp), contentAlignment = Alignment.CenterStart) {
                    val control = follower.wordControl(lift.tvWord()) ?: WordControl.SHOW
                    TvWordAction(
                        control,
                        Copy.solve.clueName(number = lift.number, direction = directionWire(lift.direction)),
                        ground,
                        named = true,
                    ) { key ->
                        if (key == WordKey.CLOSE) follower.closeShown() else follower.show(lift.tvWord())
                    }
                }
            } else {
                CaptionStrip(controller, people, ink)
            }
        }
        // The log stays composed beneath the detail, hidden and inert.
        Column(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = if (detail == null) 1f else 0f }
                .then(if (detail == null) Modifier else Modifier.clearAndSetSemantics {}),
        ) {
            // The phone strip: the moment up, one line under the board (section 2.8, rule 7). At rest it is empty.
            if (!isShort) strip()
            val density = LocalDensity.current
            PlayHead(
                controller, ground, playable,
                onToggle = { if (controller.detail == null) controller.toggle() },
                onStep = { dir, travel -> if (controller.detail == null) step(dir, travel) },
                onChooseSpeed = onChooseSpeed,
                modifier = Modifier.onSizeChanged { onHeadHeight(with(density) { it.height.toDp() }) },
            )
            Box(Modifier.weight(1f)) {
                PlayLogView(
                    controller, people, ground, ink, muted,
                    pageHeight = pageHeight,
                    onStep = { step(it, true) },
                    enabled = detail == null && !quiet,
                    after = after,
                    rests = rests,
                    // Who just moved the replay is said for a moment, and nothing moves for it.
                    covered = if (follower?.let { it.out || it.face == RemoteFace.OUT_OF_DATE || it.shown != null } == true) covered else 0.dp,
                    modifier = Modifier
                        .fillMaxSize()
                        // Less than a row of the log is nothing to read.
                        .graphicsLayer { alpha = if (size.height < 48.dp.toPx()) 0f else logShown }
                        .then(if (quiet) Modifier.clearAndSetSemantics {} else Modifier),
                )
                if (isShort) {
                    val canvas = tokens.canvas.toColor()
                    Box(Modifier.drawBehind { drawRect(canvas.copy(alpha = if (lift != null) 1f else controller.veil())) }) { strip() }
                }
            }
        }
        if (detail != null) {
            // Story (section 5): the word's goes, its tape and its replay take the bay.
            val parts = remember(detail, controller) { StoryParts(detail.clue, detail.cells, controller.log, controller.rows) }
            val ring = remember(detail, controller) { WordRing.of(controller.openable.map { it.clue }, detail.clue) }
            val context = androidx.compose.ui.platform.LocalContext.current
            val talkBack = remember(context) {
                (context.getSystemService(android.content.Context.ACCESSIBILITY_SERVICE) as? android.view.accessibility.AccessibilityManager)
                    ?.isTouchExplorationEnabled == true
            }
            WordStoryView(
                word = detail,
                clueText = words[wordKey(detail.clue)]?.text.orEmpty(),
                parts = parts,
                ring = ring,
                log = controller.log,
                stage = controller.stage,
                people = people,
                picks = crossy.store.endgame.picksOfWord(picks, words[wordKey(detail.clue)] ?: crossy.store.endgame.GridWord(detail.clue, detail.cells)),
                ground = ground,
                rate = controller.chosenSpeed,
                instant = talkBack,
                onMove = { clue, _ ->
                    // Up on the TV, the new word goes up in this one's place (RoomFollower.turned).
                    follower?.turned(from = detail.clue.tvWord(), to = clue.tvWord())
                    controller.openable.firstOrNull { it.clue == clue }?.let { controller.openDetail(it) }
                },
                onClose = { controller.closeDetail() },
                modifier = Modifier.fillMaxSize(),
                tvControl = follower?.wordControl(detail.clue.tvWord()),
                folded = follower?.folds(detail.clue.tvWord()) == true,
                // The room's play key while the word is up: it closes the word's view and plays the
                // room, which takes the word down.
                onPlayRoom = { controller.playOnFromFold() },
                onTv = { key ->
                    val f = follower
                    if (f != null) {
                        if (key == WordKey.CLOSE) f.closeShown() else f.show(detail.clue.tvWord())
                    }
                },
            )
        }
    }
}

@Composable
private fun PlayHead(
    controller: PlayController,
    ground: GridGround,
    playable: Int,
    onToggle: () -> Unit,
    onStep: (Int, Boolean) -> Unit,
    onChooseSpeed: (Double) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    val frame = controller.frame
    val scope = rememberCoroutineScope()
    Row(
        modifier = modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = PlayFeel.READER_STRIP_DP.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The speed leads the transport (section 2.6), reading the doubled speed while a finger holds.
        SpeedControl(
            chosen = controller.chosenSpeed,
            held = controller.held,
            ground = ground,
            onChoose = onChooseSpeed,
        )
        RoundControl(
            glyph = if (frame.playing) Glyph.PAUSE else Glyph.PLAY,
            label = if (frame.playing) Copy.endgame.play.pause else Copy.endgame.play.start,
            ground = ground,
            filled = true,
            diameter = 44.dp,
            onClick = onToggle,
        )
        HoldRepeatControl(Glyph.PREVIOUS, Copy.endgame.step.previous, ground, scope) { travel -> onStep(-1, travel) }
        HoldRepeatControl(Glyph.NEXT, Copy.endgame.step.next, ground, scope) { travel -> onStep(1, travel) }
        // At a large text size the time and the count grow as far as the room beside the controls lets them.
        BoxWithConstraints(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
            val density = LocalDensity.current
            val measurer = rememberTextMeasurer()
            val scale = remember(controller, playable, maxWidth, density) {
                val plain = Density(density.density)
                fun wide(text: String, style: TextStyle) = with(plain) { measurer.measure(text, style, density = plain, softWrap = false).size.width.toDp() }
                val whole = wide(clockDigits(controller.log.toSeconds(controller.log.count.toDouble())), EndgameType.clock) + CLOCK_GAP +
                    wide(Copy.endgame.play.placed(placed = playable, total = playable), EndgameType.small)
                minOf(density.fontScale, (maxWidth - 2.dp - CLOCK_GAP) / (whole - CLOCK_GAP))
            }
            CompositionLocalProvider(LocalDensity provides Density(density.density, scale)) {
                Column(horizontalAlignment = Alignment.End) {
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(clockDigits(frame.clock), style = EndgameType.clock, color = tokens.ink.toColor(), softWrap = false)
                        Spacer(Modifier.width(CLOCK_GAP))
                        Text(
                            Copy.endgame.play.placed(placed = frame.placed, total = playable),
                            style = EndgameType.small,
                            color = tokens.number.toColor(),
                            softWrap = false,
                            modifier = Modifier.padding(bottom = 3.dp),
                        )
                    }
                    Text(playLeftLine(frame, controller.player.length), style = EndgameType.small, color = tokens.number.toColor(), softWrap = false)
                }
            }
        }
    }
}

/** A step button: a tap travels once; held, it steps again after the first beat, then on a shorter
 *  one. TalkBack's activation lands at once (no pointer behind it). */
@Composable
private fun HoldRepeatControl(
    glyph: Glyph,
    label: String,
    ground: GridGround,
    scope: kotlinx.coroutines.CoroutineScope,
    onStep: (travel: Boolean) -> Unit,
) {
    val tokens = ground.tokens
    // The gesture loop outlives recompositions, so it steps through the latest handler.
    val currentStep by rememberUpdatedState(onStep)
    Box(
        modifier = Modifier
            .size(48.dp)
            .semantics {
                contentDescription = label
                role = Role.Button
                onClick { currentStep(false); true }
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown()
                    currentStep(true)
                    val repeat = scope.launch {
                        delay(PlayFeel.STEP_REPEAT_FIRST_MS)
                        while (true) {
                            currentStep(true)
                            delay(PlayFeel.STEP_REPEAT_MS)
                        }
                    }
                    try {
                        do {
                            val event = awaitPointerEvent()
                        } while (event.changes.any { it.pressed })
                    } finally {
                        repeat.cancel()
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .size(36.dp)
                .clip(androidx.compose.foundation.shape.CircleShape)
                .background(tokens.cell.toColor()),
            contentAlignment = Alignment.Center,
        ) {
            GlyphIcon(glyph, tokens.ink.toColor(), Modifier.size(15.dp))
        }
    }
}

/** The log and what follows it: one page on a float translation past the fixed line, which a finger scrolls
 *  (EndgamePage). */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PlayLogView(
    controller: PlayController,
    people: EndgamePeople,
    ground: GridGround,
    ink: Color,
    muted: Color,
    pageHeight: Dp,
    onStep: (Int) -> Unit,
    enabled: Boolean,
    after: EndgameAfter,
    rests: Boolean,
    // How much of the page's foot has something over it.
    covered: Dp,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    val density = LocalDensity.current
    val decay = rememberSplineBasedDecay<Float>()
    val scope = rememberCoroutineScope()
    // The page stays as the log's rows are built again under it.
    val page = remember { EndgamePage(scope, snapPx = with(density) { 48.dp.toPx() }) }
    page.controller = controller
    val fling = remember(page, decay) { page.fling(decay) }
    // The page stands a moment before anything on it travels by itself.
    LaunchedEffect(page) {
        delay(PlayFeel.OPENING_MS)
        page.isOpening = false
    }
    // The finish rises to its place as the board comes to rest on it, and goes back to the line as play or a step
    // leaves it.
    LaunchedEffect(page, controller, controller.atFinish) { page.settle() }
    val stretch = rememberOverscrollEffect()
    val swipePx = with(density) { PlayFeel.SWIPE_DP.dp.toPx() }
    val fadePx = with(density) { PlayFeel.EDGE_FADE_DP.dp.toPx() }
    val canvas = tokens.canvas.toColor()
    var viewport by remember { mutableIntStateOf(0) }
    // The frame is read where it is drawn (layer and draw lambdas, the caption room), so a frame of
    // play repaints and never recomposes the log.
    // Where the rows and their words are drawn, read when a tap lands (ENDGAME-SURFACE.md 2.4).
    val drawn = remember(controller) { DrawnLog(controller.rows.size) }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .clipToBounds()
            .onSizeChanged { viewport = it.height }
            .onPlaced { drawn.box = it }
            // The log takes one gesture: a drag scrolls wherever it starts, and only a clear tap
            // acts, read from the caption or row as drawn. A tappable word opens in detail.
            .pointerInput(controller, enabled) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    // A finger that catches the page in flight presses nothing on it.
                    if (down.isConsumed) return@awaitEachGesture
                    var moved = 0f
                    var lift: PointerInputChange? = null
                    withTimeoutOrNull(TAP_MS) {
                        while (lift == null) {
                            val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                            if (change.isConsumed) break
                            moved = maxOf(moved, (change.position - down.position).getDistance())
                            if (!change.pressed) {
                                lift = change
                            } else {
                                val final = awaitPointerEvent(PointerEventPass.Final)
                                if (final.changes.any { it.id == down.id && it.isConsumed }) break
                            }
                        }
                    }
                    val up = lift ?: return@awaitEachGesture
                    if (!isLogTap(moved.toDp().value.toDouble(), up.uptimeMillis - down.uptimeMillis)) return@awaitEachGesture
                    when (val target = drawn.target(up.position, controller)) {
                        is LogTarget.Word -> (controller.rows[target.row] as LogRow.Word).words.getOrNull(target.word)
                            ?.takeIf { it.cells.isNotEmpty() }?.let { controller.openDetail(it) }
                        is LogTarget.Moment -> {
                            if (target.row == controller.endRow && controller.isAtEnd) page.home() else controller.tapMoment(target.row)
                        }
                        // What follows the last row waits for the finish, and a press on it goes there.
                        null -> if (!controller.isAtEnd && drawn.isPastRows(up.position)) controller.tapMoment(controller.endRow)
                    }
                }
            }
            .pointerInput(controller, enabled) {
                if (!enabled) return@pointerInput
                var dx = 0f
                detectHorizontalDragGestures(
                    onDragStart = { dx = 0f },
                    onDragEnd = { if (abs(dx) >= swipePx) onStep(if (dx < 0) 1 else -1) },
                ) { change, amount ->
                    dx += amount
                    change.consume()
                }
            }
            .scrollable(page, Orientation.Vertical, overscrollEffect = stretch, enabled = enabled, reverseDirection = true, flingBehavior = fling)
            // What is out of sight after the last row is a scroll away for a screen reader. The log is not: its
            // moments are a list of their own.
            .semantics {
                if (rests && page.tail.most > page.tail.home) {
                    verticalScrollAxisRange = ScrollAxisRange(value = { page.past - page.tail.home }, maxValue = { page.tail.most - page.tail.home })
                }
            },
    ) {
        val roomTopPx = with(density) { PlayFeel.ROOM_TOP_DP.dp.toPx() }
        val clearPx = with(density) { PlayFeel.ROOM_CLEAR_DP.dp.toPx() }
        // The room's tallest caption, which sets how low the line sits.
        val smallest = captionStyle(CAPTION_ROOM_SIZE)
        val measurer = rememberTextMeasurer()
        val textWidth = constraints.maxWidth - with(density) { 40.dp.roundToPx() }
        val tallest = remember(controller.rows, textWidth, density) {
            controller.rows.maxOfOrNull { row ->
                (row as? LogRow.Pick)?.pick?.takeIf { it.said }?.let { pickCaptionHeight(it, measurer, smallest, textWidth) } ?: 0
            } ?: 0
        }
        val captionFloor = with(density) {
            PlayFeel.captionFloor(
                top = roomTopPx.toDouble(),
                clear = clearPx.toDouble(),
                gap = CaptionRoom.SLOT_GAP.dp.toPx().toDouble(),
                line = smallest.lineHeight.toPx().toDouble(),
                tallest = tallest.toDouble(),
            )
        }
        val above = with(density) { pageHeight.toPx() } - viewport
        val makesRoom by animateDpAsState(covered, tween(PlayFeel.MARKS_MS), label = "")
        val coveredPx = with(density) { makesRoom.toPx() }
        val lineY = PlayFeel.logLine(viewport.toDouble(), above.toDouble(), captionFloor.toDouble(), drawn.rowTail, coveredPx.toDouble()).toFloat()
        val roomFootPx = (lineY - clearPx).coerceAtLeast(0f)
        val veilFootPx = with(density) { PlayFeel.VEIL_FOOT_DP.dp.toPx() }
        val measure = {
            page.measure(
                view = viewport.toFloat(), line = lineY, row = drawn.height(controller.endRow - 1), end = drawn.height(controller.endRow),
                height = drawn.after, least = with(density) { TAIL_LEAST.toPx() }, air = with(density) { (TAIL_AIR + covered).toPx() },
            )
        }
        SideEffect { if (viewport > 0) measure() }
        Box(Modifier.fillMaxSize().then(if (stretch != null) Modifier.overscroll(stretch) else Modifier)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                // Every row at its own height: the log is taller than its window, and a Column held
                // to the window would squeeze the rows past its foot to nothing.
                .wrapContentHeight(align = Alignment.Top, unbounded = true)
                .onPlaced { drawn.column = it }
                .graphicsLayer {
                    val y = controller.frame.y
                    val lift = if (coveredPx > 0f) PlayFeel.lift(y, controller.player.centres, drawn::height, lineY, viewport - coveredPx) else 0f
                    translationY = (lineY - y).toFloat() - page.past - lift
                    alpha = if (controller.laidOut) 1f else 0f
                },
        ) {
            controller.rows.forEachIndexed { i, row ->
                LogRowView(
                    row = row,
                    inked = { controller.frame.ink == i },
                    hidden = { controller.hidden(i) },
                    people = people,
                    ground = ground,
                    ink = ink,
                    muted = muted,
                    onWord = { controller.openDetail(it) },
                    onWordPlaced = { w, coords -> drawn.words[i][w] = coords },
                    modifier = Modifier.onPlaced { coords ->
                        drawn.rows[i] = coords
                        drawn.measure(i, coords.size.height)
                        controller.place(i, coords.positionInParent().y + coords.size.height / 2.0)
                    },
                )
            }
            if (!after.isEmpty) {
                EndgameTailRows(
                    after, controller.rows.last().t, ground, page, rests,
                    Modifier.onSizeChanged {
                        drawn.after = it.height.toFloat()
                        measure()
                    },
                )
                DisposableEffect(drawn) { onDispose { drawn.after = 0f } }
            }
        }
        }
        // The page under the caption room gives way, through the bare ground, as a caption comes in,
        // and comes back as it fades; the log's edges fade into the ground.
        Box(
            Modifier
                .fillMaxSize()
                .drawWithContent {
                    val veil = controller.veil()
                    if (veil > 0f) {
                        drawRect(canvas.copy(alpha = veil), size = Size(size.width, roomFootPx))
                        drawRect(
                            Brush.verticalGradient(listOf(canvas.copy(alpha = veil), canvas.copy(alpha = 0f)), roomFootPx, roomFootPx + veilFootPx),
                            topLeft = Offset(0f, roomFootPx),
                            size = Size(size.width, veilFootPx),
                        )
                    }
                    drawRect(Brush.verticalGradient(listOf(canvas, canvas.copy(alpha = 0f)), 0f, fadePx), size = Size(size.width, fadePx))
                    // Faded at the foot while there is more of the page under it.
                    val more = if (page.tail.most > 0f) ((page.tail.most - page.past) / fadePx).coerceIn(0f, 1f) else 1f
                    if (more > 0f) drawRect(
                        Brush.verticalGradient(listOf(canvas.copy(alpha = 0f), canvas.copy(alpha = more)), size.height - fadePx, size.height),
                        topLeft = Offset(0f, size.height - fadePx),
                        size = Size(size.width, fadePx),
                    )
                },
        )
        // The moment is told in the strip under the board (CaptionStrip); the room above the line
        // stays empty.
        // The line: fixed marks at the edges of the visible page. The finish rests over it once something follows,
        // and the marks go.
        val tick = tokens.ink.toColor().copy(alpha = 0.55f)
        val marks by animateFloatAsState(if (rests && !after.isEmpty) 0f else 1f, tween(PlayFeel.MARKS_MS))
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = marks }
                .drawWithContent {
                    val len = 10.dp.toPx()
                    val w = 2.dp.toPx()
                    drawRoundRect(tick, Offset(0f, lineY - w / 2), Size(len, w), androidx.compose.ui.geometry.CornerRadius(w / 2))
                    drawRoundRect(tick, Offset(size.width - len, lineY - w / 2), Size(len, w), androidx.compose.ui.geometry.CornerRadius(w / 2))
                },
        )
    }
}

/** Between the play's time and the squares in place. */
private val CLOCK_GAP = 10.dp

/** The keys the play answers to, by Compose's names. */
private fun endgameKey(key: Key): EndgameKey? = when (key) {
    Key.Spacebar -> EndgameKey.SPACE
    Key.DirectionRight -> EndgameKey.RIGHT
    Key.DirectionLeft -> EndgameKey.LEFT
    Key.DirectionDown -> EndgameKey.DOWN
    Key.DirectionUp -> EndgameKey.UP
    Key.J -> EndgameKey.J
    Key.K -> EndgameKey.K
    Key.Enter, Key.NumPadEnter -> EndgameKey.ENTER
    Key.Escape -> EndgameKey.ESCAPE
    else -> null
}

/** The log as drawn, for a tap to be read against: the box the touch lands in, the log's column under
 *  its translation, and each row and word. Layout coordinates, read only when a tap lands, so the
 *  translation of the moment is in them. */
private class DrawnLog(size: Int) {
    var box: LayoutCoordinates? = null
    var column: LayoutCoordinates? = null
    val rows = arrayOfNulls<LayoutCoordinates>(size)
    val words = Array(size) { HashMap<Int, LayoutCoordinates>() }
    private val heights = IntArray(size)

    /** How tall what follows the last row is. */
    var after = 0f
    fun height(row: Int): Float = heights.getOrElse(row) { 0 }.toFloat()

    /** Whether a touch in the box is under the last row. */
    fun isPastRows(at: Offset): Boolean {
        val from = box?.takeIf { it.isAttached } ?: return false
        val end = rows.lastOrNull()?.takeIf { it.isAttached } ?: return false
        return end.localPositionOf(from, at).y > end.size.height
    }

    var rowTail by mutableStateOf(0.0)
        private set

    fun measure(row: Int, height: Int) {
        if (heights[row] == height) return
        heights[row] = height
        rowTail = (heights.maxOrNull() ?: 0) / 2.0
    }

    fun target(at: Offset, controller: PlayController): LogTarget? {
        val from = box?.takeIf { it.isAttached } ?: return null
        val col = column?.takeIf { it.isAttached } ?: return null
        val p = col.localPositionOf(from, at)
        val drawn = rows.mapIndexed { i, rc ->
            if (rc == null || !rc.isAttached) return null
            val r = col.localBoundingBoxOf(rc, clipBounds = false)
            val frames = (controller.rows[i] as? LogRow.Word)?.words?.indices?.map { w ->
                val wc = words[i][w]?.takeIf { it.isAttached } ?: return null
                col.localBoundingBoxOf(wc, clipBounds = false).let { LogRect(it.left.toDouble(), it.top.toDouble(), it.right.toDouble(), it.bottom.toDouble()) }
            }
            DrawnRow(r.top.toDouble(), r.bottom.toDouble(), frames)
        }
        return logTarget(p.x.toDouble(), p.y.toDouble(), drawn)
    }
}

/** The type the caption room is measured at, in sp. */
private const val CAPTION_ROOM_SIZE = 13

/** A caption's type at a step: the log's caption face, its leading 6 sp over its size. */
private fun captionStyle(size: Int) = TextStyle(fontSize = size.sp, lineHeight = (size + 6).sp, fontWeight = EndgameType.caption.fontWeight)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LogRowView(
    row: LogRow,
    inked: () -> Boolean,
    hidden: () -> Float,
    people: EndgamePeople,
    ground: GridGround,
    ink: Color,
    muted: Color,
    onWord: (RowWord) -> Unit,
    onWordPlaced: (Int, LayoutCoordinates) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            // A pick row and the end row are read from the moments list; a word row only through
            // its word buttons.
            .then(if (row is LogRow.Word) Modifier else Modifier.clearAndSetSemantics {})
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .graphicsLayer { alpha = (if (inked()) 1f else PlayFeel.MUTED_ALPHA) * (1f - hidden()) }
            .padding(start = LOG_MARGIN, end = LOG_MARGIN, top = 10.dp, bottom = 10.dp),
        verticalAlignment = if (row is LogRow.Pick) Alignment.Top else Alignment.CenterVertically,
    ) {
        Text(
            clockDigits(row.t),
            style = EndgameType.time,
            color = muted,
            modifier = Modifier
                .widthIn(min = LOG_TIMES)
                .padding(end = LOG_TIMES_GAP)
                .padding(top = if (row is LogRow.Pick) 3.dp else 0.dp)
                .clearAndSetSemantics {},
        )
        when (row) {
            is LogRow.Word -> FlowRow(
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                row.words.forEachIndexed { w, word ->
                    val open = word.cells.isNotEmpty()
                    Row(
                        modifier = Modifier
                            .clearAndSetSemantics {
                                contentDescription = wordButtonLabel(word)
                                role = Role.Button
                                if (open) onClick { onWord(word); true }
                            }
                            .heightIn(min = 28.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .onPlaced { onWordPlaced(w, it) },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            Copy.solve.clueTag(number = word.clue.number, direction = directionWire(word.clue.direction)),
                            style = EndgameType.tag,
                            color = ink,
                        )
                        WordTiles(word, people, ground)
                    }
                }
            }
            is LogRow.Pick -> PickCaption(row.pick, people, ink)
            is LogRow.End -> Text(
                Copy.endgame.log.finished.uppercase(),
                style = EndgameType.tag,
                color = ink,
            )
        }
    }
}

/** A word in a word row, for a screen reader: its clue's name and "Open word detail". It names
 *  nobody (ENDGAME-SURFACE.md section 3). */
internal fun wordButtonLabel(word: RowWord): String =
    Copy.endgame.log.openWord(label = Copy.solve.clueName(number = word.clue.number, direction = directionWire(word.clue.direction)))

/** The picks and the finished board as a list for a screen reader. It lies in the head's top margin,
 *  where nothing else is, so no other element covers it (an element under another is hidden from a
 *  screen reader); its items share that strip, so every one is on screen and none needs a scroll
 *  (there are eight at most). It draws nothing and takes no touch. */
@Composable
private fun MomentsForReader(controller: PlayController, onChoose: (Int) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .height(PlayFeel.READER_STRIP_DP.dp)
            .semantics {
                isTraversalGroup = true
                traversalIndex = MOMENTS_FIRST
                contentDescription = Copy.endgame.moments.name
            },
    ) {
        controller.rows.forEachIndexed { i, row ->
            if (row is LogRow.Word) return@forEachIndexed
            val label = momentLabel(row.t, (row as? LogRow.Pick)?.pick)
            val word = controller.momentWord(i)
            Box(
                Modifier
                    .clearAndSetSemantics {
                        contentDescription = label
                        role = Role.Button
                        onClick { onChoose(i); true }
                        if (word != null) customActions = listOf(momentWordAction(word, controller::openDetail))
                    }
                    .fillMaxWidth()
                    .weight(1f),
            )
        }
    }
}

/** Lift a moment to the TV (ENDGAME-SURFACE.md 2.8, rule 18; iOS EndgameLift): the word a row's
 *  moment names, the first its sentences name. Null for a word row, the end row, or a moment that
 *  names no word. */
internal object EndgameLift {
    fun word(row: LogRow?): crossy.protocol.ClueRef? = (row as? LogRow.Pick)?.pick?.clues?.firstOrNull()
}

/** A clue as the room's shown word. */
internal fun crossy.protocol.ClueRef.tvWord(): crossy.party.PlaybackWord =
    crossy.party.PlaybackWord(if (direction == Direction.ACROSS) crossy.party.WordDirection.Across else crossy.party.WordDirection.Down, number)

/** The strip's type steps: one line at 17, 16 or 15 sp, two lines at 15 only when nothing else fits. */
private val StripSteps = listOf(17, 16, 15)

/**
 * The phone strip (ENDGAME-SURFACE.md section 2.8, rule 7): the moment up as one line in a band under
 * the board, never half the screen. It fits the width at 17, 16 or 15 sp, or takes two lines at 15
 * with a long name giving way to an ellipsis; it never clips. The page under it does not clear or
 * dim. Empty, it keeps its height, so nothing below it moves.
 */
@Composable
private fun CaptionStrip(controller: PlayController, people: EndgamePeople, ink: androidx.compose.ui.graphics.Color) {
    val up = controller.frame.caption
    val sent = up?.let { (controller.rows.getOrNull(it.row) as? LogRow.Pick)?.pick }?.takeIf { it.said }
    // Told while it happens, its count and span tick up with the board (rule 11), never past what
    // was sent; otherwise the line as sent.
    val pos = controller.frame.pos
    val told = sent?.let { s ->
        val now = crossy.store.endgame.Live.told(s.pick, controller.log, pos)
        if (now == s.pick) s.lead else crossy.store.endgame.renderPick(now, people::nameOf, EndgameSentenceCatalog)?.lead ?: s.lead
    }
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    BoxWithConstraints(
        Modifier
            .fillMaxWidth()
            .height(STRIP)
            .padding(horizontal = 16.dp)
            .clearAndSetSemantics {},
        contentAlignment = Alignment.CenterStart,
    ) {
        if (sent == null || told == null) return@BoxWithConstraints
        val width = constraints.maxWidth
        // A line that counts holds still (rule 24): sized for the sentence as sent, digits of one
        // width, so only the figures change.
        val fit = StripSteps.firstOrNull { size ->
            val m = measurer.measure(
                sent.lead,
                androidx.compose.ui.text.TextStyle(fontSize = size.sp).withTabularNumerals(),
                maxLines = 1,
                constraints = androidx.compose.ui.unit.Constraints(maxWidth = width),
            )
            !m.hasVisualOverflow
        }
        val shown = CaptionRoom.shown(up.age, up.opacity, controller.numbers.arrive).toFloat()
        Text(
            told,
            color = ink,
            fontSize = (fit ?: 15).sp,
            lineHeight = ((fit ?: 15) * 1.15f).sp,
            style = androidx.compose.ui.text.TextStyle().withTabularNumerals(),
            maxLines = if (fit != null) 1 else 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.graphicsLayer { alpha = shown },
        )
    }
}
