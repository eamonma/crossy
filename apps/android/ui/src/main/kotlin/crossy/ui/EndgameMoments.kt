// The picks as a plain list (design/post-game/ENDGAME-SURFACE.md section 3): each pick a time and
// its sentence, in order, ending with the finished board. It is the form without motion, and it
// serves two of the three cases here (the third, a screen reader in the play, is the play's own
// moments list):
//
//   reduced motion      the list takes the bay in place of the log, with the next and previous
//                       steps in place of play. Choosing a pick sets the board to its moment with a
//                       short cross-fade and lights its squares. A word opens from the board, and
//                       its detail does not sweep.
//   no keystrokes       a person who joined after the game completed. The list, on the finished
//                       board in its solvers' colours. Choosing a pick lights its squares; the board
//                       does not change, and there is no word detail. A line at the foot says whom
//                       the replay is for.
//
// Nothing here advances by itself and nothing travels.

package crossy.ui

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.runtime.mutableStateOf
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import kotlin.math.roundToInt
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.clockDigits
import crossy.ui.copy.Copy

/** One item of the list: a pick, or the finished board when [pick] is null. */
internal data class Moment(
    /** The item's place among the log's rows, or its index when there is no log. */
    val row: Int,
    val seconds: Double,
    val pick: RenderedPick?,
)

/** What a step says aloud, politely: the pick's sentence, or the finished board. A pick this build
 *  cannot say has no sentence, so its time is said and nothing stands in for the words. */
internal fun spokenMoment(seconds: Double, pick: RenderedPick?): String = when {
    pick == null -> Copy.endgame.log.finished
    pick.said -> pick.text
    else -> clockDigits(seconds)
}

/** A moment's line for a screen reader: its time, then what it says; a pick this build cannot say is
 *  its time alone. */
internal fun momentLabel(seconds: Double, pick: RenderedPick?): String {
    val time = clockDigits(seconds)
    return if (pick != null && !pick.said) time else "$time, ${spokenMoment(seconds, pick)}"
}

/** The moment's primary action selects the board position. This action opens its word. */
internal fun momentWordAction(word: RowWord, onOpen: (RowWord) -> Unit): CustomAccessibilityAction {
    val clue = Copy.solve.clueName(number = word.clue.number, direction = directionWire(word.clue.direction))
    return CustomAccessibilityAction(Copy.endgame.log.openNamed(label = clue)) {
        onOpen(word)
        true
    }
}

/** The list in the bay. [steps] adds next and previous in place of play (reduced motion). */
@Composable
internal fun MomentsBay(
    moments: List<Moment>,
    current: Int,
    people: EndgamePeople,
    ground: GridGround,
    steps: Boolean,
    onChoose: (Moment) -> Unit,
    onStep: (Int) -> Unit,
    wordForMoment: (Moment) -> RowWord? = { null },
    onOpenWord: (RowWord) -> Unit = {},
    /** One line under the last moment. */
    foot: String? = null,
    /** What follows the last moment and scrolls with the rest (EndgameTail). */
    after: EndgameAfter,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    val ink = tokens.ink.toColor()
    val muted = tokens.number.toColor()
    val scroll = rememberScrollState()
    val host = remember(scroll) { ListTail(scroll) }
    val end = moments.lastOrNull()?.row
    val density = LocalDensity.current
    // On the finished board the last moment stands one row down with the one before it in sight, and what follows
    // under it.
    var view by remember { mutableIntStateOf(0) }
    var isOpening by remember { mutableStateOf(true) }
    var isTouched by remember(current == end) { mutableStateOf(false) }
    LaunchedEffect(scroll) { scroll.interactionSource.interactions.collect { if (it is DragInteraction.Start) isTouched = true } }
    LaunchedEffect(Unit) {
        delay(PlayFeel.OPENING_MS)
        isOpening = false
    }
    val tops = remember(moments) { mutableStateMapOf<Int, Int>() }
    val home = tops[end]?.let { top ->
        val before = top - (tops[moments.getOrNull(moments.size - 2)?.row] ?: 0)
        top - with(density) { minOf(before, 56.dp.roundToPx()) }
    }
    // Until a finger moves the list, or presses something in it, what comes after the finish comes into sight.
    if (current == end && home != null) LaunchedEffect(home, view, scroll.maxValue) {
        if (host.isPressed) isTouched = true
        if (!isTouched) if (isOpening) scroll.scrollTo(home) else scroll.animateScrollTo(home)
    }
    Column(modifier = modifier.semantics { isTraversalGroup = true }) {
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .onSizeChanged { view = it.height }
                .verticalScroll(scroll)
                .padding(vertical = 6.dp)
                .semantics { contentDescription = Copy.endgame.moments.name },
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            for (moment in moments) {
                val chosen = moment.row == current
                val time = clockDigits(moment.seconds)
                val label = momentLabel(moment.seconds, moment.pick)
                val word = wordForMoment(moment)
                Row(
                    modifier = Modifier
                        .clearAndSetSemantics {
                            contentDescription = label
                            role = Role.Button
                            selected = chosen
                            onClick { onChoose(moment); true }
                            if (word != null) customActions = listOf(momentWordAction(word, onOpenWord))
                        }
                        .onPlaced { tops[moment.row] = it.positionInParent().y.roundToInt() }
                        .padding(horizontal = 12.dp)
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (chosen) tokens.cell.toColor() else tokens.canvas.toColor())
                        .clickable(remember { MutableInteractionSource() }, indication = null) { onChoose(moment) }
                        .padding(horizontal = 8.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    Text(time, style = EndgameType.time, color = muted, modifier = Modifier.widthIn(min = LOG_TIMES).padding(top = 3.dp, end = LOG_TIMES_GAP))
                    if (moment.pick == null) {
                        Text(Copy.endgame.log.finished.uppercase(), style = EndgameType.tag, color = ink, modifier = Modifier.padding(top = 3.dp))
                    } else {
                        PickCaption(moment.pick, people, if (chosen) ink else ink.copy(alpha = 0.72f))
                    }
                }
            }
            // Under the sentences, past the column of times.
            if (foot != null) Text(foot, style = EndgameType.small, color = muted, modifier = Modifier.padding(start = LOG_MARGIN + LOG_TIMES, end = LOG_MARGIN, top = 8.dp, bottom = 8.dp))
            if (!after.isEmpty) EndgameTailRows(after, moments.lastOrNull()?.seconds ?: 0.0, ground, host, rests = true, Modifier.padding(vertical = 8.dp))
        }
        if (steps) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RoundControl(Glyph.PREVIOUS, Copy.endgame.step.previous, ground, diameter = 40.dp) { onStep(-1) }
                Spacer(Modifier.width(16.dp))
                RoundControl(Glyph.NEXT, Copy.endgame.step.next, ground, diameter = 40.dp) { onStep(1) }
            }
        }
    }
}

/** The list as it scrolls the rows after its last moment. */
private class ListTail(private val scroll: ScrollState) : TailHost() {
    /** Something is opening under a finger, and the list stays where it is for it. */
    val isPressed: Boolean get() = held != null

    override fun moved(was: TailEdges, now: TailEdges) {
        scroll.dispatchRawDelta(now.head - was.head)
    }
}

/** What follows the finish where there is no list to follow: neither the keystrokes nor the moments came. */
@Composable
internal fun AfterAlone(after: EndgameAfter, ground: GridGround, modifier: Modifier = Modifier) {
    val scroll = rememberScrollState()
    val host = remember(scroll) { ListTail(scroll) }
    Box(modifier.verticalScroll(scroll).padding(vertical = 14.dp)) { EndgameTailRows(after, 0.0, ground, host, rests = true) }
}

/** A step announces its moment politely through the host view. */
@Composable
internal fun rememberAnnouncer(): (String) -> Unit {
    val view = LocalView.current
    return { line -> view.announceForAccessibility(line) }
}

