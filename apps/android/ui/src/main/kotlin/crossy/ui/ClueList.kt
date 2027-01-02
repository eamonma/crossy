// The list of every clue (design/solve/UX.md, "The clue list"; iOS ClueChrome.browserList), Across then Down, where a
// press on a row takes the cursor there. Row emphasis is achromatic (DESIGN.md section 3; D26): the current clue leans
// on a quiet wash, the crossing word on half of one, a clue the current one names on a fainter rung, and a full word
// steps back. While a puzzle is being solved the list comes down from the clue slot over the keys, which nobody needs
// while they choose a clue, and never over the board. A finished room has no keys and opens the same rows in a sheet.

package crossy.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Direction
import crossy.ui.asks.AskRowNote
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

/** How far the list has come down from the slot, 0 to 1: one number that a finger, a press and the way back share. */
@Stable
internal class ClueListMotion(private val scope: CoroutineScope) {
    private val down = Animatable(0f)
    val progress: Float get() = down.value

    /** Any of it is over the keys. */
    val isOut: Boolean by derivedStateOf { down.value > 0f }

    /** How far its foot goes, in px. */
    var travel = 1f

    /** The list under the finger, a pixel for a pixel. */
    fun drag(px: Float) {
        scope.launch(start = CoroutineStart.UNDISPATCHED) { down.snapTo((down.value + px / travel).coerceIn(0f, 1f)) }
    }

    fun settle(isOpen: Boolean, cuts: Boolean) {
        val to = if (isOpen) 1f else 0f
        scope.launch { if (cuts) down.snapTo(to) else down.animateTo(to, spring(1f, CHROME_STIFFNESS)) }
    }

    /** Whether a finger that lets go at this speed, in px a second, leaves the list open. */
    fun opens(speed: Float): Boolean = if (abs(speed) >= FLICK) speed > 0 else progress >= 0.5f

    private companion object {
        const val FLICK = 900f
    }
}

@Composable
internal fun rememberClueListMotion(): ClueListMotion {
    val scope = rememberCoroutineScope()
    return remember { ClueListMotion(scope) }
}

/** A drag on the slot, both ways. */
@Composable
internal fun Modifier.pullsClueList(list: ClueListMotion, enabled: Boolean, onRelease: (isOpen: Boolean) -> Unit): Modifier =
    draggable(rememberDraggableState(list::drag), Orientation.Vertical, enabled, onDragStopped = { speed -> onRelease(list.opens(speed)) })

/** What a row needs to offer asking about its clue and being done with an ask (design/solve/ASKING.md A5, A26). */
internal class ClueRowAsks(
    val avatars: RosterAvatars,
    /** Opens the menu of a row's clue, by name. Null where nobody can be asked. */
    val onAsk: ((ClueBrowserRow) -> Unit)?,
    val onDismiss: (ClueBrowserRow) -> Unit,
    val places: Places?,
    val gameId: String,
)

/** The list under the slot while it is out. It opens at the current clue, in the middle where the rows allow, and is
 *  there before it can be seen. At its last row an upward drag takes the list itself. */
@Composable
internal fun ClueListOverKeys(
    list: ClueListMotion, across: List<ClueBrowserRow>, down: List<ClueBrowserRow>, ground: GridGround, asks: ClueRowAsks,
    onJump: (ClueBrowserRow) -> Unit, onRelease: (isOpen: Boolean) -> Unit, modifier: Modifier = Modifier,
) {
    val scroll = rememberScrollState()
    var opening by remember { mutableStateOf<IntRange?>(null) }
    val opensAt = remember { ClueBrowser.openingRow(across + down) }
    LaunchedEffect(opening) {
        val (top, bottom) = opening?.let { it.first to it.last } ?: return@LaunchedEffect
        scroll.scrollTo((top + bottom - scroll.viewportSize) / 2)
    }
    val release by rememberUpdatedState(onRelease)
    val endTakesTheList = remember(list) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || list.progress >= 1f) return Offset.Zero
                list.drag(available.y)
                return available
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || available.y >= 0f) return Offset.Zero
                list.drag(available.y)
                return available
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (list.progress >= 1f) return Velocity.Zero
                release(list.opens(available.y))
                return available
            }
        }
    }
    Column(
        modifier.graphicsLayer { alpha = ((list.progress - 0.3f) / 0.5f).coerceIn(0f, 1f) }
            .nestedScroll(endTakesTheList).softTop().verticalScroll(scroll).padding(horizontal = 8.dp).padding(bottom = 14.dp),
    ) {
        ClueRows(across, down, ground, onJump, asks = asks) { row ->
            if (row.isAcross != opensAt?.isAcross || row.number != opensAt.number) Modifier
            else Modifier.onPlaced { at -> if (opening == null) opening = at.positionInParent().y.roundToInt().let { it..it + at.size.height } }
        }
    }
}

/** Rows go out of sight under the slot over their last few points, and are not cut. */
private fun Modifier.softTop(): Modifier = graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen).drawWithContent {
    drawContent()
    drawRect(Brush.verticalGradient(0f to Color.Transparent, 1f to Color.Black, endY = 14.dp.toPx()), blendMode = BlendMode.DstIn)
}

/** A finished room's list, in a sheet. [head] stands over the clues and goes with them as they scroll. */
@Composable
internal fun ClueListSheet(
    across: List<ClueBrowserRow>, down: List<ClueBrowserRow>, ground: GridGround, onJump: (ClueBrowserRow) -> Unit, onDismiss: () -> Unit,
    head: @Composable () -> Unit = {},
) {
    AppSheet(ground, onDismiss = onDismiss, halfway = true) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 12.dp).padding(bottom = 24.dp)) {
            head()
            ClueRows(across, down, ground, onJump)
        }
    }
}

/** Both directions' rows, each under its heading. [placed] is a row's own, for whoever needs to know where it is. */
@Composable
private fun ClueRows(
    across: List<ClueBrowserRow>, down: List<ClueBrowserRow>, ground: GridGround, onJump: (ClueBrowserRow) -> Unit, asks: ClueRowAsks? = null,
    placed: (ClueBrowserRow) -> Modifier = { Modifier },
) {
    val done = remember { DismissedRows() }
    for ((isAcross, rows) in listOf(true to across, false to down)) {
        if (rows.isEmpty()) continue
        Text(
            Copy.solve.direction.name(direction = directionCode(isAcross)).uppercase(),
            color = ground.tokens.number.toColor(),
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 6.dp, top = 12.dp, bottom = 4.dp).semantics { heading() },
        )
        for (row in rows) Column(placed(row)) {
            ClueRow(row, ground, onJump, asks, done)
            if (asks?.places != null) DismissedNote(row, asks.places, asks.gameId, done)
        }
    }
}

/** How tall the note was on each row whose clue was dismissed while the list is open, and on the rows that have one. */
@Stable
private class DismissedRows {
    private val px = mutableStateMapOf<Pair<Int, Boolean>, Int>()

    fun measured(row: ClueBrowserRow): Modifier = Modifier.onSizeChanged { px[row.number to row.isAcross] = it.height }
    fun of(row: ClueBrowserRow): Int? = px[row.number to row.isAcross]
}

private val ROW_NUMBER = 13.sp

/** The column of a list's numbers, the same on every row: twice as wide as the numbers are tall, which
 *  holds three digits at any text size. */
@Composable
private fun numberColumn(): Dp = with(LocalDensity.current) { ROW_NUMBER.toDp() } * 2

@Composable
private fun ClueRow(row: ClueBrowserRow, ground: GridGround, onJump: (ClueBrowserRow) -> Unit, asks: ClueRowAsks?, done: DismissedRows) {
    val tokens = ground.tokens
    val wash = when {
        row.isCurrent -> 0.10f
        row.isCrossing -> 0.05f
        row.isReferenced -> 0.03f
        else -> 0f
    }
    // One spoken row (iOS browserList row label): the clue's spoken name and prose merge, and the
    // active/filled state rides as a state word.
    val rowState = clueRowState(row)
    val strength = if (row.isDimmed) 0.4f else 1f
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 1.dp)
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(tokens.ink.toColor().copy(alpha = wash))
            .semantics(mergeDescendants = true) {
                contentDescription = clueRowSpeech(row)
                role = Role.Button
                if (rowState != null) stateDescription = rowState
                onClick { onJump(row); true }
                val label = Copy.solve.clueName(number = row.number, direction = directionCode(row.isAcross))
                customActions = listOfNotNull(
                    asks?.onAsk?.let { CustomAccessibilityAction(Copy.asking.menu.ask(label = label)) { it(row); true } },
                    row.mark?.let { CustomAccessibilityAction(Copy.asking.dismiss.clue(label = label)) { asks?.onDismiss(row); true } },
                )
            }
            .pointerInput(row) { detectTapGestures { onJump(row) } }
            .padding(horizontal = 8.dp, vertical = 8.dp)
            .wrapContentHeight(),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            "${row.number}",
            color = tokens.number.toColor(),
            fontSize = ROW_NUMBER,
            fontWeight = FontWeight.SemiBold,
            style = TextStyle.Default.withTabularNumerals(),
            maxLines = 1,
            softWrap = false,
            // On the clue's first line.
            modifier = Modifier.width(numberColumn()).alignByBaseline().alpha(strength),
            textAlign = TextAlign.End,
        )
        Column(Modifier.weight(1f).alignByBaseline()) {
            Text(
                row.prose,
                color = tokens.ink.toColor(),
                fontSize = 14.sp,
                fontWeight = if (row.isCurrent) FontWeight.SemiBold else FontWeight.Normal,
                modifier = Modifier.alpha(strength),
            )
            if (asks != null) row.mark?.let { Box(done.measured(row)) { AskRowNote(it, ground, asks.avatars) { asks.onDismiss(row) } } }
        }
    }
}

/** Where the note was: what its press came to, and then the room it had for as long as the list is open. */
@Composable
private fun DismissedNote(row: ClueBrowserRow, places: Places, gameId: String, done: DismissedRows) {
    val was = done.of(row)
    if (row.mark != null || was == null) return
    val place = Place.Room(gameId)
    val tall = with(LocalDensity.current) { was.toDp() }
    if (places.said[place]?.clue?.let { it.number == row.number && (it.direction == Direction.ACROSS) == row.isAcross } == true) {
        PlaceTurned(places, place, tall, Modifier.padding(start = 32.dp, bottom = 10.dp))
    } else {
        Spacer(Modifier.height(tall))
    }
}
