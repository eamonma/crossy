// The solved board under a show: all of it at rest, once, and then single squares as the board has them with nobody on
// them. It is the room's own plain board (CrossyGrid), line for line and in its order, so nothing jumps as a show begins.
// In module units, down from the grid's corner.

package crossy.ui.show

import android.graphics.Canvas
import android.graphics.Path
import android.graphics.RectF
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.GridModule.UNIT
import crossy.ui.pictures.WrittenOutlines
import crossy.ui.pictures.saved

/** What a square holds, as an outline about its own middle, since it may turn and grow. At rest that is [low] module units
 *  under the middle of the square: print stands clear of the number, and a hand where it was written. */
internal class ShowLetter(val outline: Path, val low: Float)

internal class ShowSquares(private val geometry: GridGeometry, private val letters: Map<Int, ShowLetter>, private val ground: GridGround) {
    private val pen = ShowPen()
    private val cell = ground.board.cell.argb
    private val line = ground.board.gridLine.argb
    private val number = ground.board.number.argb
    private val rect = RectF()
    private val width = geometry.cols * UNIT
    private val height = geometry.rows * UNIT

    /** Each from the left side of its square, and up from its own foot. */
    private val numbers: Map<Int, Path> = run {
        val type = WrittenOutlines.type().apply { textSize = GridModule.NUMBER_FONT_SIZE }
        geometry.numbers.filterKeys { it !in geometry.blocks }.mapValues { (_, number) ->
            val said = number.toString()
            Path().also { type.getTextPath(said, 0, said.length, GridModule.NUMBER_LEADING, 0f, it) }
        }
    }

    /** All of it as it was solved. */
    fun rest(canvas: Canvas, place: ShowPlace) {
        canvas.drawRect(0f, 0f, width, height, pen.filling(cell))
        for (block in geometry.blocks) canvas.drawRect(square(block), pen.filling(ground.board.block.argb))
        for (column in 0..geometry.cols) canvas.drawLine(column * UNIT, 0f, column * UNIT, height, pen.drawing(line, place.hairline))
        for (row in 0..geometry.rows) canvas.drawLine(0f, row * UNIT, width, row * UNIT, pen.drawing(line, place.hairline))
        canvas.drawRect(0f, 0f, width, height, pen.drawing(line, GridModule.FRAME_STROKE))
        for (one in 0 until geometry.cellCount) {
            if (one in geometry.blocks) continue
            printed(canvas, place, one, counts = 1.0)
            val letter = letters[one] ?: continue
            val at = square(one)
            canvas.saved {
                translate(at.centerX(), at.centerY() + letter.low)
                drawPath(letter.outline, pen.filling(ground.tokens.ink.argb))
            }
        }
    }

    fun paper(canvas: Canvas, square: ShowMoment.Square) =
        canvas.drawRect(square(square.cell), pen.filling(square.paper?.let(ShowPen::color) ?: cell))

    /** The lines round a square, and as much of the board's frame as stands over it. */
    fun lines(canvas: Canvas, place: ShowPlace, cell: Int) {
        val at = square(cell)
        canvas.drawRect(at, pen.drawing(line, place.hairline))
        val frame = GridModule.FRAME_STROKE / 2
        val paint = pen.filling(line)
        if (cell < geometry.cols) canvas.drawRect(at.left, at.top, at.right, at.top + frame, paint)
        if (cell >= geometry.cellCount - geometry.cols) canvas.drawRect(at.left, at.bottom - frame, at.right, at.bottom, paint)
        if (cell % geometry.cols == 0) canvas.drawRect(at.left, at.top, at.left + frame, at.bottom, paint)
        if (cell % geometry.cols == geometry.cols - 1) canvas.drawRect(at.right - frame, at.top, at.right, at.bottom, paint)
    }

    /** What is printed on a square whoever stands on it. [counts] is how much of its number is seen. */
    fun printed(canvas: Canvas, place: ShowPlace, cell: Int, counts: Double) {
        val at = square(cell)
        if (cell in geometry.shadedCircles) {
            canvas.drawCircle(at.centerX(), at.centerY(), GridModule.CIRCLE_RADIUS, pen.filling(ground.tokens.ink.argb, GridModule.SHADE_ALPHA.toDouble()))
        }
        if (cell in geometry.circles) canvas.drawCircle(at.centerX(), at.centerY(), GridModule.CIRCLE_RADIUS, pen.drawing(number, place.ring))
        val count = numbers[cell] ?: return
        canvas.saved {
            translate(at.left, at.top + place.numberFoot)
            drawPath(count, pen.filling(number, counts))
        }
    }

    /** The one rectangle there is, put where [cell] is. */
    private fun square(cell: Int): RectF = rect.apply {
        left = cell % geometry.cols * UNIT
        top = cell / geometry.cols * UNIT
        right = left + UNIT
        bottom = top + UNIT
    }
}
