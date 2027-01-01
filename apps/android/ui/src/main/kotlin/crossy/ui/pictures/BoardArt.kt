// What the board draws where its puzzle is dressed (PROTOCOL.md section 12, "A picture on the board"), under everything
// that says something. CrossyGrid lays it in place of the bare squares and their lines.

package crossy.ui.pictures

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import crossy.ui.GridGround
import crossy.ui.GridModule

class BoardArt internal constructor(
    private val sheets: BoardSheets,
    private val squares: BoardSquares,
    /** Each square holds back what ink needs, so only the fainter pencil stands on a rim. */
    internal val isDrawn: Boolean,
) {
    private val numbers = WrittenOutlines.numbers(squares.geometry)
    private val picture = Paint(Paint.FILTER_BITMAP_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
    }

    /** The squares and all that is drawn on them, and a rim of the squares' own colour round what is written. The
     *  canvas is in module units, [scale] pixels to each. [letters] are the rows of [LetterRims] to be seen, this
     *  [solid], and [numberFoot] is how far under the top of its square a number stands. */
    internal fun lay(canvas: Canvas, ground: GridGround, scale: Float, letters: List<Path>, solid: Float, numberFoot: Float) {
        canvas.drawBitmap(sheets.sheet(GridModule.UNIT * scale), null, sheets.frame, picture)
        canvas.saved {
            translate(0f, numberFoot)
            drawPath(numbers, line.of(ground.board.cell.solid(), WrittenOutlines.NUMBER_RIM))
        }
        line.of(ground.board.cell.solid(solid.toDouble()), WrittenOutlines.LETTER_RIM)
        for (row in letters) canvas.drawPath(row, line)
    }

    /** The lines of the open squares, [width] module units wide. */
    internal fun rule(canvas: Canvas, ground: GridGround, width: Float) =
        canvas.drawPath(squares.lines, line.of(ground.board.gridLine.solid(), width))

    private fun Paint.of(color: Int, width: Float) = apply {
        this.color = color
        strokeWidth = width
    }
}
