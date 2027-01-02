// A word's detail (design/post-game/ENDGAME-SURFACE.md section 5): the word alone replays on the
// board with every try, wrong letters and erasures included, while its strip fills in step. Under it
// sit three counts and the first pick that belongs to the word. It is a detour: it takes the bay, the
// log stays composed beneath it, and one press (the back control, or the system back gesture)
// returns to where the log was.
//
// The strip shows who typed what by colour, as the board does. Its spoken form is one line of counts
// and never names who typed a wrong letter.

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.EndgameKeystroke
import crossy.store.endgame.PlayLog
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.clockDigits
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay

/** The word replay's timings (ENDGAME-SURFACE.md section 7, the web's values). */
internal object WordFeel {
    const val START_MS = 380L
    const val STEP_MS = 300L
    const val PAUSE_MS = 520L
    const val GAP_SECONDS = 60.0
    const val ARRIVE_MS = 180
    const val RISE_DP = 6f
    /** The most tries shown under a square before the rest become a count. */
    const val TRIES_SHOWN = 3
}

/** A square's history up to a step: what stands, and the tries before it, newest first. */
internal data class Tape(val standing: EndgameKeystroke?, val tries: List<Pair<EndgameKeystroke, Boolean>>)

internal fun tapeOf(evs: List<EndgameKeystroke>, cell: Int, step: Int): Tape {
    val tries = ArrayList<Pair<EndgameKeystroke, Boolean>>()
    var standing: EndgameKeystroke? = null
    for (i in 0 until step) {
        val e = evs[i]
        if (e.cell != cell) continue
        standing?.let { tries.add(0, it to (e.value == null)) }
        standing = if (e.value == null) null else e
    }
    return Tape(standing, tries)
}

@Composable
internal fun WordDetail(
    word: RowWord,
    clue: AnnotatedString,
    log: PlayLog,
    stage: StageState,
    people: EndgamePeople,
    picks: List<RenderedPick>,
    ground: GridGround,
    sweep: Boolean,
    backLabel: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    // Show on TV, or Close while this word is up, beside the word's name; null with no TV.
    tvControl: WordControl? = null,
    onTv: (WordKey) -> Unit = {},
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val muted = tokens.number.toColor()
    val label = Copy.solve.clueName(number = word.clue.number, direction = directionWire(word.clue.direction))
    val evs = remember(log, word) {
        val cells = word.cells.toSet()
        log.events.filter { it.cell in cells }
    }
    val typed = evs.count { it.value != null }
    val peopleCount = evs.map { it.userId }.toSet().size
    var step by remember(word) { mutableIntStateOf(evs.size) }
    var running by remember(word) { mutableStateOf(false) }
    var run by remember(word) { mutableIntStateOf(0) }

    BackHandler(onBack = onClose)

    // Opening a word, or moving to another, replays it; Replay starts it over.
    LaunchedEffect(word, run) {
        // The finished board, with the word lit strongly.
        stage.show(log.count.toDouble(), StageMotion.INSTANT)
        stage.light(word.cells, heavy = true)
        if (!sweep || evs.isEmpty()) {
            stage.overrideAll(emptyMap())
            running = false
            step = evs.size
            return@LaunchedEffect
        }
        stage.overrideAll(word.cells.associateWith { null })
        running = true
        step = 0
        delay(WordFeel.START_MS)
        for (i in evs.indices) {
            val e = evs[i]
            var before: EndgameKeystroke? = null
            for (k in i - 1 downTo 0) if (evs[k].cell == e.cell) { before = evs[k]; break }
            // The flash, as in play: a letter erased, or a keystroke on another person's letter.
            val flash = before != null && before.value != null && (e.value == null || before.userId != e.userId)
            stage.paint(e.cell, if (e.value == null) null else e, if (flash) e.userId else null)
            step = i + 1
            val next = evs.getOrNull(i + 1)
            // A long real gap before the next keystroke earns a beat of stillness.
            val gap = if (next != null) next.atSeconds - e.atSeconds else 0.0
            delay(WordFeel.STEP_MS + if (gap >= WordFeel.GAP_SECONDS) WordFeel.PAUSE_MS else 0L)
        }
        running = false
    }

    // The stepped list's word opens with a fade in place.
    val arrive = remember { Animatable(0f) }
    LaunchedEffect(Unit) { arrive.animateTo(1f, tween(WordFeel.ARRIVE_MS, easing = FastOutSlowInEasing)) }
    val rise = if (sweep) with(LocalDensity.current) { WordFeel.RISE_DP.dp.toPx() } else 0f

    val shown = if (step > 0) evs.getOrNull(step - 1) else null
    val facts = listOf(
        Copy.endgame.word.squares(count = word.cells.size),
        Copy.endgame.word.typed(count = typed),
        Copy.endgame.word.people(count = peopleCount),
    )
    val first = evs.firstOrNull()
    val last = evs.lastOrNull()

    Column(
        modifier = modifier
            .graphicsLayer {
                alpha = arrive.value
                translationY = (1 - arrive.value) * rise
            }
            .background(tokens.canvas.toColor())
            .semantics { paneTitle = label }
            .padding(horizontal = 20.dp)
            .padding(top = 10.dp, bottom = 8.dp),
    ) {
        // The head: the clue's name, its text on one line, and a time.
        Row(verticalAlignment = Alignment.Bottom) {
            Text(label, color = ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            if (tvControl != null) {
                Spacer(Modifier.width(10.dp))
                TvWordAction(tvControl, label, ground, onKey = onTv)
            }
            Spacer(Modifier.weight(1f))
            Text(
                when {
                    running && shown != null -> clockDigits(shown.atSeconds)
                    first != null && last != null -> Copy.endgame.word.span(first = clockDigits(first.atSeconds), last = clockDigits(last.atSeconds))
                    else -> ""
                },
                style = EndgameType.time,
                color = muted,
            )
        }
        if (clue.isNotEmpty()) {
            Text(clue, color = muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Column(
            modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Strip(word, evs, step, log, people, ground, Modifier.clearAndSetSemantics { contentDescription = facts.joinToString(", ") })
            Text(
                facts.joinToString("  ·  "),
                style = EndgameType.small,
                color = muted,
                modifier = Modifier.clearAndSetSemantics {},
            )
            picks.firstOrNull()?.let { PickCaption(it, people, ink, style = EndgameType.caption.copy(fontSize = 15.sp, lineHeight = 21.sp)) }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PillControl(Glyph.BACK, backLabel, ground, filled = false, onClick = onClose)
            if (sweep) {
                Spacer(Modifier.weight(1f))
                PillControl(
                    if (running) Glyph.REPLAY else Glyph.PLAY,
                    if (running) Copy.endgame.word.again else Copy.endgame.word.replay(label = label),
                    ground,
                    filled = true,
                    onClick = { run += 1 },
                )
            }
        }
    }
}

/** One column per square: the square as it stands at this step, then the tries before it. */
@Composable
private fun Strip(
    word: RowWord,
    evs: List<EndgameKeystroke>,
    step: Int,
    log: PlayLog,
    people: EndgamePeople,
    ground: GridGround,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val n = word.cells.size.coerceAtLeast(1)
        val gap = 4.dp
        val square: Dp = minOf(34.dp, (maxWidth - gap * (n - 1)) / n)
        val tryBox: Dp = square * 0.62f
        Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
            for (cell in word.cells) {
                val tape = tapeOf(evs, cell, step)
                val standing = tape.standing
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    val right = standing != null && standing.correct
                    val colour = people.colorOf(
                        when {
                            standing == null -> null
                            right -> log.ownerOf(cell) ?: standing.userId
                            else -> standing.userId
                        },
                    ).toColor()
                    StageSquare(
                        letter = standing?.value.orEmpty(),
                        wash = if (standing != null && right) colour else null,
                        ring = if (standing != null && !right) colour else null,
                        size = square,
                        ground = ground,
                    )
                    for ((t, erased) in tape.tries.take(WordFeel.TRIES_SHOWN)) {
                        val c = people.colorOf(t.userId).toColor()
                        StageSquare(
                            letter = t.value.orEmpty().take(1),
                            wash = if (t.correct) c else null,
                            ring = if (!t.correct) c else null,
                            size = tryBox,
                            ground = ground,
                            gone = erased,
                        )
                    }
                    if (tape.tries.size > WordFeel.TRIES_SHOWN) {
                        Text(
                            Copy.endgame.word.more(count = tape.tries.size - WordFeel.TRIES_SHOWN),
                            style = EndgameType.small.copy(fontSize = 10.sp),
                            color = tokens.number.toColor(),
                        )
                    }
                }
            }
        }
    }
}

/** A square drawn by the stage's rules, at any size: a wash if right, a ring if wrong. A try that
 *  was erased is struck through and dimmed. */
@Composable
internal fun StageSquare(
    letter: String,
    wash: androidx.compose.ui.graphics.Color?,
    ring: androidx.compose.ui.graphics.Color?,
    size: Dp,
    ground: GridGround,
    gone: Boolean = false,
    // The letter's ink: Story sets a letter a go left alone quiet (REST_INK) and an erased one at half.
    inkAlpha: Float = 1f,
) {
    val tokens = ground.tokens
    val unit = size / GridModule.UNIT
    Box(
        modifier = Modifier
            .size(size)
            .graphicsLayer { alpha = if (gone) 0.45f else 1f }
            .clip(RoundedCornerShape(unit * 2))
            .background(ground.board.cell.toColor())
            .border(0.5.dp, ground.board.gridLine.toColor(), RoundedCornerShape(unit * 2))
            .drawBehind {
                val u = this.size.width / GridModule.UNIT
                if (wash != null) drawRect(wash.copy(alpha = Stage.WASH_ALPHA))
                if (ring != null) {
                    val inset = Stage.RING_INSET * u
                    val stroke = Stage.RING_STROKE * u
                    drawRoundRect(
                        ring,
                        topLeft = Offset(inset + stroke / 2, inset + stroke / 2),
                        size = Size(this.size.width - 2 * inset - stroke, this.size.height - 2 * inset - stroke),
                        cornerRadius = CornerRadius(Stage.RING_RADIUS * u),
                        style = Stroke(stroke),
                    )
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        // The letters on the type ladder, as the board sets them (design/solve/REBUS.md R24).
        if (letter.isNotEmpty()) {
            val measurer = rememberTextMeasurer()
            val ink = tokens.ink.toColor().copy(alpha = inkAlpha)
            val weight = FontWeight(ground.glyphWeight)
            Box(
                Modifier.matchParentSize().drawBehind {
                    drawSquareValue(letter, 0f, 0f, unit = this.size.width / GridModule.UNIT) { line, sizePx, tracked ->
                        measurer.measure(
                            line,
                            squareValueStyle(ink, sizePx, weight, tracked) { it.toSp() }
                                .copy(textDecoration = if (gone) TextDecoration.LineThrough else null),
                        )
                    }
                },
            )
        }
    }
}

/** A pill control with a glyph and a label: Back and Replay in the word's detail. 48 dp tall. */
@Composable
internal fun PillControl(glyph: Glyph, label: String, ground: GridGround, filled: Boolean, onClick: () -> Unit) {
    val tokens = ground.tokens
    val face = if (filled) tokens.ink.toColor() else tokens.cell.toColor()
    val mark = if (filled) tokens.canvas.toColor() else tokens.ink.toColor()
    Box(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clickable(remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onClick)
            .semantics { role = Role.Button },
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .height(40.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(face)
                .then(if (filled) Modifier else Modifier.border(1.dp, tokens.gridLine.toColor(), RoundedCornerShape(20.dp)))
                .padding(start = 12.dp, end = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            GlyphIcon(glyph, mark, Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
            Text(label, color = mark, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
    }
}

/** Show on TV beside a word's name; while that word is up on the room's TVs, Show again, its glyph
 *  alone, and Close (web WordOnTv, iOS RoomWordTVButton). Show again plays the word's tries on the
 *  TV again. */
@Composable
internal fun TvWordAction(
    control: WordControl,
    label: String,
    ground: GridGround,
    /** Name the word on the face: a moment's word, lifted from the strip, where nothing beside it
     *  says which word it is. */
    named: Boolean = false,
    onKey: (WordKey) -> Unit,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        for (key in control.keys) {
            val spoken = when (key) {
                WordKey.SHOW -> Copy.endgame.remote.showOnTvSpoken(label = label)
                WordKey.AGAIN -> Copy.remote.word.againLabel(label = label)
                WordKey.CLOSE -> Copy.endgame.remote.closeOnTvSpoken(label = label)
            }
            CardAction(
                ground = ground,
                onClick = { onKey(key) },
                modifier = Modifier.semantics { contentDescription = spoken },
                icon = {
                    if (key == WordKey.AGAIN) AgainGlyph(Modifier.size(14.dp)) else TvGlyph(Modifier.size(14.dp))
                },
            ) {
                when (key) {
                    WordKey.SHOW -> Text(if (named) Copy.endgame.remote.liftOnTv(label = label) else Copy.endgame.remote.showOnTv)
                    WordKey.AGAIN -> Unit
                    WordKey.CLOSE -> Text(Copy.endgame.remote.closeOnTv)
                }
            }
        }
    }
}

/** Show again's glyph: a turn of the arrow, the core icon set's replay, drawn in the content colour. */
@Composable
internal fun AgainGlyph(modifier: Modifier = Modifier) {
    val tint = androidx.compose.material3.LocalContentColor.current
    androidx.compose.foundation.Canvas(modifier.clearAndSetSemantics {}) {
        val u = size.minDimension
        val w = u * 0.12f
        val inset = u * 0.16f
        drawArc(
            tint,
            startAngle = -60f,
            sweepAngle = 300f,
            useCenter = false,
            topLeft = androidx.compose.ui.geometry.Offset(inset, inset),
            size = androidx.compose.ui.geometry.Size(u - inset * 2, u - inset * 2),
            style = androidx.compose.ui.graphics.drawscope.Stroke(w, cap = androidx.compose.ui.graphics.StrokeCap.Round),
        )
        // The arrowhead at the arc's start, pointing along the turn.
        val r = (u - inset * 2) / 2
        val cx = u / 2
        val cy = u / 2
        val a = Math.toRadians(-60.0)
        val tip = androidx.compose.ui.geometry.Offset(cx + (r * Math.cos(a)).toFloat(), cy + (r * Math.sin(a)).toFloat())
        val path = androidx.compose.ui.graphics.Path().apply {
            moveTo(tip.x + u * 0.2f, tip.y - u * 0.02f)
            lineTo(tip.x, tip.y)
            lineTo(tip.x + u * 0.04f, tip.y + u * 0.2f)
        }
        drawPath(path, tint, style = androidx.compose.ui.graphics.drawscope.Stroke(w, cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
    }
}

/** A screen on its stand, the TV glyph the core icon set lacks, in the content colour. */
@Composable
internal fun TvGlyph(modifier: Modifier = Modifier) {
    val tint = androidx.compose.material3.LocalContentColor.current
    androidx.compose.foundation.Canvas(modifier.clearAndSetSemantics {}) {
        val u = size.minDimension
        val w = u * 0.12f
        drawRoundRect(
            tint,
            topLeft = androidx.compose.ui.geometry.Offset(u * 0.08f, u * 0.14f),
            size = androidx.compose.ui.geometry.Size(u * 0.84f, u * 0.58f),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(u * 0.1f),
            style = androidx.compose.ui.graphics.drawscope.Stroke(w),
        )
        drawLine(tint, androidx.compose.ui.geometry.Offset(u * 0.32f, u * 0.88f), androidx.compose.ui.geometry.Offset(u * 0.68f, u * 0.88f), strokeWidth = w)
    }
}
