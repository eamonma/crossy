// The camera sheet: one sheet for every code a phone reads off another screen (twin of iOS
// CodeSheet, apps/ios/DESIGN.md §4 "the camera sheet"). Join a room and Show on a TV are the same act
// (a code on a screen across the room, read by the camera or written by hand), so they are the same
// sheet with different words.
//
// Three things, top to bottom, and nothing else:
//
//   the window    the camera, with one mark in its middle (CodeWindow)
//   the squares   the code as a crossword entry, as wide as the window (CodeSquares)
//   one line      what to do, what is happening, or why not
//
// No button. The camera fills the squares or a hand does, and the last square sends. While the code
// is on its way the mark closes and the line says so; a refusal says its sentence and leaves the code
// standing to be read against the screen it came from; an accepted code draws its check, and the
// sheet closes itself after a held beat (CodeSheetModel).
//
// The camera stays live while a code is typed: the keyboard takes room from the window, never the
// window itself, down to a 120 dp strip. With no camera (refused, absent, or a code that arrived
// already refused) the sheet is a card as tall as what it holds, the keyboard up with it, the line
// saying the camera is off, and Open Settings where there is a way there.
//
// The window zooms and focuses by hand (CodeZoom): a pinch, a double-tap between 1x and 2x, a tap to
// focus and meter. Nothing stands over the picture but a readout while two fingers pinch and a small
// mark where a tap landed, each gone within a second.
//
// Chrome carries no colour of its own (DESIGN.md §3). The one colour is the cursor in the squares,
// which is yours.

package crossy.ui

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityColor
import crossy.ui.copy.Copy
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** The sheet's pinned geometry and timing (iOS CodeSheetLayout). */
object CodeSheetLayout {
    /** The least the window is ever given: a live strip, never a hairline. */
    val windowFloor = 120.dp

    /** The window's height at rest at most, so a tall phone does not stretch it into a column. */
    val windowCeiling = 380.dp

    /** How long an accepted TV code is shown before the sheet closes itself. */
    const val TV_HOLD_MS = 900L

    /** A join's beat is shorter: its confirmation is the room. */
    const val JOIN_HOLD_MS = 450L

    val margin = 24.dp
}

/** The words one use of the sheet says (iOS CodeSheetWords). */
data class CodeSheetWords(
    val title: String,
    /** Under the title, where to find the code; null where the title says enough. */
    val hint: String?,
    /** The squares' spoken label. */
    val fieldLabel: String,
    /** Under the squares while the camera looks: the code can be typed instead. */
    val typeInstead: String,
    /** While the code is on its way. */
    val sending: String,
    /** Once it is accepted; null where what happens next says it. */
    val done: String?,
    /** In the window's place when the camera is refused or absent. */
    val cameraOff: String,
    /** The button to the phone's Settings. */
    val openSettings: String,
) {
    companion object {
        val join: CodeSheetWords
            get() = CodeSheetWords(
                title = Copy.join.title,
                hint = null,
                fieldLabel = Copy.join.field,
                typeInstead = Copy.join.typeInstead,
                sending = Copy.join.joining,
                done = null,
                cameraOff = Copy.join.scanDenied,
                openSettings = Copy.join.openSettings,
            )

        val screen: CodeSheetWords
            get() = CodeSheetWords(
                title = Copy.remote.tv.show,
                hint = Copy.remote.tv.codeHint,
                fieldLabel = Copy.remote.tv.codeLabel,
                typeInstead = Copy.join.typeInstead,
                sending = Copy.remote.tv.connecting,
                done = Copy.remote.tv.connected,
                cameraOff = Copy.join.scanDenied,
                openSettings = Copy.join.openSettings,
            )
    }
}

/** What the one line says, and whether in ink (loud) or the quiet tone. */
data class LineSaid(val text: String?, val loud: Boolean)

/** The line under the squares (iOS CodeSheet.lineText). At rest it points at the other way in:
 *  under a live camera, that the code can be typed; with the camera refused, that it is off. Pure. */
fun codeSheetLine(phase: CodePhase, camera: CodeCameraStanding, typing: Boolean, words: CodeSheetWords): LineSaid =
    when (phase) {
        is CodePhase.Refused -> LineSaid(phase.sentence, loud = true)
        CodePhase.Sending -> LineSaid(words.sending, loud = false)
        CodePhase.Done -> LineSaid(words.done, loud = true)
        CodePhase.Entering -> when (camera) {
            CodeCameraStanding.LIVE -> LineSaid(if (typing) null else words.typeInstead, loud = false)
            CodeCameraStanding.DENIED -> LineSaid(words.cameraOff, loud = false)
            CodeCameraStanding.PROBING, CodeCameraStanding.NONE -> LineSaid(null, loud = false)
        }
    }

/**
 * The sheet's content, for a bottom sheet the composition root presents. [scanner] is the live
 * camera, :app's, fed the sheet's intake, zoom and focus; it is drawn only while the camera is live.
 */
@Composable
fun CodeSheet(
    model: CodeSheetModel,
    words: CodeSheetWords,
    ground: GridGround,
    cursor: IdentityColor?,
    scanner: @Composable (feed: CodeScannerFeed, Modifier) -> Unit,
    modifier: Modifier = Modifier,
) {
    val still = rememberReduceMotion()
    val view = LocalView.current
    val ink = ground.tokens.ink.toColor()
    val quiet = ground.tokens.number.toColor()
    var typing by remember { mutableStateOf(false) }
    var field by remember { mutableStateOf(TextFieldValue(model.code, TextRange(model.code.length))) }
    val focus = remember { FocusRequester() }
    val windowed = model.camera == CodeCameraStanding.LIVE || model.camera == CodeCameraStanding.PROBING

    LaunchedEffect(model) {
        model.opened()
        if (model.camera == CodeCameraStanding.NONE) runCatching { focus.requestFocus() }
        model.lookForCamera()
        // The card's keyboard is part of its rise; the camera sheet's comes when asked for.
        if (model.camera == CodeCameraStanding.DENIED) runCatching { focus.requestFocus() }
    }
    // The field shows what the model kept; the model is the one that decides.
    LaunchedEffect(model.code) {
        if (field.text != model.code) field = TextFieldValue(model.code, TextRange(model.code.length))
    }
    // Felt: a medium tick when the camera reads a code, a reject at a refusal, a confirm at the end.
    LaunchedEffect(model.locks) {
        if (model.locks > 0) view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
    }
    LaunchedEffect(model.refusals) {
        if (model.refusals > 0) {
            view.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS)
        }
    }
    LaunchedEffect(model.phase) {
        when (val phase = model.phase) {
            is CodePhase.Refused -> announce(view, phase.sentence)
            CodePhase.Done -> {
                view.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
                words.done?.let { announce(view, it) }
            }
            else -> Unit
        }
    }

    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = CodeSheetLayout.margin)
            .padding(bottom = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            words.title,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            color = ink,
            modifier = Modifier.padding(top = 8.dp).semantics { heading() },
        )
        words.hint?.let {
            Text(it, fontSize = 15.sp, color = quiet, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
        }
        AnimatedVisibility(windowed, enter = fadeIn(), exit = fadeOut()) {
            Box(
                Modifier
                    .padding(top = 18.dp)
                    .fillMaxWidth()
                    .heightIn(min = CodeSheetLayout.windowFloor, max = CodeSheetLayout.windowCeiling)
                    .then(if (typing) Modifier.height(CodeSheetLayout.windowFloor) else Modifier.aspectRatio(0.92f, matchHeightConstraintsFirst = false)),
            ) {
                CodeWindow(
                    mark = when (model.phase) {
                        CodePhase.Entering, is CodePhase.Refused -> CodeWindowMark.OPEN
                        CodePhase.Sending -> CodeWindowMark.HELD
                        CodePhase.Done -> CodeWindowMark.DONE
                    },
                    ground = ground,
                    still = still,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    if (model.camera == CodeCameraStanding.LIVE) CodeScannerPicture(model, still, scanner)
                }
                if (model.camera == CodeCameraStanding.LIVE) CodeZoomSurface(model, still, Modifier.matchParentSize())
            }
        }
        // The squares, with the real field over them: its own text and caret unseen, so the system
        // keyboard, paste and TalkBack all meet a field.
        val shake = remember { Animatable(0f) }
        LaunchedEffect(model.refusals) {
            if (model.refusals == 0 || still) return@LaunchedEffect
            shake.snapTo(0f)
            shake.animateTo(1f, tween(360, easing = LinearEasing))
        }
        val density = LocalDensity.current
        Box(
            Modifier
                .padding(top = 18.dp)
                .fillMaxWidth()
                .graphicsLayer {
                    val within = shake.value
                    translationX = with(density) { (sin(within * PI.toFloat() * 4) * 7f * (1 - within)).dp.toPx() }
                },
            contentAlignment = Alignment.Center,
        ) {
            CodeSquares(
                code = model.code,
                rule = model.rule,
                ground = ground,
                cursor = cursor,
                cursorAt = cursorAt(model, typing),
                quiet = model.stale,
                busy = model.phase == CodePhase.Sending,
                still = still,
            )
            BasicTextField(
                value = field,
                onValueChange = { next ->
                    model.typed(next.text)
                    field = TextFieldValue(model.code, TextRange(model.code.length))
                },
                textStyle = TextStyle(color = Color.Transparent),
                cursorBrush = SolidColor(Color.Transparent),
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { model.submitted() }),
                modifier = Modifier
                    .matchParentSize()
                    .focusRequester(focus)
                    .onFocusChanged { typing = it.isFocused }
                    .semantics { contentDescription = words.fieldLabel },
            )
        }
        val said = codeSheetLine(model.phase, model.camera, typing, words)
        Text(
            said.text ?: " ",
            fontSize = 15.sp,
            color = if (said.loud) ink else quiet,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .padding(top = 12.dp)
                .fillMaxWidth()
                .defaultMinSize(minHeight = if (windowed) 20.dp else 40.dp)
                .then(if (said.text == null) Modifier.clearAndSetSemantics {} else Modifier),
        )
        val openSettings = model.source?.openSettings
        if (model.camera == CodeCameraStanding.DENIED && openSettings != null) {
            Box(
                Modifier
                    .padding(top = 4.dp)
                    .defaultMinSize(minHeight = 48.dp)
                    .clickable(role = Role.Button, onClick = openSettings),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    words.openSettings,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ink,
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(ink.copy(alpha = 0.07f))
                        .padding(horizontal = 16.dp, vertical = 7.dp),
                )
            }
        }
    }
}

/** The square the next key lands in, while the squares have the keyboard. After a refusal that is
 *  the first: the next key starts over. */
private fun cursorAt(model: CodeSheetModel, typing: Boolean): Int? {
    if (!typing) return null
    return when (model.phase) {
        CodePhase.Sending, CodePhase.Done -> null
        else -> when {
            model.stale -> 0
            model.complete -> null
            else -> model.code.length
        }
    }
}

@Suppress("DEPRECATION")
private fun announce(view: android.view.View, sentence: String) = view.announceForAccessibility(sentence)

// ---- The window's zoom and focus -----------------------------------------------------------------

/** The live scanner, fed the model's zoom and focus. Its own scope, so a pinch recomposes the picture
 *  and not the sheet around it. */
@Composable
private fun CodeScannerPicture(
    model: CodeSheetModel,
    still: Boolean,
    scanner: @Composable (feed: CodeScannerFeed, Modifier) -> Unit,
) {
    scanner(
        CodeScannerFeed(
            onScan = { model.scanned(it) },
            zoom = model.zoom.factor,
            // Reduced motion: the lens jumps, no ramp.
            ramp = model.zoom.ramps && !still,
            focus = model.focus,
            onReach = { model.zoomReached(it) },
        ),
        Modifier.fillMaxSize(),
    )
}

private object CodeZoomLayout {
    /** The tap's mark: a small square of the board, smaller than the window's own mark. */
    val mark = 54.dp
    val readoutInset = 14.dp
    const val FADE_MS = 200
}

/** Over the live picture (iOS CodeZoomSurface): a pinch zooms, a double-tap toggles 1x and 2x, a tap
 *  focuses and meters there at once (never waiting to see whether a second tap follows: the first tap
 *  of a double-tap focusing is harmless). TalkBack meets one adjustable element, Zoom, whose value is
 *  the factor. */
@Composable
private fun CodeZoomSurface(model: CodeSheetModel, still: Boolean, modifier: Modifier) {
    val bone = GridGround.OBSERVATORY.tokens.ink.toColor()
    val zoom = model.zoom
    val label = Copy.join.zoom.label
    val value = Copy.join.zoom.factor(zoom.readout)
    // The mark fades where it was, so it remembers the last place a tap landed.
    val mark = model.focusMark
    var shown by remember { mutableStateOf(Offset.Zero) }
    if (mark != null) shown = mark
    val markAlpha by animateFloatAsState(
        if (mark != null) 1f else 0f,
        if (still) snap() else tween(CodeZoomLayout.FADE_MS),
    )
    val markScale = remember { Animatable(1f) }
    LaunchedEffect(model.focus) {
        if (model.focus == null || still) return@LaunchedEffect
        markScale.snapTo(1.25f)
        markScale.animateTo(1f, tween(CodeZoomLayout.FADE_MS))
    }
    Box(
        modifier
            .clip(RoundedCornerShape(CodeWindowLayout.cornerRadius))
            .pointerInput(model) { zoomAndFocus(model) }
            .semantics {
                contentDescription = label
                stateDescription = value
                progressBarRangeInfo = ProgressBarRangeInfo(zoom.factor, 1f..zoom.reach)
                setProgress { target ->
                    when {
                        target > zoom.factor -> model.zoomIn()
                        target < zoom.factor -> model.zoomOut()
                    }
                    true
                }
            },
    ) {
        Canvas(Modifier.fillMaxSize()) {
            if (markAlpha <= 0f) return@Canvas
            val side = CodeZoomLayout.mark.toPx() * markScale.value
            val radius = side * CodeWindowLayout.MARK_CORNER_RATIO
            val line = 1.5.dp.toPx()
            drawRoundRect(
                bone.copy(alpha = markAlpha),
                topLeft = Offset(shown.x - side / 2 + line / 2, shown.y - side / 2 + line / 2),
                size = androidx.compose.ui.geometry.Size(side - line, side - line),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(radius, radius),
                style = Stroke(line),
            )
        }
        AnimatedVisibility(
            model.readoutShown,
            enter = if (still) EnterTransition.None else fadeIn(tween(CodeZoomLayout.FADE_MS)),
            exit = if (still) ExitTransition.None else fadeOut(tween(CodeZoomLayout.FADE_MS)),
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = CodeZoomLayout.readoutInset),
        ) {
            Text(
                value,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = bone,
                style = TextStyle(fontFeatureSettings = "tnum"),
                modifier = Modifier
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.45f))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
    }
}

/** The window's own gestures. Two fingers zoom (and are the window's alone); one finger that stays put
 *  is a tap, which focuses at once, and a second tap soon after at about the same place toggles the
 *  zoom. One finger that moves is left to the sheet, which drags. */
private suspend fun PointerInputScope.zoomAndFocus(model: CodeSheetModel) {
    var lastUp = Long.MIN_VALUE / 2
    var lastAt = Offset.Zero
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        var pinching = false
        var moved = false
        var scale = 1f
        var upAt = down.uptimeMillis
        while (true) {
            val event = awaitPointerEvent()
            val pressed = event.changes.count { it.pressed }
            if (pressed >= 2 || (pinching && pressed >= 1)) {
                if (!pinching) {
                    pinching = true
                    model.pinchBegan()
                }
                val step = event.calculateZoom()
                if (step != 1f) {
                    scale *= step
                    model.pinched(scale)
                }
                event.changes.forEach { if (it.positionChanged()) it.consume() }
            } else if (!pinching) {
                val change = event.changes.firstOrNull { it.id == down.id }
                if (change != null && (change.position - down.position).getDistance() > viewConfiguration.touchSlop) {
                    moved = true
                }
            }
            if (event.changes.none { it.pressed }) {
                upAt = event.changes.maxOfOrNull { it.uptimeMillis } ?: upAt
                break
            }
        }
        if (pinching) {
            model.pinchEnded()
            return@awaitEachGesture
        }
        if (moved) return@awaitEachGesture
        model.tapped(down.position.x, down.position.y, size.width.toFloat(), size.height.toFloat())
        val second = down.uptimeMillis - lastUp <= viewConfiguration.doubleTapTimeoutMillis &&
            (down.position - lastAt).getDistance() <= viewConfiguration.touchSlop * 3
        if (second) {
            model.doubleTapped()
            lastUp = Long.MIN_VALUE / 2
        } else {
            lastUp = upAt
            lastAt = down.position
        }
    }
}

// ---- The window ----------------------------------------------------------------------------------

/** The window's mark: corners open while the code is entered, closed and inked while it is on its
 *  way, a check once accepted. */
enum class CodeWindowMark { OPEN, HELD, DONE }

private object CodeWindowLayout {
    val cornerRadius = 28.dp
    const val MARK_RATIO = 0.56f
    val markMin = 64.dp
    val markMax = 196.dp
    const val MARK_CORNER_RATIO = 0.16f
    val markLine = 3.dp
    const val OPEN_ARM = 0.34f
    const val HELD_DIM = 0.5f
    const val HELD_FILL = 0.92f
}

/** The dark camera pane with one mark in its middle (iOS CodeWindow): a square of the board drawn as
 *  four corners, saying where to hold the code. When a code is read or written the corners close into
 *  a whole square, which fills with ink while the picture dims; an accepted code draws a check on it;
 *  a refusal opens the corners again. Always the night ground's, whatever the phone's theme. */
@Composable
internal fun CodeWindow(
    mark: CodeWindowMark,
    ground: GridGround,
    still: Boolean,
    modifier: Modifier = Modifier,
    picture: @Composable () -> Unit,
) {
    val night = GridGround.OBSERVATORY.tokens
    val bone = night.ink.toColor()
    val canvas = night.canvas.toColor()
    val spec = tween<Float>(if (still) 150 else 320)
    val closure by animateFloatAsState(if (mark == CodeWindowMark.OPEN) 0f else 1f, spec)
    val check by animateFloatAsState(if (mark == CodeWindowMark.DONE) 1f else 0f, tween(if (still) 150 else 380))
    val breath = if (mark == CodeWindowMark.HELD && !still) {
        rememberInfiniteTransition().animateFloat(
            1f, 0.45f, infiniteRepeatable(tween(700), RepeatMode.Reverse),
        ).value
    } else {
        1f
    }
    val shape = RoundedCornerShape(CodeWindowLayout.cornerRadius)
    Box(
        modifier
            .clip(shape)
            .background(canvas)
            .border(1.dp, ground.tokens.gridLine.toColor(), shape)
            .clearAndSetSemantics {},
    ) {
        picture()
        Canvas(Modifier.fillMaxSize()) {
            drawRect(Color.Black.copy(alpha = CodeWindowLayout.HELD_DIM * closure))
            val side = min(
                CodeWindowLayout.markMax.toPx(),
                maxOf(CodeWindowLayout.markMin.toPx(), min(size.width, size.height) * CodeWindowLayout.MARK_RATIO),
            )
            val box = Rect(Offset((size.width - side) / 2, (size.height - side) / 2), androidx.compose.ui.geometry.Size(side, side))
            val radius = side * CodeWindowLayout.MARK_CORNER_RATIO
            drawRoundRect(
                canvas.copy(alpha = CodeWindowLayout.HELD_FILL * closure),
                topLeft = box.topLeft,
                size = box.size,
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(radius, radius),
            )
            val stroke = Stroke(width = CodeWindowLayout.markLine.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            drawPath(markPath(box, radius, closure), bone.copy(alpha = breath), style = stroke)
            if (check > 0f) {
                val inset = side * 0.3f
                val c = Rect(box.left + inset, box.top + inset, box.right - inset, box.bottom - inset)
                val full = Path().apply {
                    moveTo(c.left + c.width * 0.08f, c.top + c.height * 0.54f)
                    lineTo(c.left + c.width * 0.38f, c.top + c.height * 0.82f)
                    lineTo(c.left + c.width * 0.92f, c.top + c.height * 0.2f)
                }
                val measure = PathMeasure().apply { setPath(full, false) }
                val part = Path()
                measure.getSegment(0f, measure.length * check, part, true)
                drawPath(part, bone, style = Stroke(width = CodeWindowLayout.markLine.toPx() + 1f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
    }
}

/** The four corners of a board square, their arms running [closure] of the way along each edge
 *  (iOS CodeMarkShape): a third of the way open, the whole square closed. */
private fun markPath(box: Rect, radius: Float, closure: Float): Path {
    val half = box.width / 2 - radius
    val arm = half * (CodeWindowLayout.OPEN_ARM + (1 - CodeWindowLayout.OPEN_ARM) * closure)
    val path = Path()
    val corners = listOf(
        Offset(box.left + radius, box.top + radius) to 180.0,
        Offset(box.right - radius, box.top + radius) to 270.0,
        Offset(box.right - radius, box.bottom - radius) to 0.0,
        Offset(box.left + radius, box.bottom - radius) to 90.0,
    )
    for ((centre, startDeg) in corners) {
        val a = startDeg * PI / 180
        val b = a + PI / 2
        val from = Offset(centre.x + radius * cos(a).toFloat(), centre.y + radius * sin(a).toFloat())
        val to = Offset(centre.x + radius * cos(b).toFloat(), centre.y + radius * sin(b).toFloat())
        val back = Offset(from.x + arm * sin(a).toFloat(), from.y - arm * cos(a).toFloat())
        val on = Offset(to.x - arm * sin(b).toFloat(), to.y + arm * cos(b).toFloat())
        path.moveTo(back.x, back.y)
        path.lineTo(from.x, from.y)
        path.arcTo(Rect(centre, radius), startDeg.toFloat(), 90f, false)
        path.lineTo(on.x, on.y)
    }
    return path
}

// ---- The squares ---------------------------------------------------------------------------------

private object CodeSquaresLayout {
    /** A square's side at most: six squares then span a phone's sheet from margin to margin. */
    val maxSide = 56.dp
    const val GROUP_GAP_RATIO = 0.26f
    val cornerRadius = 10.dp

    /** The glyph against its square, the board's own ratio (24 of a 36 dp module). */
    const val GLYPH_RATIO = 24f / 36f

    /** The cursor's rim, the board's. */
    val rim = 2.5.dp
    const val SWEEP_MS = 1100

    fun units(count: Int, groups: Int): Float = count + maxOf(0, groups - 1) * GROUP_GAP_RATIO
}

/** A code as a crossword entry (iOS CodeSquares): the board's own squares and lattice, in the groups
 *  the code is shown and said in, letters in the board's glyph weight. The square the next key lands
 *  in wears your cursor: your colour's coat inside a rim that holds 3:1 on the square. A refused code
 *  stands in the quiet tone until it is edited; while a code is on its way a light passes along the
 *  squares. Hidden from TalkBack: the field over it speaks. */
@Composable
internal fun CodeSquares(
    code: String,
    rule: CodeRule,
    ground: GridGround,
    cursor: IdentityColor?,
    cursorAt: Int?,
    quiet: Boolean,
    busy: Boolean,
    still: Boolean,
) {
    val units = CodeSquaresLayout.units(rule.length, rule.groups.size)
    val sweep = if (busy && !still) {
        rememberInfiniteTransition().animateFloat(
            0f, 1f, infiniteRepeatable(tween(CodeSquaresLayout.SWEEP_MS, easing = LinearEasing)),
        ).value
    } else {
        null
    }
    BoxWithConstraints(Modifier.fillMaxWidth().clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        val side: Dp = minOf(CodeSquaresLayout.maxSide, maxWidth / units)
        val board = ground.board
        val line = board.gridLine.toColor()
        val shape = RoundedCornerShape(CodeSquaresLayout.cornerRadius)
        val own = cursor?.let { ground.rosterColor(it) }
        val coat = (own ?: ground.tokens.ink).toColor().copy(alpha = if (own == null) 0.08f else BoardMarkStyle.TINT.cursorAlpha)
        val rim = (own?.let { ground.rim(it) } ?: ground.tokens.ink).toColor()
        val glyphInk = (if (quiet) ground.tokens.number else ground.tokens.ink).toColor()
        val weight = if (ground.glyphWeight >= 600) FontWeight.SemiBold else FontWeight.Medium
        Row(horizontalArrangement = Arrangement.spacedBy(side * CodeSquaresLayout.GROUP_GAP_RATIO)) {
            var start = 0
            for (count in rule.groups) {
                val first = start
                Row(
                    Modifier
                        .clip(shape)
                        .background(board.cell.toColor())
                        .border(1.dp, line, shape),
                ) {
                    for (offset in 0 until count) {
                        val index = first + offset
                        Box(
                            Modifier
                                .size(side)
                                .drawBehind {
                                    if (offset > 0) drawRect(line, size = androidx.compose.ui.geometry.Size(1.dp.toPx(), size.height))
                                    if (cursorAt == index) {
                                        drawRect(coat)
                                        val w = CodeSquaresLayout.rim.toPx()
                                        drawRect(rim, topLeft = Offset(w / 2, w / 2), size = androidx.compose.ui.geometry.Size(size.width - w, size.height - w), style = Stroke(w))
                                    }
                                    if (sweep != null) {
                                        val here = (index + 0.5f) / rule.length
                                        val distance = abs(sweep - here)
                                        val near = maxOf(0f, 1 - min(distance, 1 - distance) * 4)
                                        drawRect(ground.tokens.ink.toColor().copy(alpha = 0.10f * near))
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                code.getOrNull(index)?.toString() ?: "",
                                fontSize = with(LocalDensity.current) { (side * CodeSquaresLayout.GLYPH_RATIO).toSp() },
                                fontWeight = weight,
                                color = glyphInk,
                            )
                        }
                    }
                }
                start += count
            }
        }
    }
}
