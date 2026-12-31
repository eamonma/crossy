// The puzzles a crew solved last, in a row on its page: the last one first, each a cover in the colours of whoever
// solved it, with its name and the night. A press takes one up in the crystal where they all lie, one the reader missed
// too. Without a floor a press goes into the room, and one they missed is then no button. INV-6: colours and a pattern,
// and never a letter. The twin of iOS CrewLatestRow.

package crossy.ui.crews

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.RGBColor
import crossy.floor.V3
import crossy.protocol.CrewPerson
import crossy.protocol.CrewTile
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.floor.FloorLaid
import crossy.ui.floor.FloorLook
import crossy.ui.floor.FloorPuzzle
import crossy.ui.toColor
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal object CrewLatestRow {
    /** Points from the paper's edge to the first cover, and from one cover to the next. */
    const val EDGE = 16f
    const val GAP = 14f

    /** What is pressed goes on past the cover and its words by so much, half of the way to the next. */
    const val PRESS = 6f

    /** How wide a cover is: the last one in view is cut by about two thirds, which shows that the row goes on. Any less of
     *  it would be a sliver, and any more would look whole. */
    fun cover(wide: Float, isLarge: Boolean): Float {
        val seen = if (isLarge) 1f else max(3f, floor((wide - EDGE) / 124))
        return max(40f, (wide - EDGE - seen * GAP) / (seen + 0.36f))
    }
}

/** [takesUp]: there is a floor to take one up on. */
@Composable
internal fun CrewLatestRow(latest: List<CrewLatest>, people: List<CrewPerson>, takesUp: Boolean, onPress: (CrewLatest) -> Unit) {
    val called = remember(people) { CrewWords.calledInCrew(people) }
    val now by minuteClock()
    val isLarge = isLargeText()
    val press = CrewLatestRow.PRESS.dp
    val label = Copy.crews.page.together.row
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val cover = CrewLatestRow.cover(maxWidth.value, isLarge).dp
        val state = rememberLazyListState()
        LazyRow(
            Modifier.fillMaxWidth().semantics { contentDescription = label }, state,
            contentPadding = PaddingValues(horizontal = CrewLatestRow.EDGE.dp - press, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(CrewLatestRow.GAP.dp - press * 2),
            flingBehavior = rememberSnapFlingBehavior(state, SnapPosition.Start),
        ) {
            items(latest, key = { it.id }) { puzzle ->
                val night = remember(puzzle.completedAt, now) { CrewWords.night(puzzle.completedAt, now) }
                val name = CrewWords.puzzle(puzzle.face)
                val spoken = listOf(name, night, Copy.crews.page.together.by(names = CrewWords.solvers(puzzle.solve, called))).joinToString(". ")
                Box(
                    Modifier.clip(RoundedCornerShape(12.dp))
                        .then(if (takesUp || puzzle.open) Modifier.clickable(role = Role.Button) { onPress(puzzle) } else Modifier),
                ) {
                    Column(Modifier.padding(press).width(cover).clearAndSetSemantics { contentDescription = spoken }) {
                        Box(Modifier.size(cover), contentAlignment = Alignment.BottomStart) { CrewCover(puzzle) }
                        // As high for a short name as for a long one.
                        val lines = if (isLarge) 2 else 1
                        Column(Modifier.padding(top = 9.dp).heightIn(min = with(LocalDensity.current) { (20 * lines + 17).sp.toDp() })) {
                            Text(
                                name, color = currentGround().tokens.ink.toColor(), fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold,
                                maxLines = lines, overflow = TextOverflow.Ellipsis,
                            )
                            Text(night, color = CrewColors.quiet(currentGround()), fontSize = 13.sp, lineHeight = 17.sp, maxLines = lines, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}

/** The clay the colours lie on and how much of them there is, its edge that takes the light, its side, and the black
 *  squares: iOS CrewCover's and the website's (latest.css). [shine] and [dusk] are the light across it, [cast] its shadow. */
private class Clay(clay: Int, edge: Int, low: Int, black: Int, val much: Float, val shine: Float, val dusk: Float, val cast: Float) {
    val clay = RGBColor(clay)
    val edge = RGBColor(edge).toColor()
    val low = RGBColor(low).toColor()
    val black = RGBColor(black).toColor()

    companion object {
        val DAY = Clay(0xFAF8F3, 0xFDFCF8, 0xCFCABD, 0x26231F, much = 0.86f, shine = 0.2f, dusk = 0.07f, cast = 0.18f)
        val NIGHT = Clay(0x787E92, 0xA9B2C6, 0x596175, 0x0B0B10, much = 0.9f, shine = 0.1f, dusk = 0.25f, cast = 0.5f)
    }
}

/** A solved puzzle as a small glazed slab, as it lies on the floor: its colours run together the same way, with the black
 *  squares sharp over them. White clay until the colours come. */
@Composable
internal fun CrewCover(puzzle: CrewLatest) {
    val ground = currentGround()
    val clay = if (ground.isDark) Clay.NIGHT else Clay.DAY
    val face = puzzle.face
    val tile = puzzle.tile
    val colours by produceState<ImageBitmap?>(null, tile?.squares, ground) {
        value = tile?.let { withContext(Dispatchers.Default) { drawn(it, FloorLook(ground).people, clay) } } ?: value
    }
    val there by animateFloatAsState(if (colours == null) 0f else 1f, tween(200), label = "colours")
    val shape = RoundedCornerShape(3.dp)
    Box(
        Modifier.fillMaxWidth(if (face.cols >= face.rows) 1f else face.cols.toFloat() / face.rows).aspectRatio(face.cols.toFloat() / max(1, face.rows))
            .drawBehind { drawSide(clay) }
            .clip(shape).background(clay.clay.toColor())
            .drawWithCache {
                val black = Path()
                // On whole pixels, so that no light is seen between two of them.
                fun x(col: Int) = (size.width * col / face.cols).roundToInt().toFloat()
                fun y(row: Int) = (size.height * row / face.rows).roundToInt().toFloat()
                for ((r, row) in face.mask.withIndex()) for ((c, square) in row.withIndex()) {
                    if (square == '#') black.addRect(Rect(x(c), y(r), x(c + 1), y(r + 1)))
                }
                val light = Brush.linearGradient(listOf(Color.White.copy(alpha = clay.shine), Color.Transparent, Color.Black.copy(alpha = clay.dusk)), Offset.Zero, Offset(size.width, size.height))
                onDrawBehind {
                    colours?.let { drawImage(it, dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()), alpha = there, filterQuality = FilterQuality.High) }
                    drawPath(black, clay.black)
                    drawRect(light)
                }
            }
            .border(1.5.dp, clay.edge, shape),
    )
}

/** Its side under it, and what it keeps from the paper. */
private fun DrawScope.drawSide(clay: Clay) = drawIntoCanvas { canvas ->
    val round = 3.dp.toPx()
    val down = 2.dp.toPx()
    val paint = Paint().apply { color = clay.low }
    paint.asFrameworkPaint().setShadowLayer(5.dp.toPx(), 2.dp.toPx(), 3.dp.toPx(), Color.Black.copy(alpha = clay.cast).toArgb())
    canvas.drawRoundRect(0f, down, size.width, size.height + down, round, round, paint)
}

/** Points along a side of the picture of its colours. */
private const val SIDE = 48

private fun drawn(tile: CrewTile, people: List<V3>, clay: Clay): ImageBitmap? {
    val puzzle = FloorLaid.puzzleOf(tile) ?: return null
    val field = FloorPuzzle.field(puzzle.squares, puzzle.stone.cols, puzzle.stone.rows, people, SIDE)
    val bare = intArrayOf(clay.clay.red, clay.clay.green, clay.clay.blue)
    val points = IntArray(SIDE * SIDE) { at ->
        val left = 1 - field[at * 4 + 3] * clay.much
        fun of(k: Int) = (field[at * 4 + k] * 255 * clay.much + bare[k] * left).toInt().coerceIn(0, 255)
        (0xFF shl 24) or (of(0) shl 16) or (of(1) shl 8) or of(2)
    }
    return android.graphics.Bitmap.createBitmap(points, SIDE, SIDE, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}
