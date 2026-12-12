// The play (design/post-game/ENDGAME-SURFACE.md section 2): the board and a log. Pressing play runs
// the log past a fixed line, and the board shows the moment under the line.
//
// The log is the position. Play moves the log along the schedule's smoothed path and reads the board
// off where the log is drawn (`drawnAt`, one call per frame, both values from it); a finger moves the
// log and the board is read off the same place by the same function (`boardAt`); a step glides the
// log and the board follows it. The log is drawn by a float translation, never a whole-pixel scroll,
// so the place the board is read from is exactly the place the log is drawn. Nothing keeps a second
// clock for the board, and what is lit is `litCells` of the row at rest under the line.

package crossy.ui

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.calculateTargetValue
import androidx.compose.animation.core.spring
import androidx.compose.animation.rememberSplineBasedDecay
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.rememberScrollableState
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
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
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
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
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import crossy.store.endgame.LINE
import crossy.store.endgame.LogRow
import crossy.store.endgame.PlayLog
import crossy.store.endgame.PlayNumbers
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.Schedule
import crossy.store.endgame.Track
import crossy.store.endgame.boardAt
import crossy.store.endgame.buildTrack
import crossy.store.endgame.clockDigits
import crossy.store.endgame.drawnAt
import crossy.store.endgame.litCells
import crossy.store.endgame.playSecondAt
import crossy.store.endgame.rowCrossed
import crossy.store.endgame.rowNearest
import crossy.store.endgame.skipAhead
import crossy.store.endgame.stepRow
import crossy.store.endgame.wordKey
import crossy.store.endgame.wordsInOrder
import crossy.ui.copy.Copy
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min

/** The play's device numbers beside the pacing's (crossy.store.endgame.PlayNumbers.ANDROID). */
internal object PlayFeel {
    /** Travel to a stepped pick, on the app's chrome settle curve (CrossyGrid's camera follow). */
    const val GLIDE_MS = 300L
    /** A held step button repeats after the first, then at the second. */
    const val STEP_REPEAT_FIRST_MS = 400L
    const val STEP_REPEAT_MS = 240L
    /** A tap on the board during play: under this long and this far. */
    const val TAP_MS = 250L
    const val TAP_DP = 10f
    /** A horizontal swipe on the log steps between picks from this far. */
    const val SWIPE_DP = 40f
    /** A log within this many pixels of a row's centre is at rest on it. */
    const val AT_REST_PX = 2.0
    /** A word opened this soon after a touch took the log from play still resumes play on close. */
    const val RESUME_WINDOW_MS = 700L
    /** The run-up to the first row. */
    const val RUN_UP_DP = 44f
    /** The fade at the log's top and bottom edges. */
    const val EDGE_FADE_DP = 28f
    /** The head's top margin. */
    const val HEAD_TOP_DP = 8f
    /** A row out of the line's reach is muted to this. */
    const val MUTED_ALPHA = 0.40f
}

/** The chrome spring's critically damped settle, x(t) = 1 - e^(-wt)(1 + wt), w = 2pi/response:
 *  the curve CrossyGrid's camera follow glides on, here over [PlayFeel.GLIDE_MS]. */
internal fun glideFraction(elapsedMs: Double): Double {
    if (elapsedMs <= 0) return 0.0
    val t = 2.0 * Math.PI / PlayFeel.GLIDE_MS * elapsedMs * 1.6
    val f = 1.0 - exp(-t) * (1.0 + t)
    return if (f >= 0.999) 1.0 else f
}

/**
 * Everything the play holds. One position: [y] is where the line sits on the log, and the board's
 * position is written in the same call that writes [y], from the same `drawnAt` or `boardAt`.
 */
@Stable
internal class PlayController(
    val log: PlayLog,
    val rows: List<LogRow>,
    val schedule: Schedule,
    val stage: StageState,
    val numbers: PlayNumbers,
) {
    val endRow = rows.size - 1
    val openable: List<RowWord> = wordsInOrder(rows)

    /** The log's rows as a screen reader reaches them (section 3), built once. */
    val spoken: List<EndgameSpokenRow> by lazy { EndgameSpokenRow.rows(rows) }

    /** Row centres on the log, in pixels from the log's top. Measured once laid out. */
    var centres = DoubleArray(rows.size)
        private set
    private val measured = BooleanArray(rows.size)
    var laidOut by mutableStateOf(false)
        private set
    var runUp = 132.0
    private var track: Track? = null
    private var trackFor: DoubleArray? = null

    /** Where the line sits on the log. */
    var y by mutableDoubleStateOf(0.0)
        private set

    /** The row in full ink. */
    var inked by mutableIntStateOf(endRow)
        private set

    var playing by mutableStateOf(false)
        private set

    /** The play second shown in the head ("0:31 left"); not the board's position. */
    var headSecond by mutableDoubleStateOf(0.0)
        private set

    /** The word in the detail, or null when the log has the bay. */
    var detail by mutableStateOf<RowWord?>(null)
        private set

    /** What the image of the board says. Set at rest and on a step, never per frame. */
    var boardLabel by mutableStateOf("")
        private set

    private var playhead = 0.0
    private var offset = 0.0
    var held = false
    private var tookAt = Long.MIN_VALUE / 2
    private var resume = false
    private var glide: Job? = null
    private var lastFrame = 0L

    /** A row's centre from layout. A changed centre after the first layout (a new font scale, a
     *  wrap) is a new set of centres, so the track is rebuilt and a log at rest keeps its row. */
    fun place(row: Int, centre: Double) {
        if (laidOut) {
            if (centres[row] == centre) return
            centres = centres.copyOf().also { it[row] = centre }
            if (!playing && glide == null) y = centres[inked.coerceIn(0, endRow)]
            return
        }
        centres[row] = centre
        measured[row] = true
        if (measured.all { it }) {
            laidOut = true
            land(endRow)
        }
    }

    // ---- Where the rows are drawn, for reading a tap (section 2.4) --------------------------------

    private val rowAt = arrayOfNulls<LayoutCoordinates>(rows.size)
    private val wordAt = Array(rows.size) { arrayOfNulls<LayoutCoordinates>((rows[it] as? LogRow.Word)?.words?.size ?: 0) }

    fun placeRow(row: Int, coords: LayoutCoordinates) {
        rowAt[row] = coords
    }

    fun placeWord(row: Int, word: Int, coords: LayoutCoordinates) {
        wordAt[row][word] = coords
    }

    /** The log as drawn, in its own space, read when a tap lands: each row's span and, in a word row,
     *  its words' frames. None until every row is laid out; a word row whose words are not all laid
     *  out has no frames, and opens its first word. */
    fun drawnRows(): List<EndgameTouch.DrawnRow>? = rows.indices.map { i ->
        val row = rowAt[i]?.takeIf { it.isAttached } ?: return null
        val top = row.positionInParent().y
        val words = if (rows[i] !is LogRow.Word) null else {
            val boxes = wordAt[i].map { w -> w?.takeIf { it.isAttached }?.let { row.localBoundingBoxOf(it, clipBounds = false) } }
            if (boxes.any { it == null }) emptyList()
            else boxes.map { b -> EndgameTouch.Frame(b!!.left, top + b.top, b.right, top + b.bottom) }
        }
        EndgameTouch.DrawnRow(top, top + row.size.height, words)
    }

    /** A clear tap's meaning: a word row opens the word, a sentence or the end row travels there. */
    fun tap(target: EndgameTouch.Target, scope: kotlinx.coroutines.CoroutineScope) = when (target) {
        is EndgameTouch.Target.Word -> openWord(target.row, target.word)
        is EndgameTouch.Target.Moment -> glideTo(target.row, scope)
    }

    /** The word at `word` in row `row`, if it has squares to show. */
    fun openWord(row: Int, word: Int) {
        val w = (rows.getOrNull(row) as? LogRow.Word)?.words?.getOrNull(word) ?: return
        if (w.cells.isNotEmpty()) openDetail(w)
    }

    private fun track(): Track {
        val t = track
        if (t != null && trackFor === centres) return t
        val built = buildTrack(schedule, centres, numbers.smooth, runUp)
        track = built
        trackFor = centres
        return built
    }

    // ---- Play ------------------------------------------------------------------------------------

    fun toggle() = if (playing) pause() else play()

    /** Play from where the log sits, on the schedule's clock; from the top on the finished board. */
    fun play() {
        if (!laidOut) return
        cancelGlide()
        var shown = y
        var u = playSecondAt(schedule, centres, shown, PlayFeel.AT_REST_PX, runUp)
        if (u >= schedule.total - 0.01) {
            u = 0.0
            shown = centres[0] - runUp
        }
        playhead = u
        // Where the log sat against where the path starts it. The difference melts away over the
        // first frames, and the board follows the log as drawn, so the two never part.
        offset = shown - track().y(u)
        held = false
        lastFrame = 0L
        stage.atRest = false
        playing = true
    }

    /** One frame of play at frame time `now` (nanos). */
    fun frame(now: Long) {
        val dt = if (lastFrame == 0L) 0.0 else min(0.1, (now - lastFrame) / 1e9)
        lastFrame = now
        if (!held) playhead += dt
        val at = playhead
        // The path is averaged either side of the moment, so the log settles on the last row half a
        // window after the schedule ends.
        if (at >= schedule.total + numbers.smooth / 2) {
            playing = false
            land(endRow)
            return
        }
        offset = if (abs(offset) < 0.05) 0.0 else offset * exp(-dt / 0.05)
        val d = drawnAt(schedule, log, track(), centres, at, runUp, offset)
        y = d.y
        // A row comes into full ink on the frame its centre reaches the line, which is the frame its
        // last letter lands.
        val crossed = rowCrossed(centres, d.y)
        if (crossed >= 0) inked = crossed
        // What is lit belongs to the row at rest under the line.
        stage.light(litCells(rows.getOrNull(d.rest)))
        headSecond = min(at, schedule.total)
        stage.show(d.pos, StageMotion.PLAY, now)
    }

    /** A touch, a step or a word takes the log, wherever play was. */
    fun grab(now: Long = System.currentTimeMillis()) {
        if (playing) {
            tookAt = now
            playing = false
            held = false
        }
        cancelGlide()
    }

    /** The play button's pause: the log comes to rest on the nearest row. */
    fun pause(scope: kotlinx.coroutines.CoroutineScope? = null) {
        grab()
        val row = rowNearest(centres, y)
        if (scope != null && abs(centres[row] - y) > PlayFeel.AT_REST_PX) glideTo(row, scope) else settled()
    }

    /** A tap on the board during play moves on. */
    fun skip() {
        if (playing) playhead = skipAhead(schedule, rows, playhead)
    }

    // ---- The log under a finger, and steps -------------------------------------------------------

    /** The finger moved the log by `by` pixels. No fade while the finger drives: the board is the
     *  scrub. */
    fun drag(by: Double) {
        if (!laidOut) return
        grab()
        y = (y + by).coerceIn(centres[0] - runUp, centres[endRow])
        inked = rowNearest(centres, y)
        stage.atRest = false
        stage.light(emptyList())
        headSecond = playSecondAt(schedule, centres, y, PlayFeel.AT_REST_PX, runUp)
        stage.show(boardAt(schedule, log, centres, y, PlayFeel.AT_REST_PX, runUp), StageMotion.INSTANT)
    }

    /** Where a fling should come to rest: the row nearest where it would have coasted. */
    fun snapTarget(projected: Double): Double =
        centres[rowNearest(centres, projected.coerceIn(centres[0], centres[endRow]))]

    /** The log has come to rest somewhere: light the row under the line if it sits on it. */
    fun settled() {
        val row = rowNearest(centres, y)
        val on = abs(centres[row] - y) <= PlayFeel.AT_REST_PX * 1.5
        if (on) {
            y = centres[row]
            inked = row
        }
        stage.light(if (on) litCells(rows[row]) else emptyList())
        stage.atRest = on && row == endRow && stage.pos >= log.count
        describe()
    }

    /** Put a row under the line at once, with the board at its moment. */
    fun land(row: Int) {
        cancelGlide()
        y = centres[row]
        inked = row
        stage.show(schedule.at[row], StageMotion.INSTANT)
        headSecond = if (row == endRow) 0.0 else schedule.legs[row].arrive
        stage.light(litCells(rows[row]))
        stage.atRest = row == endRow
        describe()
    }

    /** Travel to a row over the glide, the board following the log all the way. */
    fun glideTo(row: Int, scope: kotlinx.coroutines.CoroutineScope) {
        grab()
        val from = y
        val to = centres[row]
        if (abs(to - from) < PlayFeel.AT_REST_PX) {
            land(row)
            return
        }
        stage.atRest = false
        stage.light(emptyList())
        glide = scope.launch {
            var start = 0L
            while (true) {
                val now = withFrameNanos { it }
                if (start == 0L) start = now
                val f = glideFraction((now - start) / 1e6)
                if (f >= 1.0) break
                y = from + (to - from) * f
                inked = rowNearest(centres, y)
                headSecond = playSecondAt(schedule, centres, y, PlayFeel.AT_REST_PX, runUp)
                stage.show(boardAt(schedule, log, centres, y, 0.0, runUp), StageMotion.PLAY, now)
            }
            glide = null
            land(row)
        }
    }

    private fun cancelGlide() {
        glide?.cancel()
        glide = null
    }

    /** Step between picks: a button or a swipe travels there, a key or a screen reader lands. */
    fun step(direction: Int, travel: Boolean, scope: kotlinx.coroutines.CoroutineScope): Int {
        val target = stepRow(rows, maxOf(0, inked), direction)
        if (travel) glideTo(target, scope) else {
            grab()
            land(target)
        }
        return target
    }

    private fun describe() {
        boardLabel = Copy.endgame.board.moment(
            time = clockDigits(log.toSeconds(stage.pos)),
            placed = log.placedAt(log.indexAt(stage.pos)),
            total = playable,
        )
    }

    var playable = 0

    // ---- The word detail -------------------------------------------------------------------------

    fun openDetail(word: RowWord) {
        if (detail == null) {
            resume = playing || System.currentTimeMillis() - tookAt < PlayFeel.RESUME_WINDOW_MS
            grab()
            stage.atRest = false
        }
        detail = word
    }

    fun closeDetail() {
        if (detail == null) return
        detail = null
        // The board goes back to the log's moment, and play goes on if it was on.
        stage.clearOverride()
        stage.light(emptyList())
        stage.show(boardAt(schedule, log, centres, y, PlayFeel.AT_REST_PX, runUp), StageMotion.INSTANT)
        if (resume) play() else settled()
    }

    private var lastCell: Int? = null

    /** A square's word: the across word first, the same square again for the down word. */
    fun openAt(cell: Int) {
        val here = openable.filter { cell in it.cells }
        val across = here.firstOrNull { it.clue.direction == crossy.protocol.Direction.ACROSS } ?: here.firstOrNull() ?: return
        val other = here.firstOrNull { it != across }
        val again = lastCell == cell && detail?.let { wordKey(it.clue) == wordKey(across.clue) } == true
        lastCell = cell
        openDetail(if (again && other != null) other else across)
    }
}

/** "plays in 0:48" at the top or the end, "0:31 left" anywhere else. */
internal fun playLeftLine(schedule: Schedule, u: Double): String {
    val remaining = schedule.total - u
    return if (u <= 0.01 || remaining <= 0.01) Copy.endgame.play.length(time = clockDigits(schedule.total))
    else Copy.endgame.play.left(time = clockDigits(remaining))
}

/** The bay of the play: the log's head, then the log, or a word's detail in their place. */
@OptIn(ExperimentalLayoutApi::class)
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
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val muted = tokens.number.toColor()
    val scope = rememberCoroutineScope()
    val view = LocalView.current
    val density = LocalDensity.current
    controller.runUp = with(density) { PlayFeel.RUN_UP_DP.dp.toPx().toDouble() }
    controller.playable = playable

    // The play's frame loop: one drawnAt a frame while play runs.
    LaunchedEffect(controller.playing) {
        while (controller.playing) withFrameNanos { controller.frame(it) }
    }

    fun announce(row: Int) {
        val r = controller.rows.getOrNull(row) ?: return
        // While play runs nothing is announced; a step says its sentence, politely.
        val line = if (r is LogRow.Pick) r.pick.text else Copy.endgame.log.finished
        view.announceForAccessibility(line)
    }

    fun step(direction: Int, travel: Boolean) {
        val target = controller.step(direction, travel, scope)
        onStepTick()
        announce(target)
    }

    Box(modifier = modifier.semantics { isTraversalGroup = true }) {
        val detail = controller.detail
        // The log stays composed beneath the detail, hidden and inert.
        Column(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = if (detail == null) 1f else 0f }
                .then(if (detail == null) Modifier else Modifier.clearAndSetSemantics {}),
        ) {
            PlayHead(controller, ground, playable, onToggle = {
                if (controller.playing) controller.pause(scope) else controller.play()
            }, onStep = { dir, travel -> step(dir, travel) })
            PlayLogView(
                controller, people, ground, ink, muted,
                onStep = { step(it, true) },
                // A screen reader's sentence or end row lands at once, and says its sentence.
                onMoment = { row ->
                    controller.grab()
                    controller.land(row)
                    announce(row)
                },
                modifier = Modifier.weight(1f),
            )
        }
        if (detail != null) {
            WordDetail(
                word = detail,
                clueText = words[wordKey(detail.clue)]?.text.orEmpty(),
                log = controller.log,
                stage = controller.stage,
                people = people,
                picks = crossy.store.endgame.picksOfWord(picks, words[wordKey(detail.clue)] ?: crossy.store.endgame.GridWord(detail.clue, detail.cells)),
                ground = ground,
                sweep = true,
                backLabel = Copy.endgame.word.back,
                onClose = { controller.closeDetail() },
                modifier = Modifier.fillMaxSize(),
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
) {
    val tokens = ground.tokens
    val log = controller.log
    val pos = controller.stage.pos
    val clock = clockDigits(log.toSeconds(pos))
    val placed = log.placedAt(log.indexAt(pos))
    val scope = rememberCoroutineScope()
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = PlayFeel.HEAD_TOP_DP.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RoundControl(
            glyph = if (controller.playing) Glyph.PAUSE else Glyph.PLAY,
            label = if (controller.playing) Copy.endgame.play.pause else Copy.endgame.play.start,
            ground = ground,
            filled = true,
            diameter = 44.dp,
            onClick = onToggle,
        )
        HoldRepeatControl(Glyph.PREVIOUS, Copy.endgame.step.previous, ground, scope) { travel -> onStep(-1, travel) }
        HoldRepeatControl(Glyph.NEXT, Copy.endgame.step.next, ground, scope) { travel -> onStep(1, travel) }
        Spacer(Modifier.weight(1f))
        Column(horizontalAlignment = Alignment.End) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(clock, style = EndgameType.clock, color = tokens.ink.toColor())
                Spacer(Modifier.width(10.dp))
                Text(
                    Copy.endgame.play.placed(placed = placed, total = playable),
                    style = EndgameType.small,
                    color = tokens.number.toColor(),
                    modifier = Modifier.padding(bottom = 3.dp),
                )
            }
            Text(playLeftLine(controller.schedule, controller.headSecond), style = EndgameType.small, color = tokens.number.toColor())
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
    Box(
        modifier = Modifier
            .size(48.dp)
            .semantics {
                contentDescription = label
                role = Role.Button
                onClick { onStep(false); true }
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown()
                    onStep(true)
                    val repeat = scope.launch {
                        delay(PlayFeel.STEP_REPEAT_FIRST_MS)
                        while (true) {
                            onStep(true)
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

/** The log: its rows on a float translation past the fixed line. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlayLogView(
    controller: PlayController,
    people: EndgamePeople,
    ground: GridGround,
    ink: Color,
    muted: Color,
    onStep: (Int) -> Unit,
    onMoment: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val decay = rememberSplineBasedDecay<Float>()
    val scrollable = rememberScrollableState { delta ->
        controller.drag(-delta.toDouble())
        delta
    }
    val fling = remember(controller, decay) {
        object : FlingBehavior {
            override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
                val coast = decay.calculateTargetValue(0f, initialVelocity)
                val target = controller.snapTarget(controller.y - coast)
                var last = controller.y.toFloat()
                animate(
                    initialValue = last,
                    targetValue = target.toFloat(),
                    initialVelocity = -initialVelocity,
                    animationSpec = spring(dampingRatio = 1f, stiffness = 260f),
                ) { value, _ ->
                    scrollBy(-(value - last))
                    last = value
                }
                controller.settled()
                return 0f
            }
        }
    }
    val swipePx = with(density) { PlayFeel.SWIPE_DP.dp.toPx() }
    val tapSlop = with(density) { PlayFeel.TAP_DP.dp.toPx() }
    val fadePx = with(density) { PlayFeel.EDGE_FADE_DP.dp.toPx() }
    val canvas = tokens.canvas.toColor()
    var viewport by remember { mutableIntStateOf(0) }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .clipToBounds()
            .onSizeChanged { viewport = it.height }
            // After the board, a screen reader reaches the log before the controls (section 3).
            .semantics {
                isTraversalGroup = true
                traversalIndex = -1f
            }
            // A press on the log takes it over at once and pauses play.
            .pointerInput(controller) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    if (controller.playing) controller.grab()
                }
            }
            // The log's one gesture (section 2.4). The scroller and the swipe below take a drag past
            // touch slop wherever it starts and consume it; this reads what is left after them, so a
            // touch they took never acts. Only a clear tap acts, read from where the rows are drawn
            // when the finger landed: anywhere on a word row opens the word nearest it, a sentence or
            // the end row travels there.
            .pointerInput(controller, tapSlop) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val logY = controller.y
                    val (up, travel, taken) = awaitLogRelease(down)
                    if (up == null || taken) return@awaitEachGesture
                    if (!EndgameTouch.isTap(travel, up.uptimeMillis - down.uptimeMillis, tapSlop)) return@awaitEachGesture
                    val drawn = controller.drawnRows() ?: return@awaitEachGesture
                    val y = EndgameTouch.logY(down.position.y, size.height * LINE.toFloat(), logY)
                    EndgameTouch.target(down.position.x, y, drawn)?.let { controller.tap(it, scope) }
                }
            }
            .pointerInput(controller) {
                var dx = 0f
                detectHorizontalDragGestures(
                    onDragStart = { dx = 0f },
                    onDragEnd = { if (abs(dx) >= swipePx) onStep(if (dx < 0) 1 else -1) },
                ) { change, amount ->
                    dx += amount
                    change.consume()
                }
            }
            .scrollable(scrollable, Orientation.Vertical, flingBehavior = fling)
            .drawWithContent {
                drawContent()
                // The edges fade into the ground, so rows arrive and leave rather than being cut.
                drawRect(Brush.verticalGradient(listOf(canvas, canvas.copy(alpha = 0f)), 0f, fadePx), size = Size(size.width, fadePx))
                drawRect(
                    Brush.verticalGradient(listOf(canvas.copy(alpha = 0f), canvas), size.height - fadePx, size.height),
                    topLeft = Offset(0f, size.height - fadePx),
                    size = Size(size.width, fadePx),
                )
            },
    ) {
        val lineY = viewport * LINE
        // The rows as drawn: ink only. A screen reader reaches them through SpokenLog.
        Column(
            modifier = Modifier
                .fillMaxWidth()
                // Every row at its own height: the log is taller than its window, and a Column held
                // to the window would squeeze the rows past its foot to nothing.
                .wrapContentHeight(align = Alignment.Top, unbounded = true)
                .graphicsLayer {
                    translationY = (lineY - controller.y).toFloat()
                    alpha = if (controller.laidOut) 1f else 0f
                },
        ) {
            controller.rows.forEachIndexed { i, row ->
                LogRowView(
                    row = row,
                    index = i,
                    controller = controller,
                    people = people,
                    ground = ground,
                    ink = ink,
                    muted = muted,
                    modifier = Modifier.onPlaced { coords ->
                        controller.placeRow(i, coords)
                        controller.place(i, coords.positionInParent().y + coords.size.height / 2.0)
                    },
                )
            }
        }
        // The line: two short ticks at the log's edges, 60 percent of the way down. It never moves.
        val tick = tokens.ink.toColor().copy(alpha = 0.55f)
        Box(
            Modifier
                .fillMaxSize()
                .drawWithContent {
                    val yLine = size.height * LINE.toFloat()
                    val len = 10.dp.toPx()
                    val w = 2.dp.toPx()
                    drawRoundRect(tick, Offset(0f, yLine - w / 2), Size(len, w), androidx.compose.ui.geometry.CornerRadius(w / 2))
                    drawRoundRect(tick, Offset(size.width - len, yLine - w / 2), Size(len, w), androidx.compose.ui.geometry.CornerRadius(w / 2))
                },
        )
        // Above the drawn log, so nothing covers it from a screen reader.
        SpokenLog(controller, onMoment)
    }
}

/** A touch on the log, to its end: the release (null if cancelled), the farthest the finger went,
 *  and whether the scroller or the swipe took it. Read on the final pass, after both have had it. */
private data class LogRelease(val up: PointerInputChange?, val travel: Float, val taken: Boolean)

private suspend fun AwaitPointerEventScope.awaitLogRelease(down: PointerInputChange): LogRelease {
    var travel = 0f
    // A press the scroller kept for itself, to stop a fling, is no tap.
    var taken = down.isConsumed
    while (true) {
        val change = awaitPointerEvent(PointerEventPass.Final).changes.firstOrNull { it.id == down.id }
            ?: return LogRelease(null, travel, taken)
        travel = maxOf(travel, (change.position - down.position).getDistance())
        if (change.pressed && change.isConsumed) taken = true
        if (!change.pressed) return LogRelease(change, travel, taken)
    }
}

/** The log as a screen reader reaches it (section 3): every row one element, in the log's order. A
 *  word row names its words and opens the first; each further word is a named action. A sentence row
 *  or the end row reads its time and sentence, and lands there. Each element is an equal slice of the
 *  log's window, so a log of any length stays on screen and in reach (an element drawn past the
 *  window's clip is hidden from a screen reader). It draws nothing and takes no touch. */
@Composable
private fun SpokenLog(controller: PlayController, onMoment: (Int) -> Unit) {
    Column(Modifier.fillMaxSize()) {
        for (row in controller.spoken) {
            fun activate(word: Int) = when (row.kind) {
                EndgameSpokenRow.Kind.WORD -> controller.openWord(row.row, word)
                EndgameSpokenRow.Kind.MOMENT -> onMoment(row.row)
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .clearAndSetSemantics {
                        contentDescription = row.label
                        role = Role.Button
                        onClick { activate(0); true }
                        if (row.actions.isNotEmpty()) {
                            customActions = row.actions.map { a -> CustomAccessibilityAction(a.name) { activate(a.word); true } }
                        }
                    },
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LogRowView(
    row: LogRow,
    index: Int,
    controller: PlayController,
    people: EndgamePeople,
    ground: GridGround,
    ink: Color,
    muted: Color,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    Row(
        modifier = modifier
            // Drawn only: the log's one gesture reads a tap from where this row and its words are
            // drawn, and SpokenLog stands in for the row with a screen reader.
            .clearAndSetSemantics {}
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .graphicsLayer { alpha = if (controller.inked == index) 1f else PlayFeel.MUTED_ALPHA }
            .padding(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = if (row is LogRow.Pick) Alignment.Top else Alignment.CenterVertically,
    ) {
        Text(
            clockDigits(row.t),
            style = EndgameType.time,
            color = muted,
            modifier = Modifier
                .widthIn(min = 52.dp)
                .padding(top = if (row is LogRow.Pick) 3.dp else 0.dp)
                .clearAndSetSemantics {},
        )
        when (row) {
            is LogRow.Word -> FlowRow(
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                row.words.forEachIndexed { w, word ->
                    Row(
                        modifier = Modifier
                            .onPlaced { controller.placeWord(index, w, it) }
                            .heightIn(min = 28.dp)
                            .clip(RoundedCornerShape(6.dp)),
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
