// The parts of a waiting room that are read or pressed: the line that is always true, who is here, what the
// puzzle is, and the buttons. They stand on paper; the art is behind them and round them.

package crossy.ui.slop

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.SlopPerson
import crossy.slop.WaitScreen
import crossy.ui.SlotTypeScale
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewChair
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewFace
import crossy.ui.crews.CrewTable
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround
import crossy.ui.plan.personClock
import crossy.ui.toColor
import kotlinx.coroutines.launch

/** A second line, when there is something to add to the first. [hasMoved]: whether the snake has, or null when
 *  this person plays none. */
internal fun waitAside(model: SlopRoomModel, hasMoved: Boolean?): String? = when {
    model.isOffline || model.line == WaitScreen.Line.READY || model.line.isOver -> null
    hasMoved == false -> Copy.slop.snake.touch
    model.isLong -> Copy.slop.wait.long
    model.isSettled -> Copy.slop.wait.pick.takeIf { hasMoved == null }
    model.line == WaitScreen.Line.AHEAD -> null
    else -> SlopWords.usual(model.wait?.ask?.usuallySeconds)
}

/** The line that is always true, where the clue will be. It is paper: it is read, and it is never a joke. */
@Composable
internal fun SlopTruth(model: SlopRoomModel, type: SlotTypeScale, hasMoved: Boolean?, modifier: Modifier = Modifier) {
    val wait = model.wait ?: return
    val ground = currentGround()
    val line = if (model.isOffline) Copy.slop.wait.offline else SlopWords.line(model.line, wait, model.isYours, model.played?.n)
    val aside = waitAside(model, hasMoved)
    val shape = RoundedCornerShape(14.dp)
    BoxWithConstraints(
        modifier.shadow(8.dp, shape).background(ground.tokens.cell.toColor(), shape).padding(horizontal = 14.dp, vertical = 3.dp)
            .semantics(mergeDescendants = true) {},
        contentAlignment = Alignment.CenterStart,
    ) {
        val measurer = rememberTextMeasurer()
        val density = LocalDensity.current
        val scale = type.clue / 15
        // As large as leaves both lines whole in a slot that cannot grow: the room's clue stands there next.
        val size = remember(line, aside, scale, constraints, density) {
            val widths = Constraints(maxWidth = constraints.maxWidth)
            fun tall(words: String, style: TextStyle) = measurer.measure(words, style, constraints = widths).let { if (it.lineCount > 2) Int.MAX_VALUE / 4 else it.size.height }
            generateSequence(1f) { it - 0.06f }.takeWhile { it > 0.6f }.firstOrNull { part ->
                tall(line, density.line(scale * part)) + (aside?.let { tall(it, density.aside(scale * part)) } ?: 0) <= constraints.maxHeight
            } ?: 0.6f
        } * scale
        Column {
            Text(line, style = density.line(size), color = ground.tokens.ink.toColor(), maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (aside != null) Text(aside, style = density.aside(size), color = CrewColors.quiet(ground), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

// The slot's type is chosen for the reader's own size already.
private fun androidx.compose.ui.unit.Density.line(scale: Float) =
    TextStyle(fontSize = (19 * scale).dp.toSp(), lineHeight = (24 * scale).dp.toSp(), fontWeight = FontWeight.SemiBold)
private fun androidx.compose.ui.unit.Density.aside(scale: Float) = TextStyle(fontSize = (14.5f * scale).dp.toSp(), lineHeight = (18 * scale).dp.toSp())

// MARK: Who is here

/** Who is here, and where each of them starts; then the crew's people who have not come yet. */
@Composable
internal fun SlopPeople(model: SlopRoomModel, game: SnakeGame?, modifier: Modifier = Modifier) {
    val wait = model.wait ?: return

    fun whereabouts(person: SlopPerson): String {
        if (person.userId == model.you && game?.hasMoved == true) return Copy.slop.snake.longest(count = game.best)
        person.start?.let { model.pattern?.entryAt(it) }?.let { return SlopWords.starting(it) }
        return if (person.here) Copy.slop.wait.here else Copy.slop.wait.away
    }

    @Composable
    fun everyone() {
        for (person in wait.people) SlopOne(model, person, whereabouts(person))
        for (person in model.toCome) {
            SlopOne(model, SlopPerson(person.userId, person.name, person.avatarUrl, here = false), Copy.slop.wait.notYet, isToCome = true)
        }
    }
    val group = modifier.fillMaxWidth().semantics { isTraversalGroup = true; contentDescription = Copy.slop.wait.title }
    if (isLargeText()) {
        Column(group.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { everyone() }
    } else {
        Row(group.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) { everyone() }
    }
}

@Composable
private fun SlopOne(model: SlopRoomModel, person: SlopPerson, whereabouts: String, isToCome: Boolean = false) {
    val ground = currentGround()
    val name = SlopWords.name(person)
    val quiet = CrewColors.quiet(ground)
    Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(7.dp), Alignment.CenterVertically) {
        CrewFace(CrewChair.initial(name), person.avatarUrl, model.slots[person.userId] ?: 0, 30.dp, Modifier.alpha(if (person.here) 1f else 0.45f))
        Column {
            Text(
                if (person.userId == model.you) Copy.crews.you else name, color = if (isToCome) quiet else ground.tokens.ink.toColor(),
                fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1,
            )
            Text(whereabouts, color = quiet, fontSize = 12.sp, lineHeight = 16.sp, maxLines = if (isLargeText()) 2 else 1)
        }
    }
}

/** The crew's table with Slop at the middle: a chair is filled as its person comes in. Who is here is said
 *  under it, name by name. */
@Composable
internal fun SlopTable(model: SlopRoomModel, pose: SlopPose, size: Dp, isAwake: Boolean) {
    val chairs = model.chairs
    val haptics = LocalHapticFeedback.current
    val here = chairs.count { it.stands == CrewChair.Stands.UP }
    val was = remember { intArrayOf(here) }
    LaunchedEffect(here) {
        if (here > was[0]) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
        was[0] = here
    }
    CrewTable(chairs, model.you, size, Modifier.clearAndSetSemantics {}, isMark = true) { SlopMascot(pose, Modifier.width(size * 0.34f), isAwake) }
}

// MARK: What it is, and the buttons

/** What the puzzle is, as far as this person may know. [failure]: the finished puzzle did not open. */
@Composable
internal fun SlopAbout(model: SlopRoomModel, failure: String?, modifier: Modifier = Modifier) {
    val wait = model.wait ?: return
    val ask = wait.ask
    val ground = currentGround()
    val ink = ground.tokens.ink.toColor()
    val clock = personClock()

    @Composable
    fun quote(words: String) = Text(
        "“${SlopWords.typeset(words)}”", color = ink, fontSize = 19.sp, lineHeight = 25.sp, fontWeight = FontWeight.Medium, maxLines = 3,
        overflow = TextOverflow.Ellipsis,
    )
    Column(modifier, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        val title = ask.title
        val words = ask.words
        when {
            model.line.isOver -> {
                SlopWords.over(model.line, wait, model.isYours)?.let { Text(it, color = ink, fontSize = 16.sp, lineHeight = 22.sp) }
                if (words != null) quote(words)
            }
            title != null -> {
                Text(
                    SlopWords.typeset(title), Modifier.semantics { heading() }, color = ink, fontSize = 22.sp, lineHeight = 27.sp,
                    fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
                (ask.turned?.let { Copy.slop.wait.turned(line = it) } ?: ask.idea)?.let {
                    Text(it, color = CrewColors.quiet(ground), fontSize = 14.sp, lineHeight = 19.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
            }
            words != null -> quote(words)
            else -> Text(
                if (ask.wordsPrivate) Copy.slop.line.kept else Copy.slop.line.asked(name = SlopWords.host(wait)), color = ink, fontSize = 17.sp,
                lineHeight = 23.sp, fontWeight = FontWeight.SemiBold,
            )
        }
        (failure ?: model.problem?.let { SlopWords.whyNot(it, System.currentTimeMillis(), clock) })?.let {
            Text(it, color = ink, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium)
        }
    }
}

/** What can be pressed: the link, and the snake or a square; or another try. [onOpen]: the finished puzzle did
 *  not open, and this tries again. */
@Composable
internal fun SlopPresses(
    model: SlopRoomModel, hasSnake: Boolean, isPlaying: Boolean, onShare: () -> Unit, onSnake: () -> Unit, onChange: () -> Unit,
    onOpen: (() -> Unit)?, modifier: Modifier = Modifier,
) {
    val wait = model.wait ?: return
    val scope = rememberCoroutineScope()
    val presses = buildList<@Composable (Modifier) -> Unit> {
        val line = model.line
        if (onOpen != null) {
            add { SlopKey(Copy.slop.wait.retry, it, isMain = true, onClick = onOpen) }
        } else if (model.screen?.may?.contains(WaitScreen.Press.AGAIN) == true) {
            if (line == WaitScreen.Line.STOPPED || line == WaitScreen.Line.UNFINISHED) {
                add { SlopKey(Copy.slop.wait.sameWords, it, isMain = true, enabled = !model.isBusy) { scope.launch { model.trySameWords() } } }
            }
            val isMain = line == WaitScreen.Line.REFUSED || line == WaitScreen.Line.NO_CROSSWORD
            add { SlopKey(Copy.slop.wait.change, it, isMain, enabled = !model.isBusy, onClick = onChange) }
        } else {
            val isAlone = wait.people.size == 1
            add {
                SlopKey(
                    Copy.slop.wait.share, it, isMain = isAlone && wait.crew == null && !model.hasBoard, enabled = !model.isBusy, isShare = true,
                    spoken = if (isAlone) "${Copy.slop.wait.share}. ${Copy.slop.wait.alone}" else null, onClick = onShare,
                )
            }
            if (hasSnake && model.isSettled && line != WaitScreen.Line.READY) {
                add { SlopKey(if (isPlaying) Copy.slop.snake.instead else Copy.slop.snake.play, it, enabled = !model.isBusy, onClick = onSnake) }
            }
        }
    }
    if (isLargeText()) {
        Column(modifier, Arrangement.spacedBy(8.dp)) { for (press in presses) press(Modifier.fillMaxWidth()) }
    } else {
        Row(modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Max), Arrangement.spacedBy(10.dp)) { for (press in presses) press(share()) }
    }
}

private fun RowScope.share(): Modifier = Modifier.weight(1f).heightIn(min = 48.dp)

@Composable
private fun SlopKey(
    title: String, modifier: Modifier = Modifier, isMain: Boolean = false, enabled: Boolean = true, isShare: Boolean = false, spoken: String? = null,
    onClick: () -> Unit,
) {
    val tokens = currentGround().tokens
    val ink = tokens.ink.toColor()
    val haptics = LocalHapticFeedback.current
    Button(
        {
            haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
            onClick()
        },
        modifier.heightIn(min = 48.dp).then(if (spoken != null) Modifier.semantics { contentDescription = spoken } else Modifier), enabled = enabled,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (isMain) ink else ink.copy(alpha = 0.08f), contentColor = if (isMain) tokens.cell.toColor() else ink,
        ),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 8.dp),
    ) {
        if (isShare) Icon(Icons.Filled.Share, contentDescription = null, modifier = Modifier.padding(end = 8.dp).size(18.dp))
        Text(title, fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    }
}
