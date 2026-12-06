// The route trace's drawing (design/settings/UX.md, "Solving"; twin of apps/ios SolvingTraceView.swift):
// the word CROSS on a five-square strip, a detached square after it for the next clue, and arcs showing
// where the cursor goes. In-word hops arc above the word (they belong to the switch above it); the
// end-of-word move arcs below (it belongs to the control below). Step numbers sit on each arc's crown.
// Everything drawn comes from SolvingTrace, which runs the real navigation; this view decides only
// geometry and color.
//
// Drawn in a fixed 332 x 135 design space and scaled to the row's width, so the diagram keeps its
// proportions on every phone. The whole drawing is hidden from TalkBack: the switch, the segmented
// control, and their explanations say what it shows.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import crossy.ui.copy.Copy

private const val DESIGN_W = 332f
private const val DESIGN_H = 135f
private const val CELL = 48f
private const val STRIP_TOP = 40f
private const val BORDER = 1.5f
private const val NEXT_LEFT = 270f
/** Where arcs above the word stand, and where arcs below it hang from. */
private const val TOP_BASE = 38f
private const val BOTTOM_BASE = 93f

/**
 * @param reveal how many keystrokes are revealed, fractional while a step fades in; the finished
 *   diagram is `trace.steps.size`.
 */
@Composable
internal fun SolvingTraceView(
    trace: SolvingTrace,
    reveal: Float,
    nextClueSelected: Boolean,
    accent: Color,
    g: SettingsGround,
    modifier: Modifier = Modifier,
) {
    val measurer = rememberTextMeasurer()
    Canvas(
        modifier = modifier
            .widthIn(max = DESIGN_W.dp)
            .fillMaxWidth()
            .aspectRatio(DESIGN_W / DESIGN_H)
            .clearAndSetSemantics {},
    ) {
        val u = size.width / DESIGN_W
        TraceDrawing(this, u, measurer, trace, reveal.coerceIn(0f, trace.steps.size.toFloat()), nextClueSelected, accent, g).draw()
    }
}

private class TraceDrawing(
    val scope: DrawScope,
    /** Pixels per design unit. */
    val u: Float,
    val measurer: TextMeasurer,
    val trace: SolvingTrace,
    val reveal: Float,
    val nextClueSelected: Boolean,
    val accent: Color,
    val g: SettingsGround,
) {
    private val edge = if (g.isDark) g.ink.copy(alpha = 0.55f) else g.ink
    private val onBadge = if (g.isDark) g.canvas else g.cell
    private val frame = trace.frame(after = reveal.roundToInt())

    private fun p(x: Float, y: Float) = Offset(x * u, y * u)

    private fun cx(landing: SolvingTrace.Landing): Float = when (landing) {
        is SolvingTrace.Landing.Square -> BORDER + CELL / 2 + CELL * landing.index
        SolvingTrace.Landing.NextClue -> NEXT_LEFT + BORDER + CELL / 2
    }

    /** A design-unit font size as sp, so text scales with the diagram rather than the system font. */
    private fun fontSize(designUnits: Float) = with(scope) { (designUnits * u / (density * fontScale)).sp }

    private fun text(s: String, size: Float, weight: FontWeight, color: Color, centerX: Float, centerY: Float, alpha: Float = 1f) {
        val layout = measurer.measure(s, TextStyle(fontSize = fontSize(size), fontWeight = weight, color = color))
        scope.drawText(
            layout,
            topLeft = Offset(centerX * u - layout.size.width / 2f, centerY * u - layout.size.height / 2f),
            alpha = alpha,
        )
    }

    fun draw() {
        strip()
        nextSquare()
        trace.steps.forEachIndexed { index, step ->
            val alpha = (reveal - index).coerceIn(0f, 1f)
            if (alpha > 0f) arc(index, step, alpha)
        }
    }

    private fun strip() = with(scope) {
        val cursorInWord = frame.cursor is SolvingTrace.Landing.Square
        val top = STRIP_TOP + BORDER
        for (i in SolvingTrace.word.indices) {
            val left = BORDER + CELL * i
            drawRect(g.cell, p(left, top), Size(CELL * u, CELL * u))
            val isCursor = frame.cursor == SolvingTrace.Landing.Square(i)
            val wash = if (cursorInWord) (if (isCursor) 0.32f else 0.14f) else 0f
            if (wash > 0f) drawRect(accent.copy(alpha = wash), p(left, top), Size(CELL * u, CELL * u))
            if (i in frame.filled) {
                val prefilled = i in SolvingTrace.prefilled
                // A typed letter fades in with its keystroke; the prefilled ones stand.
                val typedAt = trace.steps.indexOfFirst { it.typed == i }
                val alpha = if (prefilled || typedAt < 0) 1f else (reveal - typedAt).coerceIn(0f, 1f)
                text(
                    SolvingTrace.word[i], 26f, FontWeight.SemiBold,
                    if (prefilled) g.ink else accent,
                    left + CELL / 2, top + CELL / 2, alpha,
                )
            }
        }
        for (i in 1 until SolvingTrace.word.size) {
            val x = BORDER + CELL * i - 0.5f
            drawRect(g.rule, p(x, top), Size(1f * u, CELL * u))
        }
        val w = CELL * SolvingTrace.word.size + BORDER * 2
        val h = CELL + BORDER * 2
        drawRect(
            edge,
            p(BORDER / 2, STRIP_TOP + BORDER / 2),
            Size((w - BORDER) * u, (h - BORDER) * u),
            style = Stroke(width = BORDER * u),
        )
    }

    private fun nextSquare() = with(scope) {
        val side = CELL + BORDER * 2
        val centerX = NEXT_LEFT + side / 2
        val centerY = STRIP_TOP + side / 2
        text(
            Copy.settings.solving.endOfWord.nextClue, 11f, FontWeight.SemiBold,
            if (nextClueSelected) g.ink else g.explanation,
            centerX, centerY - (CELL / 2 + 16),
        )
        drawRect(g.cell, p(NEXT_LEFT, STRIP_TOP), Size(side * u, side * u))
        if (frame.cursor == SolvingTrace.Landing.NextClue) {
            drawRect(accent.copy(alpha = 0.32f), p(NEXT_LEFT, STRIP_TOP), Size(side * u, side * u))
        }
        drawRect(
            if (nextClueSelected) edge else g.rule,
            p(NEXT_LEFT + BORDER / 2, STRIP_TOP + BORDER / 2),
            Size((side - BORDER) * u, (side - BORDER) * u),
            style = Stroke(width = BORDER * u),
        )
    }

    private fun arc(index: Int, step: SolvingTrace.Step, alpha: Float) = with(scope) {
        val from = cx(SolvingTrace.Landing.Square(step.typed))
        val to = cx(step.landing)
        val above = !step.isEndOfWord
        val landing = step.landing
        val adjacent = above && landing is SolvingTrace.Landing.Square && landing.index - step.typed == 1
        // Adjacent hops tuck in a little so neighboring arcs never touch.
        val inset = if (adjacent) 3f else 0f
        val start = from + if (to > from) inset else -inset
        val end = to - if (to > from) inset else -inset
        val base = if (above) TOP_BASE else BOTTOM_BASE
        val depth = if (above) (if (adjacent) 18f else 24f) else (if (landing == SolvingTrace.Landing.NextClue) 22f else 26f)
        val crown = if (above) base - depth else base + depth
        val color = accent.copy(alpha = alpha)
        val line = 2f * u

        // A cubic with vertical tangents at both feet whose controls sit 4/3 of the crest past them,
        // so it peaks at the crest and the arrowhead points straight into the square.
        val lift = (if (above) depth else -depth) * 4f / 3f
        val path = Path().apply {
            moveTo(start * u, base * u)
            cubicTo(start * u, (base - lift) * u, end * u, (base - lift) * u, end * u, base * u)
        }
        drawPath(path, color, style = Stroke(width = line, cap = StrokeCap.Round))

        val rise = if (above) -5.5f else 5.5f
        val head = Path().apply {
            moveTo((end - 4.5f) * u, (base + rise) * u)
            lineTo(end * u, base * u)
            lineTo((end + 4.5f) * u, (base + rise) * u)
        }
        drawPath(head, color, style = Stroke(width = line, cap = StrokeCap.Round, join = StrokeJoin.Round))

        if (index == 0 || !above) drawCircle(color, radius = 3f * u, center = p(start, base))

        if (trace.steps.size > 1) {
            val mid = (start + end) / 2
            drawCircle(g.ink.copy(alpha = alpha), radius = 8f * u, center = p(mid, crown))
            text("${index + 1}", 10f, FontWeight.Bold, onBadge, mid, crown, alpha)
        }
    }
}
