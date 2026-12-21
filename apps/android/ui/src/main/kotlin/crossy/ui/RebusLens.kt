// The rebus entry, standing beside its square (design/solve/REBUS.md R6 to R9, R25 to R28): a card in
// the board's paper ringed in the cursor's colour, the same ring its square wears, so the eye ties the
// two. It stands off the word being solved, flips at the board's edges, and rides the grid's camera,
// so it stays on its square when the board is zoomed or panned. Nothing else on the screen moves for
// it: the board, the clue slot and the keys keep their frames, and the board stays live.
//
// It types nothing itself: keys reach the room through SolveKeys, and the lens only shows them. A tap
// on it keeps the value it opened with, to add to it (R18); TalkBack's activation is Done (R27). It
// rises from its square and settles back on the system's animator scale; with animations removed it
// fades in place and never shakes (R28).

package crossy.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/** Where the lens stands (R6), twin of apps/web/src/ui/lensPlacement.ts in the board's on-screen space
 *  (px or dp, one unit throughout), so it holds at any zoom and pan. */
object RebusLensPlacement {
    enum class Side { ABOVE, BELOW, BEFORE, AFTER }

    /** The side it stands on and its top-left corner in the board's view. */
    data class Placed(val side: Side, val x: Float, val y: Float)

    /**
     * An across word's lens stands above its square, or below it when there is no room above (the top
     * row); a down word's beside it, on the side with more room. Along the square's edge it is centred on
     * the square, or flush with the square's own side where centring would hang off the board, so it
     * covers only a strip of the word's neighbours, never the word.
     */
    fun place(
        squareLeft: Float,
        squareTop: Float,
        squareSize: Float,
        lensWidth: Float,
        lensHeight: Float,
        viewWidth: Float,
        viewHeight: Float,
        isAcross: Boolean,
        gap: Float,
    ): Placed {
        val right = squareLeft + squareSize
        val bottom = squareTop + squareSize
        return if (isAcross) {
            val above = squareTop - gap
            val below = viewHeight - bottom - gap
            val side = if (above >= lensHeight || above >= below) Side.ABOVE else Side.BELOW
            val y = if (side == Side.ABOVE) above - lensHeight else bottom + gap
            Placed(side, along(squareLeft, squareSize, lensWidth, viewWidth), y.coerceIn(0f, maxOf(0f, viewHeight - lensHeight)))
        } else {
            val after = viewWidth - right - gap
            val before = squareLeft - gap
            val side = if (after >= before) Side.AFTER else Side.BEFORE
            val x = if (side == Side.AFTER) right + gap else before - lensWidth
            Placed(side, x.coerceIn(0f, maxOf(0f, viewWidth - lensWidth)), along(squareTop, squareSize, lensHeight, viewHeight))
        }
    }

    /** Centred on the square, else flush with its start or its end, never off the view. */
    private fun along(start: Float, size: Float, length: Float, view: Float): Float {
        val centred = start + size / 2f - length / 2f
        val x = when {
            centred < 0f -> start
            centred + length > view -> start + size - length
            else -> centred
        }
        return x.coerceIn(0f, maxOf(0f, view - length))
    }
}

/** The lens's type against the board's square: big enough to read at a glance, never shouting (R8),
 *  in dp the person's text size leaves alone, since the square it reads beside does not grow. */
internal object RebusLensType {
    const val OF_SQUARE = 0.62f
    const val MIN_DP = 20f
    const val MAX_DP = 30f

    fun size(squareDp: Float): Float = (squareDp * OF_SQUARE).coerceIn(MIN_DP, MAX_DP)
}

/** The lens's motion (R28): a rise of [RISE_MILLIS] from its square and a quicker settle back; with
 *  animations removed, a fade in place of at most [FADE_MILLIS]. The cap's shake is [SHAKE_MILLIS]. */
internal object RebusLensMotion {
    const val RISE_MILLIS = 180
    const val SETTLE_MILLIS = 140
    const val FADE_MILLIS = 120
    const val SHAKE_MILLIS = 220
    const val SHAKE_DP = 3f
    const val RISE_DP = 8f
    const val CARET_BLINK_MILLIS = 500L
}

/**
 * The lens over the board, sized to the board's canvas ([modifier] matches the grid's frame). [entry]
 * null lets the last one settle back into its square. [camera] is the grid's live camera (null at
 * rest); [full] counts refused letters, each one a shake and the cap's line (R9).
 */
@Composable
internal fun RebusLensLayer(
    entry: RebusEntry?,
    isAcross: Boolean,
    geometry: GridGeometry,
    camera: GridCamera?,
    ground: GridGround,
    ring: Color,
    pencil: Boolean,
    hint: Boolean,
    full: Int,
    reduceMotion: Boolean,
    onKeep: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // The entry last shown, so the lens settles back with its letters rather than blanking.
    var last by remember { mutableStateOf(entry) }
    if (entry != null) last = entry
    val shown = last ?: return
    val presence = remember { Animatable(0f) }
    LaunchedEffect(entry != null, reduceMotion) {
        val target = if (entry != null) 1f else 0f
        val spec = when {
            reduceMotion -> tween<Float>(RebusLensMotion.FADE_MILLIS, easing = LinearEasing)
            entry != null -> tween(RebusLensMotion.RISE_MILLIS, easing = FastOutSlowInEasing)
            else -> tween(RebusLensMotion.SETTLE_MILLIS, easing = FastOutSlowInEasing)
        }
        presence.animateTo(target, spec)
        if (target == 0f) last = null
    }

    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        val d = density.density
        val cols = geometry.cols
        // The board's transform exactly as CrossyGrid draws it: its resting camera (which caps a small
        // board's squares and centres it) until anything moves the board, then the live one.
        val vw = maxWidth.value
        val vh = maxHeight.value
        val cam = (camera ?: GridCamera.initial(vw, vh, geometry.rows, cols)).clamped(vw, vh, geometry.rows, cols)
        val unitPx = cam.scale * d
        val originX = cam.offsetX * d
        val originY = cam.offsetY * d
        val squarePx = GridModule.UNIT * unitPx
        val squareLeft = originX + (shown.cell % cols) * squarePx
        val squareTop = originY + (shown.cell / cols) * squarePx
        val gapPx = 6f * d
        val riseOf = { side: RebusLensPlacement.Side ->
            val r = RebusLensMotion.RISE_DP * d
            when (side) {
                RebusLensPlacement.Side.ABOVE -> 0f to r
                RebusLensPlacement.Side.BELOW -> 0f to -r
                RebusLensPlacement.Side.AFTER -> -r to 0f
                RebusLensPlacement.Side.BEFORE -> r to 0f
            }
        }
        Layout(
            content = {
                RebusLensCard(
                    entry = shown,
                    squareDp = squarePx / d,
                    ground = ground,
                    ring = ring,
                    pencil = pencil,
                    hint = hint,
                    full = full,
                    reduceMotion = reduceMotion,
                    onKeep = onKeep,
                    onDone = onDone,
                )
            },
        ) { measurables, constraints ->
            val card = measurables.first().measure(Constraints(maxWidth = constraints.maxWidth, maxHeight = constraints.maxHeight))
            val placed = RebusLensPlacement.place(
                squareLeft, squareTop, squarePx,
                card.width.toFloat(), card.height.toFloat(),
                constraints.maxWidth.toFloat(), constraints.maxHeight.toFloat(),
                isAcross, gapPx,
            )
            // The card grows from the square's centre, wherever along its edge it stands.
            val pivotX = ((squareLeft + squarePx / 2f - placed.x) / card.width).coerceIn(0f, 1f)
            val pivotY = ((squareTop + squarePx / 2f - placed.y) / card.height).coerceIn(0f, 1f)
            val (riseX, riseY) = riseOf(placed.side)
            layout(constraints.maxWidth, constraints.maxHeight) {
                card.placeWithLayer(placed.x.roundToInt(), placed.y.roundToInt()) {
                    val t = presence.value
                    alpha = t
                    if (!reduceMotion) {
                        val s = 0.92f + 0.08f * t
                        scaleX = s
                        scaleY = s
                        transformOrigin = TransformOrigin(pivotX, pivotY)
                        translationX = (1f - t) * riseX
                        translationY = (1f - t) * riseY
                    }
                }
            }
        }
    }
}

/** The card itself: the letters at the lens's size with a caret, the placeholder when empty, and one
 *  line under them, the first-time line (R25) or the cap's (R9). */
@Composable
private fun RebusLensCard(
    entry: RebusEntry,
    squareDp: Float,
    ground: GridGround,
    ring: Color,
    pencil: Boolean,
    hint: Boolean,
    full: Int,
    reduceMotion: Boolean,
    onKeep: () -> Unit,
    onDone: () -> Unit,
) {
    val tokens = ground.tokens
    val size = RebusLensType.size(squareDp)
    val atCap = entry.letters.length >= RebusField.CAP
    val line = when {
        atCap && full > 0 -> Copy.solve.rebus.full(count = RebusField.CAP)
        hint -> Copy.solve.rebus.hint
        else -> null
    }
    val speech = rebusFieldSpeech(entry.letters)
    val keep by rememberUpdatedState(onKeep)
    val done by rememberUpdatedState(onDone)
    // The refused letter's shake (R9): once per refusal, never with animations removed (R28).
    val shake = remember { Animatable(0f) }
    LaunchedEffect(full) {
        if (full == 0 || reduceMotion) return@LaunchedEffect
        shake.snapTo(0f)
        shake.animateTo(0f, keyframes {
            durationMillis = RebusLensMotion.SHAKE_MILLIS
            -RebusLensMotion.SHAKE_DP at (RebusLensMotion.SHAKE_MILLIS * 0.25f).roundToInt()
            RebusLensMotion.SHAKE_DP at (RebusLensMotion.SHAKE_MILLIS * 0.6f).roundToInt()
        })
    }
    val shape = RoundedCornerShape(10.dp)
    val letterColor = (if (pencil) ground.graphite else tokens.ink).toColor()
    Column(
        Modifier
            .width(IntrinsicSize.Max)
            .widthIn(min = maxOf(44f, squareDp).dp)
            .shadow(8.dp, shape)
            .clip(shape)
            .background(ground.board.cell.toColor())
            .border(2.dp, ring, shape)
            .pointerInput(Unit) { detectTapGestures { keep() } }
            // One element after the board (R27): named Rebus, valued with what it holds, Done as its
            // action. Each letter and Backspace speaks the value again, politely (R26).
            .clearAndSetSemantics {
                contentDescription = Copy.solve.rebus.start
                stateDescription = speech
                liveRegion = LiveRegionMode.Polite
                onClick(label = Copy.solve.rebus.commit) { done(); true }
            }
            .padding(horizontal = 12.dp),
    ) {
        Row(
            Modifier
                .heightIn(min = 48.dp)
                .padding(vertical = 6.dp)
                .graphicsLayer { translationX = shake.value * density },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (entry.letters.isEmpty()) {
                LensCaret(size, ring, reduceMotion)
                Spacer(Modifier.width(4.dp))
                Text(
                    Copy.solve.rebus.placeholder,
                    color = ground.board.number.toColor(),
                    fontSize = fixedSp(size * 0.62f),
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                )
            } else {
                Text(
                    entry.letters,
                    color = letterColor,
                    fontSize = fixedSp(size),
                    fontWeight = FontWeight(if (pencil) ground.pencilGlyphWeight else ground.glyphWeight),
                    letterSpacing = 0.04.em,
                    maxLines = 1,
                    softWrap = false,
                    // The capitals sit on the row's middle, not the font's ascent.
                    style = TextStyle(
                        lineHeight = 1.em,
                        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.Both),
                    ),
                    modifier = if (entry.selected) {
                        Modifier
                            .clip(RoundedCornerShape(3.dp))
                            .background(ring.copy(alpha = 0.28f))
                            .padding(horizontal = 2.dp)
                    } else {
                        Modifier
                    },
                )
                if (!entry.selected && !atCap) {
                    Spacer(Modifier.width(2.dp))
                    LensCaret(size, ring, reduceMotion)
                }
            }
        }
        if (line != null) {
            Box(Modifier.fillMaxWidth().height(1.dp).background(ground.board.gridLine.toColor()))
            Text(
                line,
                color = ground.board.number.toColor(),
                fontSize = 13.sp,
                lineHeight = 18.sp,
                letterSpacing = 0.sp,
                modifier = Modifier.widthIn(max = 240.dp).padding(top = 8.dp, bottom = 10.dp),
            )
        }
    }
}

/** The caret: a 2 dp bar in the ring's colour, blinking each half second, still with animations removed
 *  (R28). A delay loop rather than an infinite transition, so it costs no frames between blinks. */
@Composable
private fun LensCaret(size: Float, color: Color, reduceMotion: Boolean) {
    var on by remember { mutableStateOf(true) }
    LaunchedEffect(reduceMotion) {
        on = true
        if (reduceMotion) return@LaunchedEffect
        while (true) {
            delay(RebusLensMotion.CARET_BLINK_MILLIS)
            on = !on
        }
    }
    Box(
        Modifier
            .size(width = 2.dp, height = (size * 0.86f).dp)
            .graphicsLayer { alpha = if (on) 1f else 0f }
            .clip(RoundedCornerShape(1.dp))
            .background(color),
    )
}
