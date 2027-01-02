// The board an ending turns into, over the room's own (PROTOCOL.md section 12, "Showing an ending"), on a canvas that is
// drawn by the ending's clock. It covers all that it lies on, so nobody's colour, cursor or word is in it.

package crossy.ui.ending

import android.graphics.RectF
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.pictures.saved
import crossy.ui.toColor

/** Less than a screen can show, and more than nothing, which would not be drawn: an ending is drawn once before anybody
 *  sees it, since the first drawing of anything is slow. */
private const val UNSEEN = 0.001f

/** How wide a square is where an ending plays, in dp, at the most: the [width] of the screen shared out. What is drawn
 *  once for it is then as sharp as the board beside it. */
internal fun endingSquare(cols: Int, width: Int): Float = minOf(GridCamera.MAX_CELL_POINTS, width.toFloat() / cols)

/** [home] is where the finished board stands in this frame, and [room] what of the frame the board may step back into,
 *  both in dp. */
@Composable
internal fun EndingStage(ending: PuzzleEnding, geometry: GridGeometry, ground: GridGround, home: GridCamera, room: Rect, modifier: Modifier = Modifier) {
    val piece = ending.piece ?: return
    val motion = ending.motion
    if (motion == null && !ending.isReady) return
    var now by remember { mutableDoubleStateOf(ending.now()) }
    val runs = motion != null
    LaunchedEffect(runs) { while (runs) withFrameNanos { now = ending.now() } }
    // While it plays it takes every touch, so none reaches the board under it.
    val touches = if (ending.play == null) Modifier else Modifier.pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent() } }
    Canvas(
        modifier.then(touches).clearAndSetSemantics {}.graphicsLayer {
            // By itself only while it goes corner to corner, since a layer costs a screen of pixels at every frame.
            compositingStrategy = if (motion?.edge(now) == null) CompositingStrategy.Auto else CompositingStrategy.Offscreen
            clip = true
            alpha = motion?.opacity(now)?.toFloat() ?: UNSEEN
        },
    ) {
        drawRect(ground.tokens.canvas.toColor())
        val stepped = motion?.stepped(now) ?: 0.0
        val away = EndingMotion.steppedBack(home, geometry.rows, geometry.cols, piece.reach, room)
        val camera = home.interpolated(away, stepped.toFloat())
        // Taken here, since a platform canvas has a density of its own.
        val unit = camera.scale * density
        val (left, top) = camera.offsetX * density to camera.offsetY * density
        drawContext.canvas.nativeCanvas.saved {
            translate(left, top)
            scale(unit, unit)
            piece.draw(this, EndingFrame(motion?.ms(now) ?: 0.0, motion?.play?.isStill == true, seen(camera)))
        }
        motion?.edge(now)?.let { edge -> goesFrom(edge, home, geometry) }
    }
}

/** All of the canvas, in module units from the grid's corner. */
private fun DrawScope.seen(camera: GridCamera): RectF {
    fun along(px: Float, offset: Float) = (px / density - offset) / camera.scale
    return RectF(along(0f, camera.offsetX), along(0f, camera.offsetY), along(size.width, camera.offsetX), along(size.height, camera.offsetY))
}

/** What has gone along the board's diagonal is clear. What is off the board goes with the corner it is nearest. */
private fun DrawScope.goesFrom(edge: ClosedFloatingPointRange<Double>, home: GridCamera, geometry: GridGeometry) {
    fun at(t: Double) = Offset(
        home.offsetX + GridCamera.boardWidth(geometry.cols) * home.scale * t.toFloat(), home.offsetY + GridCamera.boardHeight(geometry.rows) * home.scale * t.toFloat(),
    ) * density
    drawRect(Brush.linearGradient(listOf(Color.Transparent, Color.Black), at(edge.start), at(edge.endInclusive)), blendMode = BlendMode.DstIn)
}
