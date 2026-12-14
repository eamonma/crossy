// Crosstopher, live: one Canvas that draws his room, his body and his eyes in the same pass, so body
// and eyes are never a frame apart. His body and room are renders from his own Blender scene; his
// eyes are drawn from the scene's maths (crossy.design.crosstopher.CrosstopherRig), so they blink,
// look at a point and ease between expressions. The Compose twin of apps/web/src/crosstopher/stage.ts
// and draw.ts, and of the iOS CrosstopherView.
//
// What he is drawn on is a plate set (CrosstopherPlates): `scene-wide`, him in his cell with the gold
// seat beside him (his body baked into the room), and `tile`, him alone, square on (a board's black
// square). `Flat` is no set: eyes only, over a flat face the caller draws. Decorative: hidden from
// TalkBack, which reads the screen's own words. Reduce Motion (animations removed): no blinks and no
// drift, and an expression changes at once; no frame loop runs.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import crossy.design.crosstopher.CrosstopherCamera
import crossy.design.crosstopher.CrosstopherExpression
import crossy.design.crosstopher.CrosstopherRig
import crossy.design.crosstopher.CrosstopherSide
import crossy.design.crosstopher.EyeFrame
import crossy.design.crosstopher.EyeFrames
import crossy.design.crosstopher.EyeRig
import crossy.design.crosstopher.EyeShape
import crossy.design.crosstopher.Vec2
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What he is drawn on. */
sealed interface CrosstopherFace {
    /** A bundled plate set by name (CrosstopherPlates). */
    data class Plate(val name: String) : CrosstopherFace

    /** No camera: eyes over a flat face the caller draws, the pupil this ink. */
    data class Flat(val ink: Color) : CrosstopherFace
}

/**
 * Him, live. `gaze` is a gaze vector to hold (x right, z up, each -1..1), or null for the
 * expression's own. `blinks`: whether he blinks on his own. `onReady` runs once his pictures are
 * decoded and the first frame of him can draw (at once for a flat face), so a caller can start a
 * beat only when he is there to play it.
 */
@Composable
fun Crosstopher(
    face: CrosstopherFace,
    expression: CrosstopherExpression,
    dark: Boolean,
    modifier: Modifier = Modifier,
    gaze: Vec2? = null,
    blinks: Boolean = true,
    reduceMotion: Boolean = rememberReduceMotion(),
    onReady: () -> Unit = {},
) {
    val context = LocalContext.current
    val plateName = (face as? CrosstopherFace.Plate)?.name
    val set by produceState<PlateSet?>(null, plateName, dark) {
        value = plateName?.let { withContext(Dispatchers.IO) { CrosstopherPlates.load(context, it, dark) } }
    }
    val ready = plateName == null || set != null
    val onReadyNow by rememberUpdatedState(onReady)
    LaunchedEffect(ready) { if (ready) onReadyNow() }

    val rig = remember { EyeRig(expression, reduce = reduceMotion) }
    var shapes by remember { mutableStateOf(rig.shapes()) }
    LaunchedEffect(expression, gaze, blinks, reduceMotion) {
        rig.reduce = reduceMotion
        rig.blinkEvery = if (blinks) 4.2 else 0.0
        rig.setExpression(expression)
        rig.look(gaze)
        if (reduceMotion) {
            // The target at once, and no clock: he holds still until something he shows changes.
            rig.step(1.0 / 60)
            shapes = rig.shapes()
            return@LaunchedEffect
        }
        var last = withFrameNanos { it }
        while (true) {
            withFrameNanos { now ->
                val dt = min(0.05, max(0.0, (now - last) / 1e9))
                last = now
                if (rig.step(dt)) shapes = rig.shapes()
            }
        }
    }

    Canvas(modifier.clearAndSetSemantics {}) {
        if (!ready) return@Canvas
        val s = set
        if (plateName != null) {
            if (s == null) return@Canvas
            val rect = plateRect(s.manifest.aspect, s.manifest.align, size)
            s.plate?.let { drawImage(it, dstOffset = rect.offset, dstSize = rect.size, filterQuality = FilterQuality.High) }
            s.him?.let { him ->
                val m = s.manifest
                val b = m.him ?: listOf(0.0, 0.0, m.geometry.width, m.geometry.height)
                val x = rect.x + b[0] / m.geometry.width * rect.w
                val y = rect.y + b[1] / m.geometry.height * rect.h
                val w = b[2] / m.geometry.width * rect.w
                val h = b[3] / m.geometry.height * rect.h
                drawImage(
                    him,
                    dstOffset = IntOffset(x.roundToInt(), y.roundToInt()),
                    dstSize = IntSize(w.roundToInt(), h.roundToInt()),
                    filterQuality = FilterQuality.High,
                )
            }
            drawEyes(s.frames, shapes, CrosstopherLook.of(dark), rect)
        } else {
            val flat = face as CrosstopherFace.Flat
            drawEyes(CrosstopherCamera.flat, shapes, CrosstopherLook.flat(flat.ink), PlateRect(0.0, 0.0, size.width.toDouble(), size.height.toDouble()))
        }
    }
}

/** The plate's rect in a view, as CSS object-fit: cover places it, at the set's align. */
internal data class PlateRect(val x: Double, val y: Double, val w: Double, val h: Double) {
    val offset: IntOffset get() = IntOffset(x.roundToInt(), y.roundToInt())
    val size: IntSize get() = IntSize(w.roundToInt(), h.roundToInt())
}

internal fun plateRect(aspect: Double, align: Vec2, size: Size): PlateRect {
    val pw = max(size.width.toDouble(), size.height * aspect)
    val ph = pw / aspect
    return PlateRect((size.width - pw) * align.x, (size.height - ph) * align.y, pw, ph)
}

/** Bone and ink as each plate renders them (sampled from the renders, as on the web and iOS). */
internal data class CrosstopherLook(
    val bone: Color,
    val ink: Color,
    /** The inlay's pressed rim: its upper left lip in shade, its lower right catching light. Null on a
     *  flat face, which has no relief. */
    val rimDark: Color?,
    val rimLight: Color?,
) {
    companion object {
        private val LIGHT = CrosstopherLook(
            bone = Color(0xFFE1DCCE),
            ink = Color(0xFF060305),
            rimDark = Color(70, 58, 30).copy(alpha = 0.30f),
            rimLight = Color(255, 253, 244).copy(alpha = 0.85f),
        )
        private val DARK = CrosstopherLook(
            bone = Color(0xFFEFE8DD),
            ink = Color(0xFF040102),
            rimDark = Color(70, 58, 30).copy(alpha = 0.22f),
            rimLight = Color(255, 255, 250).copy(alpha = 0.7f),
        )

        fun of(dark: Boolean): CrosstopherLook = if (dark) DARK else LIGHT

        /** A flat face: the mark's bone, the pupil the board's own block colour. */
        fun flat(ink: Color) = CrosstopherLook(bone = Color(0xFFEDEAE2), ink = ink, rimDark = null, rimLight = null)
    }
}

/** Body units are drawn scaled up by this, so paths are built at a size the rasteriser is happy with;
 *  the eye's transform divides it back out. */
private const val UNIT = 100f

private fun DrawScope.drawEyes(frames: EyeFrames, shapes: Map<CrosstopherSide, EyeShape>, look: CrosstopherLook, rect: PlateRect) {
    for (side in CrosstopherSide.entries) {
        val g = shapes[side] ?: continue
        drawEye(g, frames[side], rect, look)
    }
}

/** One eye in its own frame on the plate, so body units go straight to the screen: the enamel inlay
 *  between the lids, its pressed-in rim, the pupil in his own ink, the catchlights; or, shut, one bone
 *  stroke. */
private fun DrawScope.drawEye(g: EyeShape, f: EyeFrame, rect: PlateRect, look: CrosstopherLook) {
    val m = Matrix().apply {
        val v = values
        v[Matrix.ScaleX] = (f.ex.x * rect.w).toFloat() / UNIT
        v[Matrix.SkewY] = (f.ex.y * rect.h).toFloat() / UNIT
        v[Matrix.SkewX] = (f.ez.x * rect.w).toFloat() / UNIT
        v[Matrix.ScaleY] = (f.ez.y * rect.h).toFloat() / UNIT
        v[Matrix.TranslateX] = (rect.x + f.o.x * rect.w).toFloat()
        v[Matrix.TranslateY] = (rect.y + f.o.y * rect.h).toFloat()
    }
    fun u(v: Double) = (v * UNIT).toFloat()
    withTransform({ transform(m) }) {
        if (g.inlay) {
            // The lids are two half planes, as in eye_fields: z - x * slope < zTop, z > zBot.
            val lids = Path().apply {
                moveTo(u(-1.0), u(g.zTop - g.slope))
                lineTo(u(1.0), u(g.zTop + g.slope))
                lineTo(u(1.0), u(g.zBot))
                lineTo(u(-1.0), u(g.zBot))
                close()
            }
            val corner = u(min(g.hw, g.hh))
            val outline = Path().apply {
                addRoundRect(RoundRect(u(-g.hw), u(-g.hh), u(g.hw), u(g.hh), CornerRadius(corner, corner)))
            }
            clipPath(lids) {
                drawPath(outline, look.bone)
                clipPath(outline) {
                    if (look.rimDark != null && look.rimLight != null) {
                        drawPath(
                            outline,
                            Brush.linearGradient(
                                0f to look.rimDark,
                                0.42f to Color.Transparent,
                                0.62f to Color.Transparent,
                                1f to look.rimLight,
                                start = Offset(u(-g.hw), u(g.hh)),
                                end = Offset(u(g.hw), u(-g.hh)),
                            ),
                            style = Stroke(width = u(g.r * 0.085)),
                        )
                    }
                    drawCircle(look.ink, radius = u(g.pupil.r), center = Offset(u(g.pupil.x), u(g.pupil.z)))
                    for (c in g.catchlights) {
                        if (c.alpha <= 0.01) continue
                        drawCircle(look.bone, radius = u(c.r), center = Offset(u(c.x), u(c.z)), alpha = c.alpha.toFloat())
                    }
                }
            }
        }
        val c = g.closed
        if (c.alpha > 0.004) {
            val path = Path()
            CrosstopherRig.closedPoints(c).forEachIndexed { i, p ->
                if (i == 0) path.moveTo(u(p.x), u(p.y)) else path.lineTo(u(p.x), u(p.y))
            }
            drawPath(
                path,
                look.bone,
                alpha = c.alpha.toFloat(),
                style = Stroke(width = u(c.stroke * 2), cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }
    }
}
