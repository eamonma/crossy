// A show as it plays on the board that was solved (PROTOCOL.md section 12, "A show"): that board as it stood, the
// squares that are no longer as it has them, and what has left its square. It is told where the board is and how far in
// the show is, and nothing else. It lies exactly on the board, at its size, so its first moment is the board. The twin of
// apps/web/src/art/ending/StagedBoard.tsx and iOS ShowBoard.

package crossy.ui.show

import android.graphics.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import crossy.stage.StagePose
import crossy.ui.GridCamera
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.saved
import kotlin.math.ceil
import kotlin.math.floor

/**
 * Nothing of it is clipped: what goes past the grid is seen as far as whoever places this lets it be.
 *
 * @param camera where the board stands in this view
 * @param ms how far in the show is. It is read as the board is drawn, so a show that plays composes nothing.
 */
@Composable
internal fun ShowBoard(staged: StagedShow, ground: GridGround, camera: GridCamera, modifier: Modifier = Modifier, ms: () -> Double) {
    val assets = LocalContext.current.assets
    val density = LocalDensity.current.density
    val place = BoardPlace(camera.offsetX * density, camera.offsetY * density, px = camera.scale * density, staged.geometry.cols, staged.geometry.rows)
    val faces = remember(assets) { ShowFaces(assets) }
    val painter = remember(staged, ground, faces, place.px) { ShowPainter(staged, ground, faces, place.px) }
    val time by rememberUpdatedState(ms)
    // Each part is drawn again only when there is something else of it to draw.
    val moment = remember(painter) { derivedStateOf { painter.momentAt(time()) } }
    val board by remember(moment) { derivedStateOf { moment.value.board } }
    val floor by remember(moment) { derivedStateOf { moment.value.floor } }
    val over by remember(moment) { derivedStateOf { moment.value.over } }
    Box(modifier.clearAndSetSemantics {}.graphicsLayer { turn(board, place) }) {
        Sheet(place) { painter.drawRest(it) }
        Sheet(place) { painter.drawFloor(it, floor) }
        Spacer(Modifier.fillMaxSize().drawBehind { drawIntoCanvas { canvas -> place.on(canvas.nativeCanvas) { painter.drawOver(it, over) } } })
    }
}

/** Where a board is, in the screen's points: its corner, and how many of them a module unit has. */
private data class BoardPlace(val x: Float, val y: Float, val px: Float, val cols: Int, val rows: Int) {
    val width: Float get() = cols * GridModule.UNIT * px
    val height: Float get() = rows * GridModule.UNIT * px

    /** In module units, down from the board's corner. */
    inline fun on(canvas: Canvas, draw: (Canvas) -> Unit) = canvas.saved {
        translate(x, y)
        scale(px, px)
        draw(this)
    }
}

/** Something that covers the board, kept by the graphics chip as one picture until there is something else on it. */
@Composable
private fun Sheet(place: BoardPlace, draw: (Canvas) -> Unit) {
    // The board's frame is as much past its edge as half of a line is wide.
    val past = GridModule.FRAME_STROKE * place.px
    val corner = IntOffset(floor(place.x - past).toInt(), floor(place.y - past).toInt())
    val size = IntSize(ceil(place.width + 2 * past).toInt() + 1, ceil(place.height + 2 * past).toInt() + 1)
    val here = place.copy(x = place.x - corner.x, y = place.y - corner.y)
    Spacer(
        Modifier.layout { measurable, _ ->
            val sheet = measurable.measure(Constraints.fixed(size.width, size.height))
            layout(0, 0) { sheet.place(corner) }
        }.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
            .drawBehind { drawIntoCanvas { canvas -> here.on(canvas.nativeCanvas, draw) } },
    )
}

/** The whole board turns and grows about its middle. */
private fun GraphicsLayerScope.turn(pose: StagePose, place: BoardPlace) {
    val square = GridModule.UNIT * place.px
    transformOrigin = TransformOrigin((place.x + place.width / 2) / size.width, (place.y + place.height / 2) / size.height)
    translationX = pose.x.toFloat() * square
    translationY = pose.y.toFloat() * square
    rotationZ = pose.turn.toFloat()
    scaleX = pose.size.toFloat()
    scaleY = pose.size.toFloat()
}
