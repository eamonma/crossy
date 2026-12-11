// The loading skeleton's one primitive (docs/design/loading.md, "blank paper"): a quiet block where
// ink will land, painted as the ground's own ink laid thin over whatever surface it sits on. Real
// components draw it inside their own frames (PuzzleCard, the library card, the Settings root), so a
// loading card and a loaded card share padding, gaps and radii and cannot drift.
//
// The clock is shared by every block on a screen: the frame stands at once, the blocks hold
// transparent through the 150 ms wait, fade in over 200 ms, and only then does one slow sheen sweep
// the whole screen, a single band across every block at once rather than one per block. The clock
// reads real frame times, never the animator scale, so the wait holds when system animations are
// off; that switch (rememberReduceMotion) cuts the sheen and leaves still blocks. The constants live
// in :design Motion.Loading, twins of the web and iOS.
//
// Blocks are silent: each clears its semantics, and the region carries one label (loadingRegion).

package crossy.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import crossy.design.Motion
import kotlinx.coroutines.delay

/** The blocks' paint: the ground's ink at a thin coat, so a block reads as the paper it sits on
 *  waiting for ink, on a card and on a Settings group alike (SkeletonToneTests holds the range). The
 *  sheen's peak is the same ink a little thicker. */
internal object SkeletonTone {
    private const val STUDIO_BLOCK = 0.07f
    private const val STUDIO_SHEEN = 0.115f
    private const val OBSERVATORY_BLOCK = 0.08f
    private const val OBSERVATORY_SHEEN = 0.12f

    fun block(ground: GridGround): Color =
        ground.tokens.ink.toColor().copy(alpha = if (ground.isDark) OBSERVATORY_BLOCK else STUDIO_BLOCK)

    fun sheen(ground: GridGround): Color =
        ground.tokens.ink.toColor().copy(alpha = if (ground.isDark) OBSERVATORY_SHEEN else STUDIO_SHEEN)
}

/** The loading clock as pure functions of the milliseconds since the region first stood. */
internal object SkeletonTiming {
    private val delayMs = Motion.Loading.barDelayMs.toLong()
    private val fadeMs = Motion.Loading.barFadeMs.toLong()
    private val periodMs = Motion.Loading.sheenPeriodMs.toLong()

    /** When every block has fully arrived; past this a still clock has nothing left to draw. */
    val settledMs: Long = delayMs + fadeMs

    /** The bars' opacity: zero through the wait, then an ease-out rise to one over the fade. */
    fun barAlpha(elapsedMs: Long): Float {
        val t = ((elapsedMs - delayMs).toFloat() / fadeMs).coerceIn(0f, 1f)
        return 1f - (1f - t) * (1f - t)
    }

    /** Where the sheen is in its sweep, 0 to 1. It starts when the bars do. */
    fun sheenPhase(elapsedMs: Long): Float {
        val t = elapsedMs - delayMs
        if (t <= 0) return 0f
        return (t % periodMs).toFloat() / periodMs
    }

    /** The band's center along a region [span] wide, for a band [band] wide: wholly before the
     *  leading edge at phase 0, wholly past the far edge at 1, eased so it lingers at neither end. */
    fun sheenCenter(phase: Float, span: Float, band: Float): Float {
        val p = phase.coerceIn(0f, 1f)
        val eased = p * p * (3f - 2f * p)
        return -band / 2f + eased * (span + band)
    }
}

/** One screen's loading clock: the screen creates it while it shows a skeleton and provides it
 *  through [LocalSkeletonClock], so every block fades together and one sheen crosses them all. */
@Stable
class SkeletonClock internal constructor(private val elapsedMs: State<Long>, internal val sheenOn: Boolean) {
    internal val barAlpha: Float get() = SkeletonTiming.barAlpha(elapsedMs.value)
    internal val sheenPhase: Float get() = SkeletonTiming.sheenPhase(elapsedMs.value)
}

/** The clock the blocks below read; null outside a loading screen, where a block keeps its own. */
val LocalSkeletonClock = compositionLocalOf<SkeletonClock?> { null }

/** Start a loading clock. Its time runs from the first frame it is composed in. In a preview, where
 *  no frames run, it stands settled with the sheen partway across, so the look can be judged. */
@Composable
fun rememberSkeletonClock(reduceMotion: Boolean = rememberReduceMotion()): SkeletonClock {
    val inspection = LocalInspectionMode.current
    val elapsed = remember {
        mutableLongStateOf(if (inspection) SkeletonTiming.settledMs + Motion.Loading.sheenPeriodMs / 3 else 0L)
    }
    if (!inspection) {
        LaunchedEffect(reduceMotion) {
            val start = withFrameMillis { it }
            while (true) {
                val now = withFrameMillis { it } - start
                elapsed.longValue = now
                // Still blocks need no frames once they have arrived.
                if (reduceMotion && now >= SkeletonTiming.settledMs) break
            }
        }
    }
    return remember(reduceMotion) { SkeletonClock(elapsed, sheenOn = !reduceMotion) }
}

/** The plain block's corners: a small radius, quieter than a card's. */
internal val SkeletonShape = RoundedCornerShape(4.dp)

/** How wide the sheen's band is against the screen it crosses. */
private const val SHEEN_BAND = 0.4f

/** A quiet block at the footprint [modifier] gives it, hidden from assistive technology. */
@Composable
fun SkeletonBlock(ground: GridGround, modifier: Modifier = Modifier, shape: Shape = SkeletonShape) {
    val clock = LocalSkeletonClock.current ?: rememberSkeletonClock()
    val base = SkeletonTone.block(ground)
    val peak = SkeletonTone.sheen(ground)
    // Where this block sits on the screen and how wide the screen is, so its slice of the one band
    // lines up with every other block's. Written on placement, read at draw; never state.
    val place = remember { floatArrayOf(0f, 0f) }
    Spacer(
        modifier
            .clearAndSetSemantics {}
            .onGloballyPositioned { coordinates ->
                place[0] = coordinates.positionInRoot().x
                place[1] = coordinates.findRootCoordinates().size.width.toFloat()
            }
            .drawWithCache {
                val outline = shape.createOutline(size, layoutDirection, this)
                onDrawBehind {
                    val alpha = clock.barAlpha
                    if (alpha <= 0f) return@onDrawBehind
                    val span = place[1]
                    if (!clock.sheenOn || span <= 0f) {
                        drawOutline(outline, base, alpha = alpha)
                        return@onDrawBehind
                    }
                    val band = span * SHEEN_BAND
                    val along = SkeletonTiming.sheenCenter(clock.sheenPhase, span, band)
                    val center = if (layoutDirection == LayoutDirection.Rtl) span - along else along
                    val start = center - band / 2f - place[0]
                    val brush = Brush.linearGradient(
                        0f to base,
                        0.5f to peak,
                        1f to base,
                        start = Offset(start, 0f),
                        end = Offset(start + band, 0f),
                    )
                    drawOutline(outline, brush, alpha = alpha)
                }
            },
    )
}

/** Text that has not arrived: a bar inside the line box of the text that will land, so the loaded
 *  line takes the bar's exact height. Pass the loaded text's own [style]; the box comes from a real
 *  line set in that style (a no-break space), never a measured height, so the leading is kept.
 *  [modifier] sets the bar's width. */
@Composable
fun SkeletonLine(style: TextStyle, ground: GridGround, modifier: Modifier = Modifier) {
    val lineStyle = LocalTextStyle.current.merge(style)
    val barHeight = with(LocalDensity.current) { (lineStyle.fontSize * BAR_EM).toDp() }
    Box(modifier.clearAndSetSemantics {}, contentAlignment = Alignment.CenterStart) {
        Text(NO_BREAK_SPACE, style = lineStyle, maxLines = 1)
        SkeletonBlock(ground, Modifier.fillMaxWidth().height(barHeight), RoundedCornerShape(3.dp))
    }
}

/** A bar's height against its font size: about a capital's height, centered in the line box. */
private const val BAR_EM = 0.75f

private const val NO_BREAK_SPACE = "\u00A0"

/** The loading region's one label (rule 8): the node it sits on is read once with the catalog's
 *  loading sentence and announced politely; everything inside it is silent. */
fun Modifier.loadingRegion(label: String): Modifier = clearAndSetSemantics {
    contentDescription = label
    liveRegion = LiveRegionMode.Polite
}

/** A spinner for a wait with no shape to hold (the name check): it shows only after the loading
 *  wait, so a fast answer never flashes it. */
@Composable
fun DelayedProgressIndicator(modifier: Modifier = Modifier) {
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(Motion.Loading.barDelayMs.toLong())
        shown = true
    }
    if (shown) CircularProgressIndicator(modifier)
}
