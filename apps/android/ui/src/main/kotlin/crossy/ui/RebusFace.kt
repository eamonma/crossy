// How a square's letters sit at rest (design/solve/REBUS.md R20 to R24), in the board's own 36-unit
// square: a type ladder, not one shrink. Twin of apps/web/src/ui/rebusFace.ts. One letter is the
// glyph. Two to four stay on one line, a step smaller each. Five to ten break onto two lines, the longer
// on top, so ten letters stand about 9 units tall instead of a thread. Pure, so the solve board, the
// endgame's boards, its word view and the kiln all read one answer; drawSquareValue below sets it.
//
// Android's centre. The spec's rungs share the single glyph's visual centre on the 32 baseline (23.6
// units down). Android's board has always set its glyph centred in the square, higher than that, with
// the pencil underline (PencilMark) at 30.5 under it. The board passes BOARD_CENTRE, the lowest centre
// that keeps the two-line rungs under the clue number and above the underline, and sets the single
// glyph there too, so every rung shares it and letters never jump as an entry grows. Sizes and line
// breaks are the spec's; the width fit at the draw site uses the face's own measured advance.

package crossy.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em

object RebusFace {
    /** The square's side, in its own units (GridModule.UNIT). */
    const val CELL = 36f

    /** The width a line may fill: the square less a 2-unit margin each side. */
    const val INK_WIDTH = 32f

    /** The width when a friend's puck stands in the square's bottom-right corner (R22): from 2 to 25,
     *  clear of the puck, which begins at 25. */
    const val NARROW_INK_WIDTH = 23f

    /** A capital's average advance, in ems, taken at the wide end so nothing touches. */
    const val CAP_ADVANCE = 0.66f

    /** A capital's height, in ems. */
    const val CAP_HEIGHT = 0.7f

    /** Small capitals take about 3% tracking (R20). */
    const val TRACKING = 0.03f

    /** The single glyph's size and baseline (DESIGN.md section 10). */
    private const val GLYPH = 24f
    private const val GLYPH_BASELINE = 32f

    /** The spec's shared visual centre: the single glyph on the 32 baseline. */
    const val SPEC_CENTRE = GLYPH_BASELINE - GLYPH * CAP_HEIGHT / 2f

    /** Android's board centre (see the file's head): every rung of two lines clears the clue number
     *  (baseline 10) above and the pencil underline (30.5) below. */
    const val BOARD_CENTRE = 20.5f

    /** Lines' pitch, in ems: tight, since there are only ever two and both are capitals. */
    private const val LINE_PITCH = 1.08f

    /** Each length's size in units on the full width. One line to four, two from five. */
    private val LADDER = floatArrayOf(0f, 24f, 17f, 14f, 11.5f, 11f, 11f, 10f, 10f, 9.2f, 9.2f)

    /** A face: its lines top to bottom, the type size and each line's baseline in square units from
     *  the square's top, and the lines' centre in square units from its left. */
    data class Face(val lines: List<String>, val size: Float, val baselines: List<Float>, val x: Float)

    /** The face of a square holding [value]. [narrow] when a friend's puck stands in the corner: a
     *  rebus fits the narrower width set toward the square's start (R22); a single letter keeps its size
     *  and place. [centre] is the shared visual centre, the spec's unless a platform tunes it. */
    fun of(value: String, narrow: Boolean = false, centre: Float = SPEC_CENTRE): Face {
        val n = minOf(value.length, LADDER.size - 1)
        if (n == 0) return Face(emptyList(), 0f, emptyList(), CELL / 2f)
        if (n == 1) return Face(listOf(value), GLYPH, listOf(centre + GLYPH * CAP_HEIGHT / 2f), CELL / 2f)
        val lines = split(value)
        val width = if (narrow) NARROW_INK_WIDTH else INK_WIDTH
        val longest = lines.maxOf { it.length }
        val size = minOf(LADDER[n], width / (longest * CAP_ADVANCE))
        val cap = size * CAP_HEIGHT
        val pitch = size * LINE_PITCH
        val firstMiddle = centre - (lines.size - 1) * pitch / 2f
        val baselines = lines.indices.map { firstMiddle + it * pitch + cap / 2f }
        val x = if (narrow) 2f + NARROW_INK_WIDTH / 2f else CELL / 2f
        return Face(lines, size, baselines, x)
    }

    /** Two lines from five letters, the longer on top (HEA over RT). */
    private fun split(value: String): List<String> {
        if (value.length <= 4) return listOf(value)
        val top = (value.length + 1) / 2
        return listOf(value.substring(0, top), value.substring(top))
    }
}

/**
 * Set [value] in the square at ([left], [top]) on the type ladder (R20 to R23), [unit] px to the module
 * unit. Every line sits on its face baseline at the face's centre; a rebus whose real advance outruns
 * the ink width (a run of Ws) steps down until it fits (R21). [measure] lays out a line at a size in
 * px, so a board that caches its layouts passes its cache. [singleShift] moves a single letter sideways, in
 * module units, clear of a friend's picture; a rebus has [narrow] for that. Colour, weight and mode are the caller's
 * (R23): the ladder sits on top of whatever the square wears.
 */
internal fun DrawScope.drawSquareValue(
    value: String,
    left: Float,
    top: Float,
    unit: Float,
    narrow: Boolean = false,
    alpha: Float = 1f,
    singleShift: Float = 0f,
    measure: (line: String, sizePx: Float, tracked: Boolean) -> TextLayoutResult,
) {
    val face = RebusFace.of(value, narrow, RebusFace.BOARD_CENTRE)
    if (face.lines.isEmpty()) return
    val tracked = value.length > 1
    var sizePx = face.size * unit
    var layouts = face.lines.map { measure(it, sizePx, tracked) }
    if (tracked) {
        val room = (if (narrow) RebusFace.NARROW_INK_WIDTH else RebusFace.INK_WIDTH) * unit
        val widest = layouts.maxOf { it.size.width }.toFloat()
        if (widest > room) {
            sizePx *= room / widest
            layouts = face.lines.map { measure(it, sizePx, tracked) }
        }
    }
    val shrink = sizePx / (face.size * unit)
    val x = face.x + if (tracked) 0f else singleShift
    for ((i, layout) in layouts.withIndex()) {
        // A line stepped down for its advance stays on its own visual centre.
        val baseline = face.baselines[i]
        val capMiddle = baseline - face.size * RebusFace.CAP_HEIGHT / 2f
        val y = capMiddle + face.size * shrink * RebusFace.CAP_HEIGHT / 2f
        drawText(
            layout,
            topLeft = Offset(left + x * unit - layout.size.width / 2f, top + y * unit - layout.firstBaseline),
            alpha = alpha,
        )
    }
}

/** A square's value style: the board's face at [sizePx], tracked for a rebus. */
internal fun squareValueStyle(color: Color, sizePx: Float, weight: FontWeight?, tracked: Boolean, toSp: (Float) -> androidx.compose.ui.unit.TextUnit): TextStyle =
    TextStyle(
        color = color,
        fontSize = toSp(sizePx),
        fontWeight = weight,
        letterSpacing = if (tracked) RebusFace.TRACKING.em else androidx.compose.ui.unit.TextUnit.Unspecified,
    )

/** The measure a board without a cache passes: lay the line out fresh. */
internal fun DrawScope.squareValueMeasure(measurer: TextMeasurer, color: Color, weight: FontWeight?): (String, Float, Boolean) -> TextLayoutResult =
    { line, sizePx, tracked -> measurer.measure(line, squareValueStyle(color, sizePx, weight, tracked) { it.toSp() }) }

/** The ladder on a platform canvas (the kiln's pictures): [paint] centres its text, and its size and
 *  tracking are set here per line, its colour and alpha left as the caller set them. */
internal fun drawFace(canvas: android.graphics.Canvas, value: String, left: Float, top: Float, cell: Float, paint: android.graphics.Paint) =
    setFace(value, cell / RebusFace.CELL, RebusFace.BOARD_CENTRE, paint) { line, x, baseline -> canvas.drawText(line, left + x, top + baseline, paint) }

/** The ladder as an outline about the middle of its letters, in module units (a show's letters, which turn and grow). */
internal fun faceOutline(value: String, paint: android.graphics.Paint): android.graphics.Path {
    val whole = android.graphics.Path()
    val part = android.graphics.Path()
    setFace(value, unit = 1f, centre = 0f, paint) { line, x, baseline ->
        paint.getTextPath(line, 0, line.length, x - RebusFace.CELL / 2f, baseline, part)
        whole.addPath(part)
    }
    return whole
}

/** Every line of [value] with its centre and its baseline from the square's corner, [paint] set to its size. */
private inline fun setFace(value: String, unit: Float, centre: Float, paint: android.graphics.Paint, place: (line: String, x: Float, baseline: Float) -> Unit) {
    val face = RebusFace.of(value, centre = centre)
    if (face.lines.isEmpty()) return
    val tracked = value.length > 1
    paint.letterSpacing = if (tracked) RebusFace.TRACKING else 0f
    paint.textSize = face.size * unit
    if (tracked) {
        val widest = face.lines.maxOf { paint.measureText(it) }
        val room = RebusFace.INK_WIDTH * unit
        if (widest > room) paint.textSize *= room / widest
    }
    val shrink = paint.textSize / (face.size * unit)
    for ((i, line) in face.lines.withIndex()) {
        val capMiddle = face.baselines[i] - face.size * RebusFace.CAP_HEIGHT / 2f
        place(line, face.x * unit, (capMiddle + face.size * shrink * RebusFace.CAP_HEIGHT / 2f) * unit)
    }
}
