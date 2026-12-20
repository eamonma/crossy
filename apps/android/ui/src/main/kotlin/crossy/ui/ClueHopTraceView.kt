// The clue hop's drawing (design/settings/UX.md, "Solving", Between clues; twin of apps/web
// ClueHopDiagram.tsx): three stacked clues on a 4 by 3 grid, HOPS full on the middle row, the cursor
// starting on the first square. Next clue arcs on the left of the grid, row start to row start;
// Backspace sweeps back across the empty third row and up into the square it lands on, and a
// Backspace that stays put draws only its number on the square's top edge. Every move carries its
// step number. Everything drawn comes from ClueHopTrace, which runs the real navigation; this view
// decides only geometry and color, in the CROSS trace's vocabulary (SolvingTraceView).
//
// Drawn in a fixed design space at the trace's scale (a square is 48 units in both), so the two
// demos read as one family. Hidden from TalkBack: the switches and their explanations say what it
// shows.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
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
import kotlin.math.abs
import kotlin.math.roundToInt

private const val CELL = 48f
private const val X0 = 62f
private const val Y0 = 8f
private const val BORDER = 1.5f
private val HOP_W = X0 + CELL * ClueHopTrace.COLS + 8f
private val HOP_H = Y0 + CELL * ClueHopTrace.ROWS + 8f
/** Where Next clue arcs stand, just left of the grid. */
private const val LEFT = X0 - 4f
/** The CROSS trace's design width: the hop shares its scale. */
private const val TRACE_W = 332f

/**
 * @param reveal how many moves are revealed, fractional while a move fades in; the finished diagram
 *   is `trace.steps.size`.
 */
@Composable
internal fun ClueHopTraceView(
    trace: ClueHopTrace,
    reveal: Float,
    accent: Color,
    g: SettingsGround,
    modifier: Modifier = Modifier,
) {
    val measurer = rememberTextMeasurer()
    Canvas(
        modifier = modifier
            .widthIn(max = HOP_W.dp)
            .fillMaxWidth(HOP_W / TRACE_W)
            .aspectRatio(HOP_W / HOP_H)
            .clearAndSetSemantics {},
    ) {
        val u = size.width / HOP_W
        HopDrawing(this, u, measurer, trace, reveal.coerceIn(0f, trace.steps.size.toFloat()), accent, g).draw()
    }
}

private class HopDrawing(
    val scope: DrawScope,
    val u: Float,
    val measurer: TextMeasurer,
    val trace: ClueHopTrace,
    val reveal: Float,
    val accent: Color,
    val g: SettingsGround,
) {
    private val edge = if (g.isDark) g.ink.copy(alpha = 0.55f) else g.ink
    private val onBadge = if (g.isDark) g.canvas else g.cell
    private val frame = trace.frame(after = reveal.roundToInt())

    private fun p(x: Float, y: Float) = Offset(x * u, y * u)
    private fun row(cell: Int) = cell / ClueHopTrace.COLS
    private fun col(cell: Int) = cell % ClueHopTrace.COLS
    private fun cx(cell: Int) = X0 + CELL * col(cell) + CELL / 2
    private fun cy(cell: Int) = Y0 + CELL * row(cell) + CELL / 2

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
        grid()
        trace.steps.forEachIndexed { index, step ->
            val alpha = (reveal - index).coerceIn(0f, 1f)
            if (alpha > 0f) move(index, step, alpha)
        }
    }

    private fun grid() = with(scope) {
        val cursorRow = row(frame.cursor)
        for (cell in 0 until ClueHopTrace.COLS * ClueHopTrace.ROWS) {
            val left = X0 + CELL * col(cell)
            val top = Y0 + CELL * row(cell)
            drawRect(g.cell, p(left, top), Size(CELL * u, CELL * u))
            val wash = when {
                cell == frame.cursor -> 0.32f
                row(cell) == cursorRow -> 0.14f
                else -> 0f
            }
            if (wash > 0f) drawRect(accent.copy(alpha = wash), p(left, top), Size(CELL * u, CELL * u))
            val letterAt = ClueHopTrace.full.indexOf(cell)
            if (letterAt >= 0) {
                // The S fades out as the Backspace that clears it lands.
                val clearedBy = trace.steps.indexOfFirst { it.clears == cell }
                val alpha = if (clearedBy < 0) 1f else 1f - (reveal - clearedBy).coerceIn(0f, 1f)
                if (alpha > 0f) {
                    text(ClueHopTrace.word[letterAt], 24f, FontWeight.SemiBold, g.ink, left + CELL / 2, top + CELL / 2, alpha)
                }
            }
        }
        for (c in 1 until ClueHopTrace.COLS) {
            drawRect(g.rule, p(X0 + CELL * c - 0.5f, Y0), Size(1f * u, CELL * ClueHopTrace.ROWS * u))
        }
        for (r in 1 until ClueHopTrace.ROWS) {
            drawRect(g.rule, p(X0, Y0 + CELL * r - 0.5f), Size(CELL * ClueHopTrace.COLS * u, 1f * u))
        }
        drawRect(
            edge,
            p(X0, Y0),
            Size(CELL * ClueHopTrace.COLS * u, CELL * ClueHopTrace.ROWS * u),
            style = Stroke(width = BORDER * u),
        )
    }

    private fun move(index: Int, step: ClueHopTrace.Step, alpha: Float) = with(scope) {
        val color = accent.copy(alpha = alpha)
        val line = 2f * u
        val badge: Offset
        when {
            step.kind == ClueHopTrace.Kind.TAB -> {
                // Row start to row start, bowing left of the grid: half an ellipse through its left.
                val y1 = cy(step.from)
                val y2 = cy(step.to)
                val rx = if (abs(row(step.to) - row(step.from)) > 1) 36f else 22f
                val path = Path().apply {
                    moveTo(LEFT * u, y1 * u)
                    arcTo(Rect((LEFT - rx) * u, y1 * u, (LEFT + rx) * u, y2 * u), 270f, -180f, false)
                }
                drawPath(path, color, style = Stroke(width = line, cap = StrokeCap.Round))
                val head = Path().apply {
                    moveTo((LEFT - 5.5f) * u, (y2 - 4.5f) * u)
                    lineTo(LEFT * u, y2 * u)
                    lineTo((LEFT - 5.5f) * u, (y2 + 4.5f) * u)
                }
                drawPath(head, color, style = Stroke(width = line, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawCircle(color, radius = 3f * u, center = p(LEFT, y1))
                badge = Offset(LEFT - rx, (y1 + y2) / 2)
            }
            step.to == step.from -> {
                // Backspace stays put: its number on the square's top edge, no arc.
                drawCircle(color, radius = 3f * u, center = p(cx(step.from), cy(step.from) + 13f))
                badge = Offset(X0 + CELL * (col(step.from) + 1), cy(step.from) - 11f)
            }
            else -> {
                // Back to the previous clue: along the empty row, then up into the landing square.
                val p0 = Offset(cx(step.from) + 11f, cy(step.from) + 6f)
                val c = Offset(cx(step.to), cy(step.from) + 6f)
                val p2 = Offset(cx(step.to), cy(step.to) + 16f)
                val path = Path().apply {
                    moveTo(p0.x * u, p0.y * u)
                    quadraticTo(c.x * u, c.y * u, p2.x * u, p2.y * u)
                }
                drawPath(path, color, style = Stroke(width = line, cap = StrokeCap.Round))
                val head = Path().apply {
                    moveTo((p2.x - 4.5f) * u, (p2.y + 5.5f) * u)
                    lineTo(p2.x * u, p2.y * u)
                    lineTo((p2.x + 4.5f) * u, (p2.y + 5.5f) * u)
                }
                drawPath(head, color, style = Stroke(width = line, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawCircle(color, radius = 3f * u, center = p(p0.x, p0.y))
                badge = Offset(0.25f * p0.x + 0.5f * c.x + 0.25f * p2.x, 0.25f * p0.y + 0.5f * c.y + 0.25f * p2.y)
            }
        }
        drawCircle(g.ink.copy(alpha = alpha), radius = 8f * u, center = p(badge.x, badge.y))
        text("${index + 1}", 10f, FontWeight.Bold, onBadge, badge.x, badge.y, alpha)
    }
}
