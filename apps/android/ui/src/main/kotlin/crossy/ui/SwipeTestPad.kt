// The swipe test pad (design/settings/UX.md, "Swipe sensitivity"; twin of apps/ios SwipeTestPad.swift).
// The classifier's accept regions are drawn at true size, in dp, around wherever the finger lands: the
// clear center is the travel floor, the four shaded wedges are where a swipe counts (left and right:
// previous and next clue; up and down: switch direction; the pad assumes an Across clue), and the
// gaps between them are too diagonal. A trail follows the finger; on lift the wedge that counted
// lights, and a flick-assist rescue draws its predicted carry as a dashed line. The verdict itself is
// SwipePadVerdict, the real classifier under the real tuning; this view only draws the regions that
// classifier accepts and reports the drag the way the grid receives it: the translation in dp, and
// the predicted end synthesized from the same VelocityTracker projection (SwipeClassifier.predictedEnd).

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import crossy.ui.copy.Copy

/** One swipe on the pad, in the pad's own dp: where it went down, where the finger is (or lifted),
 *  and the two translations the classifier judges. */
internal data class SwipePadShot(
    val origin: Offset,
    val end: Offset,
    val translation: SwipeVector,
    val predicted: SwipeVector,
)

internal const val SWIPE_PAD_HEIGHT_DP = 164

/** Far enough that every wedge runs off the pad at any touch-down point. */
private const val REACH = 700f

@Composable
internal fun SwipeTestPad(
    tuning: SwipeTuning,
    shot: SwipePadShot?,
    // The lifted swipe's verdict under the drawn preset; null while live or idle.
    verdict: SwipePadVerdict?,
    accent: Color,
    g: SettingsGround,
    onShot: (shot: SwipePadShot, live: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val report = rememberUpdatedState(onShot)
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(SWIPE_PAD_HEIGHT_DP.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(g.canvas)
            .semantics { contentDescription = Copy.settings.solving.swipe.padIdle }
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    val tracker = VelocityTracker()
                    tracker.addPosition(down.uptimeMillis, down.position)
                    val origin = down.position / density
                    fun shotAt(position: Offset, predicted: SwipeVector?): SwipePadShot {
                        val end = position / density
                        val t = SwipeVector(end.x - origin.x, end.y - origin.y)
                        return SwipePadShot(origin, end, t, predicted ?: t)
                    }
                    report.value(shotAt(down.position, null), true)
                    var last = down.position
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        if (!change.pressed) {
                            last = change.position
                            change.consume()
                            break
                        }
                        tracker.addPosition(change.uptimeMillis, change.position)
                        last = change.position
                        // Consume so the page's scroll never claims a vertical swipe on the pad.
                        change.consume()
                        report.value(shotAt(last, null), true)
                    }
                    // The grid's own projection: translation plus lift-off velocity over the window.
                    val v = tracker.calculateVelocity()
                    val lifted = shotAt(last, null)
                    val predicted = SwipeClassifier.predictedEnd(lifted.translation, SwipeVector(v.x / density, v.y / density))
                    report.value(lifted.copy(predicted = predicted), false)
                }
            },
    ) {
        val d = density
        val o = (shot?.origin ?: Offset(size.width / 2 / d, size.height / 2 / d))
        val f = tuning.minimumTravel
        val r = tuning.dominanceRatio
        val lit = (verdict?.outcome as? SwipePadVerdict.Outcome.Counts)?.wedge
        val shade = if (g.isDark) 0.10f else 0.07f
        val l = REACH

        for (wedge in SwipePadVerdict.Wedge.entries) {
            // The accept region of SwipeClassifier.classify: the dominant axis at least the travel
            // floor, and at least `ratio` times the other axis.
            val pts = when (wedge) {
                SwipePadVerdict.Wedge.RIGHT -> listOf(f to -f / r, l to -l / r, l to l / r, f to f / r)
                SwipePadVerdict.Wedge.LEFT -> listOf(-f to -f / r, -l to -l / r, -l to l / r, -f to f / r)
                SwipePadVerdict.Wedge.UP -> listOf(-f / r to -f, -l / r to -l, l / r to -l, f / r to -f)
                SwipePadVerdict.Wedge.DOWN -> listOf(-f / r to f, -l / r to l, l / r to l, f / r to f)
            }
            val path = Path().apply {
                pts.forEachIndexed { i, (x, y) ->
                    val px = (o.x + x) * d
                    val py = (o.y + y) * d
                    if (i == 0) moveTo(px, py) else lineTo(px, py)
                }
                close()
            }
            drawPath(path, g.ink.copy(alpha = if (wedge == lit) 0.22f else shade))
        }

        if (shot != null) {
            val carry = verdict?.carry
            if (carry != null && verdict?.flickRescued == true) {
                drawLine(
                    accent,
                    shot.end * d,
                    Offset((o.x + carry.dx) * d, (o.y + carry.dy) * d),
                    strokeWidth = 2f * d,
                    cap = StrokeCap.Round,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f * d, 4f * d)),
                )
            }
            drawLine(accent, o * d, shot.end * d, strokeWidth = 3f * d, cap = StrokeCap.Round)
            drawCircle(accent, radius = 6f * d, center = shot.end * d)
        }

        drawCircle(g.cell, radius = 8f * d, center = o * d)
        drawCircle(if (shot == null) g.ink else accent, radius = 7f * d, center = o * d, style = Stroke(width = 2f * d))
    }
}
