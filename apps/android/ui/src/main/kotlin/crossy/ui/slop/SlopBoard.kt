// The board of a waiting room: black squares moving while patterns are tried, then the room's own grid with the
// pattern that is final, on the very frame it will be solved in. And what is on it: whoever starts where, and
// the snake.

package crossy.ui.slop

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import crossy.slop.SlopBlock
import crossy.slop.SlopPattern
import crossy.ui.CrossyGrid
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.currentGround
import crossy.ui.layoutFrame
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** The first square of each entry, in the pattern's order, each once. */
internal val SlopPattern.starts: List<Int> get() = entries.map { it.cells[0] }.distinct()

/** A square of a board standing at [board], in the same dp. */
internal fun squareAt(board: Rect, size: Int, cell: Int): Rect {
    val side = board.width / size
    return Rect(Offset(board.left + cell % size * side, board.top + cell / size * side), Size(side, side))
}

/** The square under a point, or null off the board. */
internal fun cellAt(board: Rect, size: Int, at: Offset): Int? {
    if (!board.contains(at)) return null
    val side = board.width / size
    return ((at.y - board.top) / side).toInt().coerceAtMost(size - 1) * size + ((at.x - board.left) / side).toInt().coerceAtMost(size - 1)
}

/** Everything on the board, where [board] says in dp. [game]: the snake, when this person plays. */
@Composable
internal fun SlopPlay(model: SlopRoomModel, board: Rect, game: SnakeGame?, isAwake: Boolean) {
    val ground = currentGround()
    val pattern = model.pattern
    val size = pattern?.size ?: model.wait?.ask?.size ?: return
    val isStill = rememberReduceMotion()
    Box(Modifier.layoutFrame(board)) {
        Tried(model.played?.blocks.orEmpty(), size, ground, isStill)
        AnimatedVisibility(pattern != null, enter = fadeIn(tween(250, delayMillis = if (isStill) 0 else 350))) {
            val geometry = remember(pattern) {
                pattern?.let { GridGeometry(it.size, it.size, it.blocks, emptySet(), emptySet(), it.numbers) }
            } ?: return@AnimatedVisibility
            CrossyGrid(
                geometry, values = emptyMap(), selection = null, activeWord = emptySet(), presence = emptyMap(), ground = ground,
                cursorTint = CrewColors.person(ground, 0), modifier = Modifier.fillMaxWidth().clearAndSetSemantics {},
            )
        }
        if (pattern != null) {
            Starts(model, size, isPlaying = game != null)
            if (game != null) SnakeView(game, CrewColors.person(ground, model.slots[model.you] ?: 0).toColor(), isAwake, Modifier.fillMaxSize())
        }
        ForTalkBack(model, pattern, size)
    }
}

/** Squares that slide from one pattern to the next. With animations off a pattern is simply another. */
@Composable
private fun BoxScope.Tried(blocks: List<SlopBlock>, size: Int, ground: GridGround, isStill: Boolean) {
    class Place(val at: Offset, val shows: Float)

    fun place(block: SlopBlock) = Place(Offset((block.cell % size).toFloat(), (block.cell / size).toFloat()), if (block.isOn) 1f else 0f)
    val motion = remember(size) {
        object {
            val along = Animatable(1f)
            var from: Map<Int, Place> = emptyMap()
            var to: Map<Int, Place> = emptyMap()
            fun now(id: Int): Place? {
                val end = to[id] ?: return null
                val start = from[id] ?: Place(end.at, 0f)
                return Place(lerp(start.at, end.at, along.value), (start.shows + (end.shows - start.shows) * along.value).coerceIn(0f, 1f))
            }
        }
    }
    LaunchedEffect(blocks) {
        val next = blocks.associate { it.id to place(it) }
        // From where each has got to, so a pattern that comes early does not make them jump.
        motion.from = motion.to.keys.mapNotNull { id -> motion.now(id)?.let { id to it } }.toMap()
        val isFirst = motion.to.isEmpty()
        motion.to = next
        motion.along.snapTo(if (isFirst || isStill) 1f else 0f)
        if (motion.along.value < 1f) motion.along.animateTo(1f, spring(dampingRatio = 0.78f, stiffness = 224f))
    }
    val paper = ground.board.cell.toColor()
    val black = ground.board.block.toColor()
    val lines = ground.board.gridLine.toColor()
    Canvas(Modifier.matchParentSize().graphicsLayer { clip = true }.clearAndSetSemantics {}) {
        val side = this.size.width / size
        motion.along.value
        drawRect(paper)
        for (id in motion.to.keys) {
            val one = motion.now(id) ?: continue
            if (one.shows <= 0f) continue
            val wide = side * (0.2f + 0.8f * one.shows)
            drawRect(black, one.at * side + Offset((side - wide) / 2, (side - wide) / 2), Size(wide, wide), alpha = one.shows)
        }
        for (i in 0..size) {
            drawLine(lines, Offset(i * side, 0f), Offset(i * side, this.size.height), density)
            drawLine(lines, Offset(0f, i * side), Offset(this.size.width, i * side), density)
        }
    }
}

/** The colour round the square each picked, as the room will have their cursor. */
@Composable
private fun Starts(model: SlopRoomModel, size: Int, isPlaying: Boolean) {
    val ground = currentGround()
    val isStill = rememberReduceMotion()
    Box(Modifier.fillMaxSize().clearAndSetSemantics {}) {
        for (person in model.wait?.people.orEmpty()) {
            val start = person.start ?: continue
            if (isPlaying && person.userId == model.you) continue
            val color = CrewColors.person(ground, model.slots[person.userId] ?: 0).toColor()
            key(person.userId, start) {
                val come = remember { Animatable(if (isStill) 1f else 0f) }
                LaunchedEffect(Unit) { come.animateTo(1f, spring(dampingRatio = 0.7f, stiffness = 440f)) }
                BoxWithConstraints(Modifier.fillMaxSize()) {
                    val square = squareAt(Rect(0f, 0f, maxWidth.value, maxHeight.value), size, start).deflate(1f)
                    Box(
                        Modifier.layoutFrame(square).graphicsLayer {
                            alpha = come.value.coerceIn(0f, 1f)
                            scaleX = 1.6f - 0.6f * come.value
                            scaleY = scaleX
                        }.background(color.copy(alpha = 0.22f), RoundedCornerShape(3.dp)).border(2.5.dp, color, RoundedCornerShape(3.dp)),
                    )
                }
            }
        }
    }
}

/** TalkBack's board: one thing to move over, clue by clue, with where the cursor would start. It lies over the
 *  grid, which must not zoom or turn under a finger that steers. */
@Composable
private fun BoxScope.ForTalkBack(model: SlopRoomModel, pattern: SlopPattern?, size: Int) {
    val scope = rememberCoroutineScope()
    Box(
        Modifier.matchParentSize().pointerInput(Unit) {}.semantics {
            if (pattern == null) {
                contentDescription = Copy.slop.say.trying
                return@semantics
            }
            val starts = pattern.starts
            val now = model.yourStart
            contentDescription = Copy.slop.say.board(cols = size, rows = size)
            now?.let(pattern::entryAt)?.let { stateDescription = SlopWords.starting(it) }
            // Any other square, and none, stands before the first, as 0.
            val at = starts.indexOf(now ?: -1) + 1
            progressBarRangeInfo = ProgressBarRangeInfo(at.toFloat(), 0f..starts.size.toFloat(), steps = maxOf(0, starts.size - 1))
            setProgress { to ->
                val next = to.roundToInt()
                if (next !in 1..starts.size || next == at) return@setProgress false
                scope.launch { model.pick(starts[next - 1]) }
                true
            }
        },
    )
}
