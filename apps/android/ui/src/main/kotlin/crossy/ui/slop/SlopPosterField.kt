// The prompt, typed on the poster. It is the system's own text field, so the handles, paste, corrections,
// dictation and typing in Japanese are the system's. It lays its letters out and does not draw them: the metal is
// drawn behind, where the field has put each one. A letter that cannot be metal the field writes in gilt ink.

package crossy.ui.slop

import android.graphics.Typeface
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.BaselineShift
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import crossy.ui.copy.Copy
import crossy.ui.rememberReduceMotion
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** What a key made of the prompt: other words, or the way on. */
internal sealed interface SlopTyped {
    data class Words(val value: TextFieldValue) : SlopTyped
    data object Next : SlopTyped

    companion object {
        /** The prompt is one line however it is set. Return leads on, and a line break that came with pasted
         *  words is a space. */
        fun of(was: TextFieldValue, now: TextFieldValue): SlopTyped {
            if ('\n' !in now.text && '\r' !in now.text) return Words(now)
            val isReturn = now.text.length == was.text.length - was.selection.length + 1 && now.text.count { it == '\n' } == 1
            if (isReturn) return Next
            return Words(now.copy(text = now.text.replace('\n', ' ').replace('\r', ' '), composition = null))
        }
    }
}

/** [example]: something to type, which stands there faintly until the first letter and is never the prompt. [foot]: room kept clear under the prompt, for what stands over the poster there. [isAtRest]: nobody is typing,
 *  and the rows can be made even. */
@Composable
internal fun SlopPosterField(
    words: String,
    onWords: (String) -> Unit,
    focus: FocusRequester,
    label: String,
    modifier: Modifier = Modifier,
    example: String? = null,
    foot: Dp = 0.dp,
    isReadOnly: Boolean = false,
    isAtRest: Boolean = false,
    onNext: () -> Unit = {},
    onFocus: (Boolean) -> Unit = {},
) {
    val type = rememberSlopType()
    val density = LocalDensity.current
    var value by remember { mutableStateOf(TextFieldValue(words, TextRange(words.length))) }
    // Words from somewhere else: a suggestion, which leaves the caret after it.
    if (value.text != words) value = TextFieldValue(words, TextRange(words.length))
    var laidOut by remember { mutableStateOf<TextLayoutResult?>(null) }
    var isFocused by remember { mutableStateOf(false) }
    // What is cast: the prompt, or an example while there is none.
    val hint = example.takeIf { words.isEmpty() }
    val cast = hint ?: words
    val land = landing(words)

    BoxWithConstraints(modifier) {
        val room = SlopPoster.Room(maxWidth.value - SIDE.value * 2, (maxHeight - foot).value, density.fontScale)
        val last = remember { arrayOfNulls<Any>(2) }
        val hinted = remember(hint, room) { hint?.let { SlopPoster.example(it, room, type::advance) } }
        val setting = hinted?.setting ?: remember(words, room) {
            val was = (last[1] as? SlopPoster.Setting)?.takeIf { last[0] == room && words.isNotEmpty() }
            SlopPoster.setting(words, room, was, type::advance).also { last[0] = room; last[1] = it }
        }
        val side = if (hinted != null) ((maxWidth.value - hinted.wide) / 2).dp else if (!isAtRest) SIDE else remember(words, room, setting) {
            ((maxWidth.value - SlopPoster.balanced(words, setting, room, type::advance)) / 2).dp
        }
        val kind = if (setting.face == SlopPoster.Face.WIDE) SlopMetalKind.GOLD else SlopMetalKind.NARROW
        val metal = remember(type, kind) { SlopMetal(type, kind) }
        val cap = type.cap(setting.face)
        // The size is the poster's to choose, and knows of the reader's own already.
        val em = with(density) { setting.em.dp.toSp() }
        // The field sets its own ink on the face's line, and the metal stands in the middle of the row.
        var drop by remember { mutableFloatStateOf(0f) }
        val shown = remember(cast, em, drop) {
            dressed(cast, with(density) { (setting.em * SlopType.PLAIN).dp.toSp() }, density.density * setting.em, drop / (SlopType.PLAIN * type.plainAscent))
        }

        Box(
            Modifier.fillMaxSize()
                // A press anywhere on the poster is a press on the prompt.
                .clickable(interactionSource = null, indication = null, enabled = !isReadOnly, onClick = focus::requestFocus)
                .clearAndSetSemantics {},
        )
        Box(
            Modifier.fillMaxWidth().padding(bottom = foot).align(if (words.isEmpty()) Alignment.BottomCenter else Alignment.Center)
                .verticalScroll(rememberScrollState(), enabled = setting.scrolls),
        ) {
            val inset = with(density) { side.toPx() }
            val top = with(density) { EDGE.toPx() }
            // Kept as a picture between frames, since the rays behind it move. One taller than the screen is not.
            val keeping = if (setting.scrolls) CompositingStrategy.Auto else CompositingStrategy.Offscreen
            Canvas(Modifier.matchParentSize().graphicsLayer { compositingStrategy = keeping; if (hint != null) alpha = FAINT }.clearAndSetSemantics {}) {
                val laid = laidOut?.takeIf { it.layoutInput.text.text == shown.text } ?: return@Canvas
                val emPx = laid.layoutInput.style.fontSize.toPx()
                val struck = metalIn(cast).map { (at, letter) ->
                    SlopStruck(
                        letter, inset + laid.getBoundingBox(at).left, top + laid.footOf(laid.getLineForOffset(at), cap), emPx,
                        grow = if (hint == null && at == words.lastIndex) land() else 1f,
                    )
                }
                drawIntoCanvas { metal.draw(it.nativeCanvas, struck, size.width) }
            }
            val style = TextStyle(
                color = Color.Transparent, fontFamily = FontFamily(type.face(setting.face)), fontSize = em,
                lineHeight = em * SlopPoster.line(setting.face), textAlign = TextAlign.Center,
                lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
            if (hint != null) {
                BasicText(
                    shown, onTextLayout = { laidOut = it }, style = style.copy(letterSpacing = SlopPoster.AIR.em),
                    modifier = Modifier.fillMaxWidth().clickable(interactionSource = null, indication = null, onClick = focus::requestFocus)
                        .padding(horizontal = side, vertical = EDGE).clearAndSetSemantics {},
                )
            }
            CompositionLocalProvider(LocalTextSelectionColors provides TextSelectionColors(SlopColors.gold1, SlopColors.gold1.copy(alpha = 0.35f))) {
                BasicTextField(
                    value = value,
                    onValueChange = { now ->
                        when (val typed = SlopTyped.of(value, now)) {
                            SlopTyped.Next -> onNext()
                            is SlopTyped.Words -> {
                                value = typed.value
                                onWords(typed.value.text)
                            }
                        }
                    },
                    readOnly = isReadOnly,
                    enabled = !isReadOnly,
                    textStyle = style,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, imeAction = ImeAction.Next),
                    keyboardActions = KeyboardActions(onNext = { onNext() }),
                    visualTransformation = remember(shown) {
                        // Drawn as it was typed until the words here are the words there.
                        VisualTransformation {
                            TransformedText(if (it.length == shown.length) shown else it, OffsetMapping.Identity)
                        }
                    },
                    onTextLayout = {
                        if (hint == null) laidOut = it
                        drop = (it.footOf(0, cap) - it.getLineBaseline(0)) / (setting.em * density.density)
                    },
                    // The system's caret is a hair's breadth at any size.
                    cursorBrush = SolidColor(Color.Transparent),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = side, vertical = EDGE)
                        // A field is at least as tall as a row of its face would like to be, which is more than a row here.
                        .layout { field, limits ->
                            val placed = field.measure(limits)
                            val rows = if (hint != null) placed.height else laidOut?.multiParagraph?.height?.roundToInt() ?: placed.height
                            layout(placed.width, minOf(placed.height, rows)) { placed.place(0, 0) }
                        }
                        .focusRequester(focus)
                        .onFocusChanged {
                            isFocused = it.isFocused
                            onFocus(it.isFocused)
                        }
                        // An example is said to be one, and is never the field's own text.
                        .semantics { contentDescription = if (hint == null) label else "$label ${Copy.slop.ask.exampleSaid(words = hint)}" },
                )
            }
            if (isFocused && value.selection.collapsed) {
                SlopCaret(Modifier.matchParentSize(), value) {
                    // Clear of an example's first letter, which is to the right of the caret.
                    val clear = if (hint == null) 0f else setting.em * density.density * 0.09f
                    caret(laidOut, value.selection.start, cap, Offset(inset - clear, top))
                }
            }
        }
    }
}

private val SIDE = 16.dp

/** How much of an example is there. */
private const val FAINT = 0.5f

/** Room for the edge of the metal over the first row and under the last. */
private val EDGE = 6.dp

/** Where capitals [cap] ems tall stand in a row, for them to be in its middle whatever the face leaves over and
 *  under them. */
private fun TextLayoutResult.footOf(row: Int, cap: Float): Float =
    (getLineTop(row) + getLineBottom(row) + cap * with(layoutInput.density) { layoutInput.style.fontSize.toPx() }) / 2

/** The letters that are cast, with where each is in the prompt. */
private fun metalIn(words: String): List<Pair<Int, String>> {
    val end = SlopPoster.end(words)
    var at = 0
    return SlopPoster.letters(words).mapNotNull { letter ->
        val here = at
        at += letter.length
        SlopPoster.capital(letter)?.takeIf { it != " " && here < end }?.let { here to it }
    }
}

/** The prompt as the field lays it out: capitals nobody sees where the metal is, and gilt ink for the rest. */
private fun dressed(words: String, plain: TextUnit, em: Float, drop: Float): AnnotatedString = buildAnnotatedString {
    append(SlopPoster.shown(words))
    val end = SlopPoster.end(words)
    val dark = Shadow(SlopColors.ox, Offset(em * 0.03f, em * 0.06f), blurRadius = em * 0.04f)
    var at = 0
    for (letter in SlopPoster.letters(words)) {
        val here = at
        at += letter.length
        val isCast = SlopPoster.capital(letter) != null
        val isOver = here >= end
        if (isCast && !isOver) continue
        val ink = if (isOver) SlopColors.gold0.copy(alpha = 0.55f) else SlopColors.gold1
        addStyle(
            if (isCast) SpanStyle(color = ink)
            else SpanStyle(baselineShift = BaselineShift(-drop), color = ink, fontSize = plain, fontFamily = FontFamily(Typeface.DEFAULT_BOLD), fontWeight = FontWeight.Black, shadow = dark),
            here, at,
        )
    }
}

/** How large the last letter is as it lands: a little large at first, and home in a tenth of a second. */
@Composable
private fun landing(words: String): () -> Float {
    val isStill = rememberReduceMotion()
    val grow = remember { Animatable(1f) }
    var was by remember { mutableStateOf(words) }
    LaunchedEffect(words) {
        val isStruck = words.length == was.length + 1 && words.startsWith(was)
        was = words
        if (isStill || !isStruck) return@LaunchedEffect grow.snapTo(1f)
        grow.snapTo(1.24f)
        grow.animateTo(1f, tween(120, easing = LinearOutSlowInEasing))
    }
    return { grow.value }
}

private class Caret(val x: Float, val middle: Float, val tall: Float)

private fun caret(layout: TextLayoutResult?, at: Int, cap: Float, from: Offset): Caret? {
    if (layout == null || at > layout.layoutInput.text.length) return null
    val em = layout.layoutInput.style.fontSize.let { with(layout.layoutInput.density) { it.toPx() } }
    val row = layout.getCursorRect(at)
    val foot = layout.footOf(layout.getLineForOffset(at), cap)
    return Caret(from.x + row.left, from.y + foot - cap * em / 2, cap * em * 1.2f)
}

/** It leans with the letters and is as gold. Whole for half a second after a key, then it blinks. */
@Composable
private fun SlopCaret(modifier: Modifier, moved: Any, place: () -> Caret?) {
    val shine = remember { Animatable(1f) }
    LaunchedEffect(moved) {
        shine.snapTo(1f)
        while (true) {
            delay(530)
            shine.animateTo(0f, tween(120, easing = FastOutLinearInEasing))
            delay(280)
            shine.animateTo(1f, tween(120))
        }
    }
    Canvas(modifier.clearAndSetSemantics {}) {
        val at = place() ?: return@Canvas
        val wide = maxOf(3 * density, at.tall * 0.06f)
        val lean = at.tall * 0.123f / 2
        val bar = Path().apply {
            moveTo(at.x + lean - wide / 2, at.middle - at.tall / 2)
            lineTo(at.x + lean + wide / 2, at.middle - at.tall / 2)
            lineTo(at.x - lean + wide / 2, at.middle + at.tall / 2)
            lineTo(at.x - lean - wide / 2, at.middle + at.tall / 2)
            close()
        }
        drawPath(bar, SlopColors.ox, alpha = shine.value, style = Stroke(maxOf(2 * density, wide * 0.8f)))
        drawPath(bar, SlopColors.gold0, alpha = shine.value)
    }
}
