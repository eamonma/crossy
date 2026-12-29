// The rows after the log's last one, drawn (EndgameTail): what everyone was like, then whatever the room has to
// offer its people. The play's page and the list draw the same rows.

package crossy.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onSizeChanged
import kotlinx.coroutines.delay
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import crossy.store.endgame.clockDigits
import crossy.ui.personalities.PersonalitiesRoom
import crossy.ui.personalities.PersonalityRows
import crossy.ui.personalities.PersonalityTarget

/** A row of its own after what everyone was like. They stand in the order given: the next puzzle is the last. */
class EndgameAfterRow(
    val kind: Kind,
    /** How many presses on it have been answered. The page shows what each came to. */
    val answers: Int = 0,
    val content: @Composable () -> Unit,
) {
    enum class Kind { PUZZLE, NEXT }
}

/** What the finished room says after its last row. */
internal class EndgameAfter(
    val said: PersonalitiesRoom?,
    val rows: List<EndgameAfterRow>,
    val people: EndgamePeople,
    val onPress: (PersonalityTarget) -> Unit,
) {
    val isEmpty: Boolean get() = said == null && rows.isEmpty()
}

/** The page's margin, and the column its times stand in. */
internal val LOG_MARGIN = 20.dp
internal val LOG_TIMES = 52.dp
internal val LOG_TIMES_GAP = 8.dp

/** The space over each row after the first. */
private val GAP = 26.dp

/** The rows. [rests]: the board is the finished one. Off the finish they wait under the last row as every row away
 *  from the line does, and a press on them is a press on the page. [seconds] is the last row's time, whose width
 *  says where a row's words start. */
@Composable
internal fun EndgameTailRows(after: EndgameAfter, seconds: Double, ground: GridGround, host: TailHost?, rests: Boolean, modifier: Modifier = Modifier) {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val column = remember(seconds, density) {
        maxOf(LOG_TIMES, with(density) { measurer.measure(clockDigits(seconds), EndgameType.time).size.width.toDp() } + LOG_TIMES_GAP)
    }
    val ink by animateFloatAsState(if (rests) 1f else PlayFeel.MUTED_ALPHA, tween(WAKE_MS))
    Box(
        modifier
            .fillMaxWidth()
            .onPlaced { host?.within = it }
            .graphicsLayer { alpha = ink }
            .then(if (rests) Modifier.semantics { isTraversalGroup = true; traversalIndex = AFTER_THE_LAST_ROW } else Modifier.clearAndSetSemantics {}),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
            after.said?.let { PersonalityRows(it, after.people, ground, LOG_MARGIN, column, host, rests, after.onPress) }
            for (row in after.rows) key(row.kind) {
                val shown = remember { BringIntoViewRequester() }
                val answers = remember { intArrayOf(row.answers) }
                var height by remember { mutableIntStateOf(0) }
                LaunchedEffect(row.answers) {
                    if (answers[0] == row.answers) return@LaunchedEffect
                    answers[0] = row.answers
                    // Once the row has its new height.
                    delay(SETTLE_MS)
                    val clear = with(density) { ROW_CLEAR.toPx() }
                    shown.bringIntoView(Rect(0f, -clear, 1f, height + clear / 2))
                }
                Box(Modifier.bringIntoViewRequester(shown).onSizeChanged { height = it.height }.padding(start = LOG_MARGIN + column, end = LOG_MARGIN)) { row.content() }
            }
        }
        // Over them, so a finger here is the page's own.
        if (!rests) Box(Modifier.matchParentSize().pointerInput(Unit) {})
    }
}

/** A screen reader has these after the moments, which end with Finished board, and before the play's controls. */
internal const val MOMENTS_FIRST = -2f
private const val AFTER_THE_LAST_ROW = -1f
private const val WAKE_MS = 200
private const val SETTLE_MS = 340L

/** Clear page over a row that has something new to say. */
private val ROW_CLEAR = 24.dp

/** Space under the last of them, and the least of them in sight at rest: the reader's own two lines and why. */
internal val TAIL_AIR = 14.dp
internal val REMOTE_LINE = 52.dp
internal val TAIL_LEAST = 88.dp
