// The board's own lines, numbers and letters as an ending is drawn between them: as outlines, found once, so that a frame
// of it sets no type. Some of its letters a strip does something to (PROTOCOL.md section 12, "A strip of boards"): one
// that shines is lit from behind, as paper over a lamp, and stands in the middle of its square; one that leaves sinks
// into it. The twin of apps/web/src/art/ending/letters.ts.

package crossy.ui.ending

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import crossy.boards.BoardMoment
import crossy.boards.SquareAt
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.WrittenOutlines
import crossy.ui.pictures.asOne
import crossy.ui.pictures.saved
import crossy.ui.pictures.solid

/** [moving] are the squares whose letters leave or shine at some time. */
internal class WrittenBoard(private val squares: BoardSquares, solved: SolvedBoard, private val moving: Set<Int>, val ground: GridGround) {
    private val geometry = squares.geometry
    private val numbers = WrittenOutlines.numbers(geometry)
    private val circles = rings(geometry.circles - geometry.shadedCircles)
    private val shades = rings(geometry.shadedCircles)

    /** Each letter about the corner of its own square. */
    private val letters: Map<Int, Path> = solved.letters.mapValues { (cell, value) -> WrittenOutlines.letter(value, ground.glyphWeight, solved.hands[cell]) }

    /** Those that nothing is ever done to, where they stand. */
    private val rest = Path().apply {
        for ((cell, letter) in letters) if (cell !in moving) squares.square(cell).let { addPath(letter, it.left, it.top) }
    }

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
                halo.alpha = crossy.ui.pictures.alpha(one.p * (0.34 + 0.3 * moment.dark))
                drawCircle(MIDDLE, MIDDLE, far, halo)
            }
        }
    }

    /** A rim of the square's own colour round all that is written, for a board with a picture on it. Over a strip each
     *  square holds back what its letter needs instead. */
    fun rims(canvas: Canvas) {
        val paper = ground.board.cell.solid()
        canvas.saved {
            translate(0f, GridModule.NUMBER_BASELINE)
            stroke(numbers, paper, WrittenOutlines.NUMBER_RIM)
        }
        canvas.stroke(rest, paper, WrittenOutlines.LETTER_RIM)
    }

    /** The lines, the numbers and the letters, and those of its letters that leave or shine. */
    fun written(canvas: Canvas, moment: BoardMoment) {
        // How much is left of all this in the dark.
        val seen = 1 - 0.78 * moment.dark
        val board = ground.board
        canvas.fill(shades, board.number.solid(GridModule.SHADE_ALPHA * seen))
        canvas.stroke(squares.lines, board.gridLine.solid(seen), GridModule.HAIRLINE)
        canvas.stroke(circles, board.number.solid(seen), GridModule.CIRCLE_STROKE)
        canvas.saved {
            translate(0f, GridModule.NUMBER_BASELINE)
            fill(numbers, board.number.solid(seen))
        }
        canvas.fill(rest, ground.tokens.ink.solid(seen))
        val shining = moment.lit.associateBy { it.cell }
        val gone = moment.gone.associate { it.cell to it.p }
        for (cell in moving) if (cell !in shining) letters[cell]?.let { canvas.leaving(cell, it, gone[cell] ?: 0.0, seen) }
        for (one in moment.lit) canvas.shining(one, seen)
        val half = GridModule.FRAME_STROKE / 2
        canvas.drawRect(half, half, squares.bounds.right - half, squares.bounds.bottom - half, line.of(board.gridLine.solid(seen), GridModule.FRAME_STROKE))
    }

    private fun Canvas.leaving(cell: Int, letter: Path, p: Double, seen: Double) {
        if (p >= 1) return
        inSquare(cell) {
            val size = (1 - 0.8 * p).toFloat()
            translate(MIDDLE, MIDDLE + (3 * p).toFloat())
            // Each turns a little as it goes, and no two that touch turn alike.
            rotate((if (cell % 2 == 0) 1 else -1) * Math.toDegrees(p / 2).toFloat())
            scale(size, size)
            translate(-MIDDLE, -MIDDLE)
            fill(letter, ground.tokens.ink.solid(seen * (1 - p * p)))
        }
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

        const val MIDDLE = GridModule.UNIT / 2
        const val INSET = 0.3f
        val SQUARE = android.graphics.RectF(0f, 0f, GridModule.UNIT, GridModule.UNIT)

        /** From where a letter stands, under its number, to the middle of its square. */
        const val TO_MIDDLE = -2.5
    }
}
