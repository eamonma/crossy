// A crew's room as it opens. The board stands a little smaller with a place round it for each of the crew:
// an outline for somebody still to come, who takes the place as they come in. The first touch or letter
// grows the board to its own size, and from then on people arrive in the bar. The board is the room's own,
// drawn smaller by its layer, so it takes the touch that grows it and no key waits. The twin of iOS
// RoomPeopleTable, which grows a picture of the board instead.

package crossy.ui.crews

import android.view.accessibility.AccessibilityManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import crossy.protocol.CrewBrief
import crossy.ui.GridCamera
import crossy.ui.rememberReduceMotion
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** How somebody came into a crew's room, for how the room opens. */
data class CrewRoomArrival(
    val crew: CrewBrief,
    /** The reader, known before the room's welcome says who they are. */
    val you: String,
    /** They have just started the game, so everyone else is still to come. */
    val hasStarted: Boolean,
) {
    /** Everyone's place, given who has the room open now. */
    internal fun chairs(here: Set<String>): List<CrewChair> {
        // In a room it does not matter who has answered the crew's question.
        val people = crew.people.map { it.copy(asked = false) }
        return CrewChair.of(people, you, people.map { it.userId }.filter { it in here || it == you }).map { chair ->
            // Somebody who joins a game in progress sees who is there; whoever started it, who to expect.
            val awaited = chair.stands == CrewChair.Stands.BACK && hasStarted
            chair.copy(note = null, stands = if (awaited) CrewChair.Stands.ASKED else chair.stands)
        }
    }
}

/** A person's place at a board's edge, the reader at the foot and the rest clockwise in the crew's order:
 *  the places of apps/web/src/newGame/seats.ts. */
internal data class CrewBoardPlace(
    val chair: CrewChair,
    val side: Side,
    /** How far along that side, from its left or its top. */
    val along: Float,
) {
    /** [turn]: a chair's, to face the board. */
    enum class Side(val turn: Double) { FOOT(180.0), LEFT(270.0), HEAD(0.0), RIGHT(90.0) }

    companion object {
        /** How many sit at the foot, left, head and right, for one person to twelve. */
        private val sides = listOf(
            listOf(1, 0, 0, 0), listOf(1, 0, 1, 0), listOf(1, 1, 0, 1), listOf(1, 1, 1, 1), listOf(1, 1, 2, 1), listOf(1, 2, 1, 2),
            listOf(1, 2, 2, 2), listOf(2, 2, 2, 2), listOf(2, 2, 3, 2), listOf(2, 3, 2, 3), listOf(2, 3, 3, 3), listOf(3, 3, 3, 3),
        )

        fun around(chairs: List<CrewChair>, you: String): List<CrewBoardPlace> {
            if (chairs.isEmpty()) return emptyList()
            val at = max(0, chairs.indexOfFirst { it.id == you })
            val round = ArrayDeque(chairs.drop(at) + chairs.take(at))
            return sides[min(chairs.size, 12) - 1].flatMapIndexed { index, count ->
                val side = Side.entries[index]
                List(count) { nth ->
                    val share = (nth + 0.5f) / count
                    // Clockwise: right to left along the foot, up the left, along the head, down the right.
                    CrewBoardPlace(round.removeFirst(), side, if (side == Side.FOOT || side == Side.LEFT) 1 - share else share)
                }
            }
        }
    }
}

/** Where the small board and its chairs stand, in dp of the solve area. */
internal object CrewRoomShape {
    /** The board where the room draws it: as large as its frame, with no square past the camera's limit. */
    fun landing(frame: Rect, cols: Int): Rect {
        val share = min(1f, GridCamera.MAX_CELL_POINTS * cols / frame.width)
        return centred(frame, Size(frame.width * share, frame.height * share))
    }

    /** The board with room round it for a chair on every side. */
    fun small(band: Rect, full: Rect): Rect {
        val room = 1.27f
        val scale = min((band.width / room - 4) / full.width, (band.height / room - 4) / full.height).coerceIn(0.1f, 1f)
        return centred(band, Size(full.width * scale, full.height * scale))
    }

    fun chair(board: Rect): Float = max(30f, board.minDimension * 0.135f)

    /** How far a chair's middle stands from the board's edge, in chairs. */
    fun out(stands: CrewChair.Stands): Float = if (stands == CrewChair.Stands.UP) 0.43f else 0.55f

    fun middle(board: Rect, side: CrewBoardPlace.Side, along: Float, stands: CrewChair.Stands): Offset =
        middle(board, side, along, chair(board) * out(stands))

    fun middle(board: Rect, side: CrewBoardPlace.Side, along: Float, out: Float): Offset = when (side) {
        CrewBoardPlace.Side.FOOT -> Offset(board.left + along * board.width, board.bottom + out)
        CrewBoardPlace.Side.LEFT -> Offset(board.left - out, board.top + along * board.height)
        CrewBoardPlace.Side.HEAD -> Offset(board.left + along * board.width, board.top - out)
        CrewBoardPlace.Side.RIGHT -> Offset(board.right + out, board.top + along * board.height)
    }

    private fun centred(on: Rect, size: Size) = Rect(on.center - Offset(size.width / 2, size.height / 2), size)
}

/** The opening as it runs. */
@Stable
internal class CrewRoomOpening(val arrival: CrewRoomArrival, private val still: Boolean, private val scope: CoroutineScope) {
    private val progress = Animatable(0f)

    /** 0 with the people round the board, 1 at the board's own size. */
    val grown: Float get() = progress.value

    var isGone by mutableStateOf(false)
        private set

    fun grow() {
        if (progress.targetValue == 1f) return
        scope.launch {
            if (still) progress.snapTo(1f) else progress.animateTo(1f, spring(dampingRatio = 1f, stiffness = 300f))
            isGone = true
        }
    }
}

/** The opening of a crew's room, or null once there is nothing to open. [cursor] is read, so the next move
 *  of it grows the board. */
@Composable
internal fun rememberCrewRoomOpening(arrival: CrewRoomArrival?, isOngoing: Boolean, isLive: Boolean, cursor: () -> Any): CrewRoomOpening? {
    // A picture of who is here is nothing to a screen reader, which has the board and the bar.
    val context = LocalContext.current
    val readsScreen = remember(context) {
        context.getSystemService(AccessibilityManager::class.java)?.isTouchExplorationEnabled == true
    }
    val still = rememberReduceMotion()
    val scope = rememberCoroutineScope()
    val opening = remember(arrival) { if (arrival == null || readsScreen) null else CrewRoomOpening(arrival, still, scope) }
    LaunchedEffect(opening) {
        if (opening == null) return@LaunchedEffect
        snapshotFlow(cursor).drop(1).first()
        opening.grow()
    }
    LaunchedEffect(opening, isLive) {
        // Somebody who comes into a game in progress looks round, and then it is a board.
        if (opening == null || !isLive || opening.arrival.hasStarted) return@LaunchedEffect
        delay(1_800)
        opening.grow()
    }
    return opening?.takeIf { isOngoing && !it.isGone }
}

/** The end of the first touch anywhere on the solve area grows the board. The touch goes on to whatever is
 *  under it, and the board does not move while a finger is down. */
internal fun Modifier.growsRoom(opening: CrewRoomOpening?): Modifier = if (opening == null) this else pointerInput(opening) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        while (awaitPointerEvent(PointerEventPass.Final).changes.any { it.pressed }) Unit
        opening.grow()
    }
}

/** The room's own board between its small place and its full one. The layer is the board's frame, in dp
 *  [full], and turns about its middle. */
internal fun GraphicsLayerScope.standsInRoom(opening: CrewRoomOpening?, small: Rect, full: Rect) {
    if (opening == null) return
    val away = 1 - opening.grown
    val scale = 1 - away * (1 - small.width / full.width)
    scaleX = scale
    scaleY = scale
    translationX = (small.center.x - full.center.x) * away * density
    translationY = (small.center.y - full.center.y) * away * density
}

/** The crew round the board, under it. */
@Composable
internal fun CrewRoundBoard(opening: CrewRoomOpening, here: Set<String>, small: Rect, full: Rect) {
    val chairs = opening.arrival.chairs(here)
    val reduceMotion = rememberReduceMotion()
    val side = CrewRoomShape.chair(small)
    Box(Modifier.fillMaxSize().clearAndSetSemantics {}.graphicsLayer { alpha = 1 - opening.grown }) {
        Box(
            Modifier.offset(small.left.dp, small.top.dp).size(small.width.dp, small.height.dp)
                .graphicsLayer { alpha = 1 - opening.grown }.shadow(8.dp),
        )
        for (place in CrewBoardPlace.around(chairs, opening.arrival.you)) {
            key(place.chair.id) {
                val out by animateFloatAsState(CrewRoomShape.out(place.chair.stands), crewSettle(reduceMotion), label = "place")
                CrewChairPicture(
                    place.chair, side.dp, place.side.turn,
                    Modifier.graphicsLayer {
                        val board = lerp(small, full, opening.grown)
                        // Under the board's edge as it grows.
                        val at = CrewRoomShape.middle(board, place.side, place.along, side * (out - opening.grown))
                        translationX = (at.x - side / 2) * density
                        translationY = (at.y - side / 2) * density
                    },
                )
            }
        }
    }
}
