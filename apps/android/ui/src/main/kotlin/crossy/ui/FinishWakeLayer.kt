// The finish wake on the board: once per game, on a finish seen live, the black square beside the
// last square filled lifts out of its cell, opens its eyes, looks at that square, holds, and closes;
// then the board is the board again (crossy.design.crosstopher.FinishWakeRun decides, FinishWakeBeats
// times it). He is drawn over the board, never in it: a hit-inert layer on the block's cell, through
// the grid camera's transform, so nothing the board does is touched and nothing here can move the
// board. From a cell of 56 dp he is the rendered tile; below that, a flat face with drawn eyes. The
// Compose twin of apps/web/src/crosstopher/FinishWake.tsx and the iOS FinishWakeLayer.

package crossy.ui

import android.os.Build
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import crossy.design.crosstopher.FinishWake
import crossy.design.crosstopher.FinishWakeBeats
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/** The wake's ease, the web's `cubic-bezier(0.16, 1, 0.3, 1)`: a strong ease-out. */
private val LiftEasing = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)

/**
 * Draw the wake over the grid. Give it the grid's own `fillMaxWidth().aspectRatio(cols / rows)`, as
 * the sticker layer has, so its cell math matches CrossyGrid's exactly; `camera` is the grid's live
 * transform (null at rest, the fit-to-width). `startedAt` is the wake's start on [reactionNow]'s
 * clock; `heldAt`, when set, holds the beats at that many seconds in (the lab's stills).
 */
@Composable
fun FinishWakeLayer(
    wake: FinishWake,
    startedAt: Double,
    geometry: GridGeometry,
    ground: GridGround,
    modifier: Modifier = Modifier,
    camera: GridCamera? = null,
    heldAt: Double? = null,
) {
    var elapsed by remember(wake, startedAt) { mutableDoubleStateOf(heldAt ?: (reactionNow() - startedAt)) }
    LaunchedEffect(wake, startedAt, heldAt) {
        if (heldAt != null) {
            elapsed = heldAt
            return@LaunchedEffect
        }
        while (elapsed < FinishWakeBeats.DURATION) {
            withFrameNanos { elapsed = reactionNow() - startedAt }
        }
    }
    val phase = FinishWakeBeats.phase(elapsed)
    val up = FinishWakeBeats.lifted(elapsed)
    val lift by animateFloatAsState(
        targetValue = if (up) 1f else 0f,
        animationSpec = if (heldAt != null) tween(0) else tween((FinishWakeBeats.LIFT_DURATION * 1000).toInt(), easing = LiftEasing),
        label = "finish-wake-lift",
    )

    BoxWithConstraints(modifier.clearAndSetSemantics {}) {
        val cols = geometry.cols
        // The grid's own camera: the one it reported, or the rest it opens at (CrossyGrid resolves a
        // null camera the same way, so a small board held under the zoom ceiling and centred lines up
        // too). Scale is dp per module unit, offset the board origin in dp.
        val vw = maxWidth.value
        val vh = maxHeight.value
        val cam = (camera ?: GridCamera.initial(vw, vh, geometry.rows, cols)).clamped(vw, vh, geometry.rows, cols)
        val unit = cam.scale
        val originX = cam.offsetX
        val originY = cam.offsetY
        val col = wake.block % cols
        val row = wake.block / cols
        val cell = GridModule.UNIT * unit
        val x = originX + col * GridModule.UNIT * unit
        val y = originY + row * GridModule.UNIT * unit
        // Tile or flat is chosen once, at the cell size the finish happened at.
        val glazed = remember(wake) { cell >= FinishWakeBeats.GLAZE_AT }
        Box(Modifier.offset(x.dp, y.dp).size(cell.dp)) {
            // His cell, as he lifts out of it: the board's hairline colour, an empty cell's frame.
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = lift }
                    .background(ground.board.gridLine.toColor()),
            )
            val expression = FinishWakeBeats.expression(phase)
            val gaze = if (phase == FinishWakeBeats.Phase.LOOK) wake.gaze else null
            // Seven seconds is long enough to stare: he blinks on his own while he looks, as on the web.
            val blinks = phase == FinishWakeBeats.Phase.LOOK
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        alpha = lift
                        rotationZ = (FinishWakeBeats.LIFT_DEGREES * lift).toFloat()
                    },
                contentAlignment = Alignment.Center,
            ) {
                if (glazed) {
                    // The tile is rendered a hair proud of its cell, with a soft drop under him.
                    Box(Modifier.requiredSize((cell * 1.1f).dp)) {
                        TileShadow(dark = ground.isDark, modifier = Modifier.fillMaxSize().offset(y = 2.dp))
                        Crosstopher(
                            face = CrosstopherFace.Plate("tile"),
                            expression = expression,
                            dark = ground.isDark,
                            gaze = gaze,
                            blinks = blinks,
                            reduceMotion = false,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                } else {
                    Box(
                        Modifier
                            .fillMaxSize()
                            .background(ground.board.block.toColor(), RoundedCornerShape(14)),
                    )
                    Crosstopher(
                        face = CrosstopherFace.Flat(ground.board.block.toColor()),
                        expression = expression,
                        dark = ground.isDark,
                        gaze = gaze,
                        blinks = blinks,
                        reduceMotion = false,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

/** The web's `drop-shadow(0 2px 3px rgb(20 16 8 / 0.28))`. */
private val WakeShadow = Color(20, 16, 8).copy(alpha = 0.28f)

/** His drop under the lifted tile: the tile's own silhouette in the shadow's colour, softened where
 *  the platform can blur a layer (API 31); without blur the drop is left out rather than drawn hard. */
@Composable
private fun TileShadow(dark: Boolean, modifier: Modifier) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val context = LocalContext.current
    val set by produceState<PlateSet?>(null, dark) {
        value = withContext(Dispatchers.IO) { CrosstopherPlates.load(context, "tile", dark) }
    }
    val him = set?.him ?: return
    Canvas(
        modifier.graphicsLayer {
            val r = 1.5.dp.toPx()
            renderEffect = BlurEffect(r, r)
        },
    ) {
        drawImage(
            him,
            dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()),
            colorFilter = ColorFilter.tint(WakeShadow, BlendMode.SrcIn),
        )
    }
}
