// People's names set side by side, the way the titles name who earned them: in the reveal's band and
// on its name tag, and in the Marquee. A row stays a row while it fits at full size. When it does
// not, the names stack one to a line, still at full size, and a name too long for a line of its own
// wraps. A name is never shrunk to fit and never cut short (owner ruling 2026-12-19; iOS's
// EndgameNameStack).
//
// A Layout rather than FlowRow: a row or one to a line, never a packed second row, and the choice is
// one pure function of each name's one-line width ([NameStack.stacks]), pinned by its own tests.

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.AlignmentLine
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp

/** Whether names stack, and how wide their row is. Pure. */
internal object NameStack {
    /** Whether names [widths] wide, [spacing] apart, stack in [within]: when their row is wider. With
     *  no limit the row always fits. */
    fun stacks(widths: List<Float>, spacing: Float, within: Float?): Boolean {
        if (within == null || !within.isFinite() || widths.isEmpty()) return false
        return rowWidth(widths, spacing) > within + 0.01f
    }

    fun rowWidth(widths: List<Float>, spacing: Float): Float =
        widths.sum() + spacing * maxOf(0, widths.size - 1)
}

/**
 * The names in [content], one child each: a row [spacing] apart, on a shared first baseline, while it
 * fits the width offered; else one to a line, [lineSpacing] apart, each placed across the width by
 * [alignment].
 */
@Composable
internal fun EndgameNameStack(
    spacing: Dp,
    lineSpacing: Dp,
    modifier: Modifier = Modifier,
    alignment: Alignment.Horizontal = Alignment.CenterHorizontally,
    content: @Composable () -> Unit,
) = Layout(content, modifier) { measurables, constraints ->
    val gap = spacing.roundToPx()
    val widths = measurables.map { it.maxIntrinsicWidth(Constraints.Infinity).toFloat() }
    val within = if (constraints.hasBoundedWidth) constraints.maxWidth.toFloat() else null
    if (!NameStack.stacks(widths, gap.toFloat(), within)) {
        // One row, at full size, on a shared baseline.
        val placeables = measurables.map { it.measure(Constraints()) }
        val baselines = placeables.map { p -> p[FirstBaseline].takeIf { it != AlignmentLine.Unspecified } ?: p.height }
        val top = baselines.maxOrNull() ?: 0
        val height = placeables.indices.maxOfOrNull { top - baselines[it] + placeables[it].height } ?: 0
        val row = placeables.sumOf { it.width } + gap * maxOf(0, placeables.size - 1)
        val w = row.coerceIn(constraints.minWidth, constraints.maxWidth)
        val h = height.coerceIn(constraints.minHeight, constraints.maxHeight)
        layout(w, h) {
            var x = alignment.align(row, w, layoutDirection)
            placeables.forEachIndexed { i, p ->
                p.placeRelative(x, top - baselines[i])
                x += p.width + gap
            }
        }
    } else {
        // One to a line, each at full size; only a name wider than the line wraps.
        val line = constraints.copy(minWidth = 0, minHeight = 0, maxHeight = Constraints.Infinity)
        val placeables = measurables.map { it.measure(line) }
        val between = lineSpacing.roundToPx()
        val widest = placeables.maxOfOrNull { it.width } ?: 0
        val w = widest.coerceIn(constraints.minWidth, constraints.maxWidth)
        val height = placeables.sumOf { it.height } + between * maxOf(0, placeables.size - 1)
        layout(w, height.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            var y = 0
            for (p in placeables) {
                p.placeRelative(alignment.align(p.width, w, layoutDirection), y)
                y += p.height + between
            }
        }
    }
}

/** Where a tag of names stands on the board. Pure, in px. */
internal object NameTagPlace {
    /** The tag's left edge: centred on its squares at [centre], slid inside a board [board] wide. A tag
     *  as wide as the board is flush with both edges. */
    fun left(centre: Float, width: Float, board: Float): Float =
        (centre - width / 2).coerceIn(0f, maxOf(0f, board - width))

    /** The tag's top: standing [gap] over the row line at [line] (or hanging [gap] under it, [below]),
     *  however many lines tall it is, and never over [ceiling]. */
    fun top(line: Float, below: Boolean, height: Float, gap: Float, ceiling: Float): Float =
        if (below) line + gap else maxOf(ceiling, line - gap - height)

    /** Whether a tag [height] tall fits over its squares: standing on the row line under [ceiling], or
     *  hanging from it above [floor] (the band's top). When it does not, its names go in the band. */
    fun fits(line: Float, below: Boolean, height: Float, gap: Float, ceiling: Float, floor: Float): Boolean =
        if (below) line + gap + height <= floor + 0.01f else line - gap - height >= ceiling - 0.01f
}

/** Where the reveal's band stands: under the board, unless its names stack past the page's foot.
 *  Pure, in dp. */
internal object TitlesBand {
    /** The least clear space kept at the page's foot, and at its top. */
    const val FOOT = 16f

    /** The band's top: [under] the board, unless a band [height] tall would run past [floor]; then as
     *  high as its foot needs, over the veiled board, but never over [ceiling]. */
    fun top(under: Float, height: Float, floor: Float, ceiling: Float): Float =
        maxOf(ceiling, minOf(under, floor - height))
}

/** How the Marquee sets one credit: who beside the title while that fits on the line; else who
 *  beneath it, together on one line while that fits, else one to a line. Pure. */
internal object MarqueeCredit {
    enum class Form { BESIDE, BENEATH, STACKED }

    /** For a title [title] wide and who [together] wide on one line, [gap] apart, in [within]. */
    fun form(title: Float, together: Float, gap: Float, within: Float?): Form = when {
        within == null || !within.isFinite() || title + gap + together <= within + 0.01f -> Form.BESIDE
        together <= within + 0.01f -> Form.BENEATH
        else -> Form.STACKED
    }
}

/** Where the Marquee stands in the room's head. Pure, in dp. */
internal object MarqueeHead {
    /** The head's height, and the least room above the board it takes there. */
    const val HEAD = 52f
    const val LEAST = 40f

    /** [y] and [height] of the head; [clear], how much more of the bay's top it takes than the head's
     *  own height, which the log under it gives way to. */
    data class Place(val y: Float, val height: Float, val clear: Float)

    /** A credit [need] tall. One line stands above the board where there is slack, else at the top of
     *  the bay. Taller, its names stacked, it rises from the board when the slack holds it, else stands
     *  at the bay's top and the bay clears for it. */
    fun place(boardY: Float, bayY: Float, need: Float): Place = when {
        need <= HEAD -> if (boardY >= LEAST) {
            val h = minOf(HEAD, boardY)
            Place(boardY - h, h, 0f)
        } else {
            Place(bayY, HEAD, 0f)
        }
        boardY >= need -> Place(boardY - need, need, 0f)
        else -> Place(bayY, need, need - HEAD)
    }
}
