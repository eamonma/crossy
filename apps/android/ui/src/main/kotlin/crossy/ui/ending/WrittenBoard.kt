// The board's own lines, numbers and letters as an ending is drawn between them: drawn once into pictures, so that a frame
// of it sets no type and fills no outline of it. Some of its letters a strip does something to (PROTOCOL.md section 12, "A strip of boards"): one
// that shines is lit from behind, as paper over a lamp, and stands in the middle of its square; one that leaves sinks
// into it. The twin of apps/web/src/art/ending/letters.ts.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import crossy.boards.BoardMoment
import crossy.boards.SquareAt
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.SquareCanvas
import crossy.ui.pictures.WrittenOutlines
import crossy.ui.pictures.alpha
import crossy.ui.pictures.asOne
import crossy.ui.pictures.saved
import crossy.ui.pictures.solid
import kotlin.math.roundToInt

/** [moving] are the squares whose letters leave or shine at some time. What nothing is ever done to is drawn once, and
 *  [isRimmed] puts a rim of the squares' own colour round it, for a board with a picture on it: over a strip each square
 *  holds back what its letter needs instead. */
internal class WrittenBoard(
    private val squares: BoardSquares, solved: SolvedBoard, private val moving: Set<Int>, private val ground: GridGround,
    isRimmed: Boolean = false,
) {
    private val geometry = squares.geometry

    /** Those of its letters that leave or shine, each about the corner of its own square. */
    private val letters: Map<Int, Path> = solved.outlines { it in moving }

    /** Those of them that were written by hand, which may reach out of their squares. */
    private val hands: Set<Int> = letters.keys intersect solved.hands.keys

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
    }
    private val lamp = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = glow(intArrayOf(solid(HEART), solid(PAPER), solid(EDGE)), floatArrayOf(0f, 0.5f, 1f), from = 2f, to = 26f)
    }
    private val halo = Paint(Paint.ANTI_ALIAS_FLAG)
    private var haloReach = 0f
    private val picture = Paint(Paint.FILTER_BITMAP_FLAG)

    /** The lines, the numbers, and the letters that nothing is ever done to. */
    private val still: Bitmap = drawn(solved.closest) { drawStill(solved.outlines { it !in moving }, isRimmed) }

    /** The printed others as they stand before anything is, each to be moved as a picture, where there are any. */
    private val loose: Bitmap? = (letters - hands).takeIf { it.isNotEmpty() }?.let { printed -> drawn(solved.closest) { fill(placed(printed), ground.tokens.ink.solid()) } }

    private fun SolvedBoard.outlines(which: (Int) -> Boolean): Map<Int, Path> =
        letters.filterKeys(which).mapValues { (cell, value) -> WrittenOutlines.letter(value, ground.glyphWeight, hands[cell]) }

    private inline fun drawn(closest: Int, draw: Canvas.() -> Unit): Bitmap =
        SquareCanvas(squares.bounds, (closest * FINER).roundToInt()).also { it.canvas.draw() }.bitmap.apply { prepareToDraw() }

    private fun placed(letters: Map<Int, Path>) = Path().apply {
        for ((cell, letter) in letters) squares.square(cell).let { addPath(letter, it.left, it.top) }
    }

    private fun Canvas.drawStill(letters: Map<Int, Path>, isRimmed: Boolean) {
        val (board, paper) = ground.board to ground.board.cell.solid()
        val numbers = WrittenOutlines.numbers(geometry).apply { offset(0f, GridModule.NUMBER_BASELINE) }
        val rest = placed(letters)
        if (isRimmed) {
            stroke(numbers, paper, WrittenOutlines.NUMBER_RIM)
            stroke(rest, paper, WrittenOutlines.LETTER_RIM)
        }
        fill(rings(geometry.shadedCircles), board.number.solid(GridModule.SHADE_ALPHA.toDouble()))
        stroke(squares.lines, board.gridLine.solid(), GridModule.HAIRLINE)
        stroke(rings(geometry.circles - geometry.shadedCircles), board.number.solid(), GridModule.CIRCLE_STROKE)
        fill(numbers, board.number.solid())
        fill(rest, ground.tokens.ink.solid())
        val half = GridModule.FRAME_STROKE / 2
        drawRect(half, half, squares.bounds.right - half, squares.bounds.bottom - half, line.of(board.gridLine.solid(), GridModule.FRAME_STROKE))
    }

    /** Under the lines: the light that falls round a letter that shines, farther when the board is dark. */
    fun light(canvas: Canvas, moment: BoardMoment) {
        if (moment.lit.isEmpty()) return
        val far = (GridModule.UNIT * (1.5 + 0.9 * moment.dark)).toFloat()
        if (far != haloReach) {
            halo.shader = glow(intArrayOf(solid(0xFFB048), solid(0xFF9E3C, 0.3), solid(0xFF9E3C, 0.0)), floatArrayOf(0f, 0.45f, 1f), from = GridModule.UNIT * 0.3f, to = far)
            haloReach = far
        }
        canvas.saved {
            // On the squares alone: a phone's page is right beside them, and is no part of the board.
            clipRect(squares.bounds)
            for (one in moment.lit) inSquare(one.cell) {
                halo.alpha = alpha(one.p * (0.34 + 0.3 * moment.dark))
                drawCircle(MIDDLE, MIDDLE, far, halo)
            }
        }
    }

    /** The lines, the numbers and the letters, and those of its letters that leave or shine. */
    fun written(canvas: Canvas, moment: BoardMoment) {
        // How much is left of all this in the dark.
        val seen = 1 - 0.78 * moment.dark
        canvas.drawBitmap(still, null, squares.bounds, picture.apply { alpha = alpha(seen) })
        val shining = moment.lit.associateBy { it.cell }
        val gone = moment.gone.associate { it.cell to it.p }
        for (cell in moving) if (cell !in shining) canvas.leaving(cell, gone[cell] ?: 0.0, seen)
        for (one in moment.lit) canvas.shining(one, seen)
    }

    private fun Canvas.leaving(cell: Int, p: Double, seen: Double) {
        val letter = letters[cell] ?: return
        if (p >= 1) return
        inSquare(cell) {
            val size = (1 - 0.8 * p).toFloat()
            translate(MIDDLE, MIDDLE + (3 * p).toFloat())
            // Each turns a little as it goes, and no two that touch turn alike.
            rotate((if (cell % 2 == 0) 1 else -1) * Math.toDegrees(p / 2).toFloat())
            scale(size, size)
            translate(-MIDDLE, -MIDDLE)
            val left = seen * (1 - p * p)
            if (loose == null || cell in hands) fill(letter, ground.tokens.ink.solid(left))
            else drawBitmap(loose, loose.square(cell), SQUARE, picture.apply { alpha = alpha(left) })
        }
    }

    private fun Bitmap.square(cell: Int): Rect {
        val side = width / geometry.cols
        val (left, top) = cell % geometry.cols * side to cell / geometry.cols * side
        return Rect(left, top, left + side, top + side)
    }

    private fun Canvas.shining(one: SquareAt, seen: Double) {
        val letter = letters[one.cell] ?: return
        val light = (1.6 * one.p).coerceAtMost(1.0)
        inSquare(one.cell) {
            if (light < 1) fill(letter, ground.tokens.ink.solid(seen))
            asOne(light, SQUARE) {
                // Inside the lines, which stay.
                drawRect(INSET, INSET, GridModule.UNIT - INSET, GridModule.UNIT - INSET, lamp)
                translate(0f, (TO_MIDDLE * one.p).toFloat())
                fill(letter, solid(INK))
            }
        }
    }

    // MARK: On the canvas

    private inline fun Canvas.inSquare(cell: Int, draw: Canvas.() -> Unit) = saved {
        squares.square(cell).let { translate(it.left, it.top) }
        draw()
    }

    private fun Canvas.fill(path: Path, color: Int) = drawPath(path, fill.apply { this.color = color })
    private fun Canvas.stroke(path: Path, color: Int, width: Float) = drawPath(path, line.of(color, width))
    private fun Paint.of(color: Int, width: Float) = apply {
        this.color = color
        strokeWidth = width
    }

    private fun rings(cells: Set<Int>) = Path().apply {
        for (cell in cells) if (cell !in geometry.blocks) squares.square(cell).let { addCircle(it.centerX(), it.centerY(), GridModule.CIRCLE_RADIUS, Path.Direction.CW) }
    }

    /** Light about the middle of a square, whole up to [from] and gone to its last colour at [to]. */
    private fun glow(colors: IntArray, stops: FloatArray, from: Float, to: Float) =
        RadialGradient(MIDDLE, MIDDLE, to, colors, FloatArray(stops.size) { (from + (to - from) * stops[it]) / to }, Shader.TileMode.CLAMP)

    private companion object {
        /** The lamp, by day and by night alike: paper where it is brightest, and the gold of the brand at its edge. */
        const val HEART = 0xFFF3CF
        const val PAPER = 0xFFDC8C
        const val EDGE = 0xF2AC45
        const val INK = 0x2A1C04

        /** Type is drawn this much finer than the screen shows it, so that it stays sharp while the board stands back. */
        const val FINER = 1.5f

        const val MIDDLE = GridModule.UNIT / 2
        const val INSET = 0.3f
        val SQUARE = RectF(0f, 0f, GridModule.UNIT, GridModule.UNIT)

        /** From where a letter stands, under its number, to the middle of its square. */
        const val TO_MIDDLE = -2.5
    }
}
