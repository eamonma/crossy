// The sentence set in type (design/post-game/PERSONALITIES.md): each person's part washed in their board
// colour, as the squares they placed are. The words are one paragraph, so a part runs on over a line end as
// prose does; the one layout paints the washes, draws the words and says where a finger and a screen reader
// find each part.

package crossy.ui.personalities

import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/** A stretch of type. */
internal data class PersonalityRun(
    val text: String,
    val ink: Color,
    val target: PersonalityTarget? = null,
    val wash: Color? = null,
    val weight: FontWeight = FontWeight.SemiBold,
    /** Drawn in the place of the text. */
    val mark: Mark? = null,
) {
    enum class Mark { DOWN, UP, DOT }
}

/** A paragraph of runs, laid out. */
internal class PersonalityType private constructor(private val runs: List<PersonalityRun>, private val layout: TextLayoutResult, private val padPx: Float) {
    val height: Float get() = layout.size.height.toFloat()

    /** Each part's stretch of each line, in pixels from the paragraph's corner. */
    val targets: Map<PersonalityTarget, List<Rect>>
    private val washes: List<Pair<PersonalityRun, List<Rect>>>

    init {
        val found = LinkedHashMap<PersonalityTarget, List<Rect>>()
        val painted = ArrayList<Pair<PersonalityRun, List<Rect>>>()
        var at = 0
        for (run in runs) {
            val length = if (run.mark != null) 1 else run.text.length
            if (run.target != null) {
                val rects = lines(at, at + length)
                found[run.target] = found[run.target].orEmpty() + rects
                painted += run to rects
            }
            at += length
        }
        targets = found
        washes = painted
    }

    private fun lines(start: Int, end: Int): List<Rect> {
        if (end <= start) return emptyList()
        val out = ArrayList<Rect>()
        for (line in layout.getLineForOffset(start)..layout.getLineForOffset(end - 1)) {
            val from = maxOf(start, layout.getLineStart(line))
            val to = minOf(end, layout.getLineEnd(line, visibleEnd = true))
            if (to <= from) continue
            val a = layout.getHorizontalPosition(from, usePrimaryDirection = true)
            val b = if (to >= layout.getLineEnd(line, visibleEnd = true)) layout.getLineRight(line) else layout.getHorizontalPosition(to, usePrimaryDirection = true)
            out += Rect(minOf(a, b), layout.getLineTop(line), maxOf(a, b), layout.getLineBottom(line))
        }
        return out
    }

    fun draw(scope: DrawScope, at: Offset, touched: PersonalityTarget?) = with(scope) {
        val corner = CornerRadius(padPx * 1.3f)
        for ((run, rects) in washes) for (r in rects) {
            val box = Rect(r.left - padPx, r.top + padPx * 0.4f, r.right + padPx, r.bottom - padPx * 0.4f).translate(at)
            run.wash?.let { drawRoundRect(it, box.topLeft, box.size, corner) }
            if (run.target == touched) drawRoundRect(run.ink.copy(alpha = 0.12f), box.topLeft, box.size, corner)
        }
        drawText(layout, topLeft = at)
        runs.filter { it.mark != null }.forEachIndexed { i, run ->
            layout.placeholderRects.getOrNull(i)?.let { drawMark(run, it.translate(at)) }
        }
    }

    private fun DrawScope.drawMark(run: PersonalityRun, box: Rect) {
        if (run.mark == PersonalityRun.Mark.DOT) {
            drawCircle(run.ink, box.width * 0.36f, box.center)
            return
        }
        val rise = box.height * 0.16f * if (run.mark == PersonalityRun.Mark.UP) -1 else 1
        val chevron = Path().apply {
            moveTo(box.left + box.width * 0.18f, box.center.y - rise)
            lineTo(box.center.x, box.center.y + rise)
            lineTo(box.right - box.width * 0.18f, box.center.y - rise)
        }
        drawPath(chevron, run.ink, style = Stroke(box.width * 0.16f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }

    companion object {
        /** How far a wash stands out past its words. */
        val BLEED = 3.sp

        /** What a drawn mark stands on in the text. */
        private const val OBJECT = '￼'

        /** [size] in sp, and the leading as a share of it. */
        fun set(runs: List<PersonalityRun>, size: Int, leading: Float, widthPx: Int, measurer: TextMeasurer, density: Density): PersonalityType {
            val marks = ArrayList<AnnotatedString.Range<Placeholder>>()
            val text = with(AnnotatedString.Builder()) {
                for (run in runs) {
                    if (run.mark != null) {
                        val side = if (run.mark == PersonalityRun.Mark.DOT) 0.7.em else 0.95.em
                        marks += AnnotatedString.Range(Placeholder(side, side, PlaceholderVerticalAlign.TextCenter), length, length + 1)
                        append(OBJECT)
                    } else {
                        pushStyle(SpanStyle(color = run.ink, fontWeight = run.weight))
                        append(run.text)
                        pop()
                    }
                }
                toAnnotatedString()
            }
            val style = TextStyle(
                fontSize = size.sp, lineHeight = (size * leading).sp,
                lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
            )
            val layout = measurer.measure(text, style, constraints = Constraints(maxWidth = maxOf(1, widthPx)), placeholders = marks, density = density)
            return PersonalityType(runs, layout, padPx = with(density) { BLEED.toPx() })
        }
    }
}
