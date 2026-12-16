// The board's finish wake and milestone glance share a hit-inert layer and the board's coordinates.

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
import androidx.compose.runtime.key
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
import crossy.design.crosstopher.BoardWakeRun
import crossy.design.crosstopher.FinishWake
import crossy.design.crosstopher.FinishWakeBeats
import crossy.design.crosstopher.WakeKind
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
    fitBoard: Boolean = false,
) {
    BoardWakeLayer(
        BoardWakeRun(wake.block, wake.gaze, WakeKind.FINISH, startedAt), geometry, ground, modifier,
        camera, heldAt, fitBoard,
    )
}

@Composable
internal fun BoardWakeLayer(
    run: BoardWakeRun,
    geometry: GridGeometry,
    ground: GridGround,
    modifier: Modifier = Modifier,
    camera: GridCamera? = null,
    heldAt: Double? = null,
    fitBoard: Boolean = false,
) = key(run) {
    var elapsed by remember { mutableDoubleStateOf(heldAt ?: (reactionNow() - run.startedAt)) }
    LaunchedEffect(heldAt) {
        if (heldAt != null) {
            elapsed = heldAt
            return@LaunchedEffect
        }
        while (elapsed < FinishWakeBeats.duration(run.kind)) {
            withFrameNanos { elapsed = reactionNow() - run.startedAt }
        }
    }
    val phase = FinishWakeBeats.phase(elapsed, run.kind)
    val up = FinishWakeBeats.lifted(elapsed, run.kind)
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
        val unit = if (fitBoard) vw / (cols * GridModule.UNIT) else cam.scale
        val originX = if (fitBoard) 0f else cam.offsetX
        val originY = if (fitBoard) 0f else cam.offsetY
        val col = run.block % cols
        val row = run.block / cols
        val cell = GridModule.UNIT * unit
        val x = originX + col * GridModule.UNIT * unit
        val y = originY + row * GridModule.UNIT * unit
        // Tile or flat is chosen once, at the cell size the finish happened at.
        val glazed = remember { cell >= FinishWakeBeats.GLAZE_AT }
        Box(Modifier.offset(x.dp, y.dp).size(cell.dp)) {
            // His cell, as he lifts out of it: the board's hairline colour, an empty cell's frame.
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = lift }
                    .background(ground.board.gridLine.toColor()),
            )
            val expression = FinishWakeBeats.expression(phase)
            val gaze = if (phase == FinishWakeBeats.Phase.LOOK) run.gaze else null
            // Seven seconds is long enough to stare: he blinks on his own while he looks, as on the web.
            val blinks = run.kind == WakeKind.FINISH && phase == FinishWakeBeats.Phase.LOOK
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
