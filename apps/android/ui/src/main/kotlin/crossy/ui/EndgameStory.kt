// Story, the word view (design/post-game/ENDGAME-SURFACE.md section 5), Android's take on iOS's sheet
// in the bay the log leaves: a quiet pager head ("‹ 7 Down ›" and a close), the clue as the title and
// the word's times under it, a play button and the tape (the Steady replay's time axis), then one row
// per go at the word, the word's counts and the pick that names it. The data is :store's WordStory;
// this only draws it and runs its clock.
//
// The board shows the finished board with the word lit strongly; opening runs the replay from the
// top. A tap on a row plays its go and pauses at its end; play then goes on to the word's end. A thumb
// on the tape runs the board, squares changing without a fade. The pager walks the ring of words in
// the order the log meets them. Under Reduce Motion or TalkBack the word opens whole and a row tap
// lands on its go's end. The speed control's choice scales play seconds here too.
//
// With a TV paired, while the open word is up on the TV (RoomFollower.folds), Story folds
// (apps/web/src/party/remote/WORD-ON-TV.md): the head keeps the word's name, the pager, Show again
// and Close, and the clue and its times under them; Story's own close steps aside for the TV's; play,
// the tape and the rows give way to the room's play key alone, and the word's replay here stops with
// the word whole. A turn of the page sends the new word up (RoomFollower.turned). The page comes
// back when the fold ends.

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.ClueRef
import crossy.protocol.EndgameKeystroke
import crossy.store.endgame.PlayLog
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowReplay
import crossy.store.endgame.RowWord
import crossy.store.endgame.StoryNumbers
import crossy.store.endgame.StoryParts
import crossy.store.endgame.StoryRows
import crossy.store.endgame.StoryState
import crossy.store.endgame.TapeLayout
import crossy.store.endgame.WordRing
import crossy.store.endgame.WordStory
import crossy.store.endgame.clockDigits
import crossy.ui.copy.Copy
import kotlin.math.roundToInt

/** What Story says (iOS EndgameStoryText). */
internal object StoryText {
    /** The word's labelled times: its first letter, when the log has it finished, and its last
     *  keystroke if anyone touched it after that and the clock reads it differently. */
    fun times(story: WordStory, clock: (Double) -> String = ::clockDigits): String {
        val parts = ArrayList<String>()
        story.firstAt?.let { parts += Copy.endgame.word.firstLetter(time = clock(it)) }
        val finished = story.finishedAt?.let(clock)
        if (finished != null) parts += Copy.endgame.word.finishedAt(time = finished)
        val last = story.lastAt?.let(clock)
        if (story.changedAfterFinish && last != null && last != finished) parts += Copy.endgame.word.lastChange(time = last)
        return parts.joinToString(" · ")
    }

    /** A row's time: one go's, or the span of the goes merged into it. It says no count. */
    fun rowTime(row: StoryRows.Row, clock: (Double) -> String = ::clockDigits): String =
        if (row.merged) Copy.endgame.word.span(first = clock(row.at), last = clock(row.last)) else clock(row.at)

    /** A name to show: the roster's, unless it is blank. */
    fun shown(name: String?): String? = name?.takeIf { it.isNotBlank() }

    /** A go's stamp over the playhead: its time, and who. */
    fun stamp(time: String, name: String?): String = shown(name)?.let { Copy.endgame.word.stamp(time = time, name = it) } ?: time

    /** The play button's spoken label: Pause while anything plays; part way through, Resume; at the
     *  top or with the word whole, Replay. */
    fun playLabel(running: Boolean, step: Int, count: Int, label: String): String = when {
        running -> Copy.endgame.word.pauseReplay
        step in 1 until count -> Copy.endgame.word.resumeReplay
        else -> Copy.endgame.word.replay(label = label)
    }

    /** What a screen reader says for the head: the word's name, then its clue. */
    fun heading(label: String, clue: String?): String =
        if (clue.isNullOrEmpty()) label else Copy.endgame.word.heading(label = label, clue = clue)

    /** A row's spoken label (endgame.word.row): its time and what the go left in the word. It names
     *  nobody, also where the row shows a name. */
    fun rowSpoken(row: StoryRows.Row, clock: (Double) -> String = ::clockDigits): String {
        val typed = row.marks.filterIsInstance<WordStory.Mark.Typed>()
        val right = typed.filter { it.correct }.joinToString(" ") { it.letter }
        val wrong = typed.filter { !it.correct }
        val erased = row.marks.filterIsInstance<WordStory.Mark.Erased>().joinToString(" ") { it.letter }
        val changes = buildList {
            if (right.isNotEmpty()) add(Copy.endgame.word.rowTyped(letters = right))
            if (wrong.isNotEmpty()) add(Copy.endgame.word.rowWrong(count = wrong.size, letters = wrong.joinToString(" ") { it.letter }))
            if (erased.isNotEmpty()) add(Copy.endgame.word.rowErased(letters = erased))
        }.ifEmpty { listOf(Copy.endgame.word.rowSame) }
        return Copy.endgame.word.row(time = rowTime(row, clock), changes = changes.reduce { a, b -> Copy.endgame.sentenceJoin(before = a, after = b) })
    }

    /** The tape's spoken value: how many keystrokes have landed, and the time of the last. */
    fun scrubValue(step: Int, keys: List<EndgameKeystroke>): String =
        if (step <= 0) Copy.endgame.word.scrubStart
        else Copy.endgame.word.scrubValue(landed = step, total = keys.size, time = clockDigits(keys[minOf(step, keys.size) - 1].atSeconds))
}

/** The word's squares as they stand once `step` of its keystrokes have landed. */
internal fun standingAt(keys: List<EndgameKeystroke>, cells: List<Int>, step: Int): Map<Int, EndgameKeystroke?> {
    val out = HashMap<Int, EndgameKeystroke?>()
    for (c in cells) out[c] = null
    for (i in 0 until minOf(step, keys.size)) {
        val e = keys[i]
        out[e.cell] = if (e.value == null) null else e
    }
    return out
}

@Composable
internal fun WordStoryView(
    word: RowWord,
    clue: AnnotatedString,
    parts: StoryParts,
    ring: WordRing?,
    log: PlayLog,
    stage: StageState,
    people: EndgamePeople,
    picks: List<RenderedPick>,
    ground: GridGround,
    // Play seconds a wall second: the speed control's choice.
    rate: Double,
    // Reduce Motion or TalkBack: the word opens whole and a row tap lands on its go's end.
    instant: Boolean,
    onMove: (ClueRef, Int) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    tvControl: WordControl? = null,
    onTv: (WordKey) -> Unit = {},
    /** The word is up on the TV: only the word's controls, the clue, and the room's play key in place
     *  of play and the tape. */
    folded: Boolean = false,
    /** The room's play key, while [folded]: it plays the room on, which takes the word down. */
    onPlayRoom: () -> Unit = {},
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val muted = tokens.number.toColor()
    val story = parts.story
    val keys = story.keys
    val count = parts.count
    val clock = parts.clock
    val label = Copy.solve.clueName(number = word.clue.number, direction = directionWire(word.clue.direction))

    // The reference clock, in seconds, from the frame clock.
    var now by remember { mutableDoubleStateOf(System.nanoTime() / 1e9) }
    var state by remember(word) {
        mutableStateOf(if (instant || count == 0) StoryState.opening(now).rest() else StoryState.opening(now, rate))
    }
    var thumb by remember(word) { mutableStateOf(false) }
    val currentRate by rememberUpdatedState(rate)
    LaunchedEffect(rate) { state = state.retime(rate, now) }

    BackHandler(onBack = onClose)
    // Up on the TV: the word's replay here stops and the word stands whole, as the TV plays its tries.
    LaunchedEffect(folded) { if (folded && state.running) state = state.rest() }

    // The frame loop: while a replay runs, every frame reads the clock and settles a run that is done.
    LaunchedEffect(word, state.running) {
        while (state.running) {
            withFrameNanos { t ->
                now = t / 1e9
                if (state.done(now, clock)) state = state.settle()
            }
        }
    }

    val step = state.step(now, clock, count)
    // The board: the finished board, the word lit strongly, its squares as they stand at the step. One
    // step forward paints that keystroke with the play's flash; anything else sets them at once.
    var shownStep by remember(word) { mutableIntStateOf(-1) }
    LaunchedEffect(word) {
        stage.show(log.count.toDouble(), StageMotion.INSTANT)
        stage.light(word.cells, heavy = true)
    }
    LaunchedEffect(word, step) {
        if (shownStep >= 0 && step == shownStep + 1 && !thumb) {
            val e = keys[step - 1]
            var before: EndgameKeystroke? = null
            for (k in step - 2 downTo 0) if (keys[k].cell == e.cell) { before = keys[k]; break }
            val flash = before?.value != null && (e.value == null || before.userId != e.userId)
            stage.paint(e.cell, if (e.value == null) null else e, if (flash) e.userId else null)
        } else {
            stage.overrideAll(standingAt(keys, word.cells, step))
        }
        shownStep = step
    }

    val atRest = state.atRest(now, clock, count)
    val marked = parts.rows.marked(step, state.replaying, atRest, story)
    val playLabel = StoryText.playLabel(state.running, step, count, label)

    Column(
        modifier = modifier
            .background(tokens.canvas.toColor())
            .semantics { paneTitle = label }
            .padding(horizontal = 12.dp)
            .padding(top = 2.dp, bottom = 6.dp),
    ) {
        // The head's first line: the quiet pager, a TV action where there is one, and the close.
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            if (ring != null) {
                PagerChevron(left = true, label = Copy.endgame.word.previous(label = clueLabel(ring.previous)), color = muted) {
                    onMove(ring.previous, -1)
                }
            }
            Text(
                label,
                color = muted,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                modifier = Modifier.clearAndSetSemantics {},
            )
            if (ring != null) {
                PagerChevron(left = false, label = Copy.endgame.word.next(label = clueLabel(ring.next)), color = muted) {
                    onMove(ring.next, 1)
                }
            }
            if (tvControl != null) {
                Spacer(Modifier.width(6.dp))
                TvWordAction(tvControl, label, ground, onKey = onTv)
            }
            Spacer(Modifier.weight(1f))
            // Up on the TV the close steps aside: Close beside the name is the TV's.
            if (!folded) CloseButton(Copy.endgame.word.close(label = label), muted, onClose)
        }
        // The title and the word's times.
        Column(
            Modifier
                .padding(horizontal = 8.dp)
                .semantics(mergeDescendants = true) { heading(); contentDescription = StoryText.heading(label, clue.text) },
        ) {
            Text(clue.ifEmpty { AnnotatedString(label) }, color = ink, style = EndgameType.caption)
            val times = StoryText.times(story)
            if (times.isNotEmpty()) {
                Text(times, color = muted, style = EndgameType.small, modifier = Modifier.padding(top = 2.dp))
            }
        }
        if (folded) {
            // The room's play key alone, under the clue; the page is folded away. It always reads as
            // play: playing the room takes the word down.
            Box(Modifier.fillMaxWidth().padding(top = 10.dp), contentAlignment = Alignment.Center) {
                RoundControl(
                    glyph = Glyph.PLAY,
                    label = Copy.endgame.play.start,
                    ground = ground,
                    filled = true,
                    diameter = 44.dp,
                    onClick = onPlayRoom,
                )
            }
            return@Column
        }
        // Play and the tape.
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
            RoundControl(
                glyph = if (state.running) Glyph.PAUSE else Glyph.PLAY,
                label = playLabel,
                ground = ground,
                filled = true,
                diameter = 40.dp,
                onClick = {
                    state = if (state.running) state.hold(step) else state.play(count, now, currentRate)
                },
            )
            Spacer(Modifier.width(8.dp))
            Tape(
                story = story,
                beat = clock.beatRatio,
                position = state.position(now, clock, count),
                atRest = atRest,
                closesAt = state.closesAt,
                leavesFrom = state.leavesFrom,
                held = state.head,
                people = people,
                ground = ground,
                spoken = StoryText.scrubValue(step, keys),
                step = step,
                onScrub = { x, step, down ->
                    thumb = down
                    state = state.hold(step, head = x)
                },
                modifier = Modifier.weight(1f).height(40.dp),
            )
        }
        // The page: the rows, the counts and the pick that names the word.
        val scroll = rememberScrollState()
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(scroll)
                .padding(top = 6.dp)
                .semantics { contentDescription = Copy.endgame.word.history },
        ) {
            picks.firstOrNull()?.let {
                PickCaption(it, people, ink, style = EndgameType.caption.copy(fontSize = 15.sp, lineHeight = 21.sp), modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
            }
            val times = parts.rows.rows.map { StoryText.rowTime(it) }
            val timeWidth = rememberTimeColumn(times)
            parts.rows.rows.forEachIndexed { index, row ->
                val played = step > row.range.first || atRest
                StoryRowView(
                    row = row,
                    time = times[index],
                    timeWidth = timeWidth,
                    marked = marked == index,
                    played = played,
                    people = people,
                    ground = ground,
                    spoken = StoryText.rowSpoken(row),
                    onTap = {
                        val go = RowReplay.of(row, clock)
                        state = state.tap(go, instant, now, currentRate).first
                    },
                )
            }
            Text(
                listOf(
                    Copy.endgame.word.squares(count = word.cells.size),
                    Copy.endgame.word.typed(count = story.typed),
                    Copy.endgame.word.people(count = story.people),
                ).joinToString("  ·  "),
                style = EndgameType.small,
                color = muted,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
            )
        }
    }
}

private fun clueLabel(clue: ClueRef): String = Copy.solve.clueName(number = clue.number, direction = directionWire(clue.direction))

@Composable
private fun PagerChevron(left: Boolean, label: String, color: androidx.compose.ui.graphics.Color, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clickable(remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(8.dp, 14.dp)) {
            val w = size.width
            val h = size.height
            val a = if (left) w else 0f
            val b = if (left) 0f else w
            drawLine(color, Offset(a, 0f), Offset(b, h / 2), 1.8.dp.toPx(), StrokeCap.Round)
            drawLine(color, Offset(b, h / 2), Offset(a, h), 1.8.dp.toPx(), StrokeCap.Round)
        }
    }
}

@Composable
private fun CloseButton(label: String, color: androidx.compose.ui.graphics.Color, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clickable(remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(12.dp)) {
            val s = size.width
            drawLine(color, Offset(0f, 0f), Offset(s, s), 1.8.dp.toPx(), StrokeCap.Round)
            drawLine(color, Offset(s, 0f), Offset(0f, s), 1.8.dp.toPx(), StrokeCap.Round)
        }
    }
}

/** One column for every row's time: as wide as the widest line any of them sets. */
@Composable
private fun rememberTimeColumn(times: List<String>): Dp {
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val density = LocalDensity.current
    val style = EndgameType.time
    return remember(times, density) {
        val widest = times.flatMap { StoryRows.linesOfTime(it) }.maxOfOrNull { measurer.measure(it, style).size.width } ?: 0
        with(density) { widest.toDp() } + 2.dp
    }
}

/** One go at the word: its time in a column, the word as the go left it in the board's own squares,
 *  and who. The marked row is in full ink; rows not played yet stand at AHEAD. */
@Composable
private fun StoryRowView(
    row: StoryRows.Row,
    time: String,
    timeWidth: Dp,
    marked: Boolean,
    played: Boolean,
    people: EndgamePeople,
    ground: GridGround,
    spoken: String,
    onTap: () -> Unit,
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val alpha = if (played) 1f else StoryNumbers.AHEAD.toFloat()
    val colour = people.colorOf(row.userId).toColor()
    val currentTap by rememberUpdatedState(onTap)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(10.dp))
            .background(if (marked) tokens.cell.toColor() else androidx.compose.ui.graphics.Color.Transparent)
            .pointerInput(Unit) { detectTapGestures { currentTap() } }
            .semantics(mergeDescendants = true) {
                contentDescription = spoken
                role = Role.Button
                selected = marked
                onClick { currentTap(); true }
            }
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.width(timeWidth).clearAndSetSemantics {}) {
            for (line in StoryRows.linesOfTime(time)) {
                Text(line, style = EndgameType.time, color = (if (marked) ink else tokens.number.toColor()).copy(alpha = alpha))
            }
        }
        Spacer(Modifier.width(10.dp))
        BoxWithConstraints(Modifier.weight(1f).clearAndSetSemantics {}) {
            val n = row.marks.size.coerceAtLeast(1)
            val square = minOf(26.dp, (maxWidth - 92.dp) / n)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.alpha(alpha)) {
                    for (mark in row.marks) {
                        when (mark) {
                            WordStory.Mark.Empty -> StageSquare("", null, null, square, ground)
                            is WordStory.Mark.Stands -> StageSquare(mark.letter, null, null, square, ground, inkAlpha = StoryNumbers.REST_INK.toFloat())
                            is WordStory.Mark.Typed -> StageSquare(
                                mark.letter,
                                wash = if (mark.correct) colour else null,
                                ring = if (!mark.correct) colour else null,
                                size = square,
                                ground = ground,
                            )
                            is WordStory.Mark.Erased -> StageSquare(mark.letter, null, null, square, ground, gone = true, inkAlpha = 0.5f)
                        }
                    }
                }
                Spacer(Modifier.width(10.dp))
                Box(Modifier.size(8.dp).clip(CircleShape).background(colour.copy(alpha = alpha)))
                StoryText.shown(people.nameOf(row.userId))?.let { name ->
                    Spacer(Modifier.width(6.dp))
                    Text(name, style = EndgameType.small, color = ink.copy(alpha = alpha), maxLines = 1, modifier = Modifier.widthIn(max = 80.dp))
                }
            }
        }
    }
}

/** The tape: one tick per keystroke in its typist's colour, cut into goes, ticks not played yet at
 *  TAPE_AHEAD, and the playhead. A thumb on it runs the board. */
@Composable
private fun Tape(
    story: WordStory,
    beat: Double,
    position: Double,
    atRest: Boolean,
    closesAt: Int?,
    leavesFrom: Int?,
    held: Float?,
    people: EndgamePeople,
    ground: GridGround,
    spoken: String,
    step: Int,
    onScrub: (x: Float, step: Int, down: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ink = ground.tokens.ink.toColor()
    val count = story.keys.size
    BoxWithConstraints(modifier) {
        val fit = maxWidth.value
        val layout = remember(story, fit, beat) { TapeLayout(story, fit, beat) }
        val head = layout.head(position, held, atRest, closesAt, leavesFrom)
        val currentScrub by rememberUpdatedState(onScrub)
        val colours = remember(story, people) { story.keys.map { people.colorOf(it.userId).toColor() } }
        val density = LocalDensity.current.density
        Canvas(
            Modifier
                .matchParentSize()
                .pointerInput(layout) {
                    detectHorizontalDragGestures(
                        onDragStart = { o -> val x = o.x / density; currentScrub(x, layout.stepAt(x), true) },
                        onDragEnd = { },
                        onDragCancel = { },
                    ) { change, _ ->
                        val x = (change.position.x / density).coerceIn(0f, layout.width)
                        currentScrub(x, layout.stepAt(x), true)
                    }
                }
                .semantics {
                    contentDescription = Copy.endgame.word.scrub
                    stateDescription = spoken
                    progressBarRangeInfo = ProgressBarRangeInfo(step.toFloat(), 0f..count.toFloat(), maxOf(0, count - 1))
                    setProgress { v ->
                        val s = v.roundToInt().coerceIn(0, count)
                        currentScrub(layout.barEnd(s), s, false)
                        true
                    }
                },
        ) {
            val tick = 24.dp.toPx().coerceAtMost(size.height)
            val top = (size.height - tick) / 2
            layout.ticks.forEachIndexed { i, t ->
                val lit = layout.played(i, head)
                drawRoundRect(
                    colours[i].copy(alpha = if (lit) 1f else StoryNumbers.TAPE_AHEAD.toFloat()),
                    topLeft = Offset(t.x.dp.toPx(), top),
                    size = Size(t.width.dp.toPx(), tick),
                    cornerRadius = CornerRadius(1.dp.toPx()),
                )
            }
            val x = head.dp.toPx()
            drawLine(ink, Offset(x, 0f), Offset(x, size.height), 2.dp.toPx(), StrokeCap.Round)
        }
    }
}
