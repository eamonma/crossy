// What the board draws where its puzzle is dressed (PROTOCOL.md section 12, "A picture on the board"), under everything
// that says something. CrossyGrid lays it in place of the bare squares and their lines.

package crossy.ui.pictures

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.PastSeen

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

    /** The squares and all that is drawn on them, on and past the grid. The canvas is in module units, [scale] pixels to
     *  each. [past] is how solid what passes each side is, and [drawnIn] how far that is drawn in to the grid's edge, 0
     *  to 1: everyone stands there when the board has stepped back (around/). */
    internal fun lay(canvas: Canvas, scale: Float, past: PastSeen, drawnIn: Float) {
        val sheet = sheets.sheet(GridModule.UNIT * scale)
        val (grid, all) = squares.bounds to sheets.frame
        fun drawnIn(edge: Float, past: Float) = past + (edge - past) * drawnIn
        val out = RectF(drawnIn(grid.left, all.left), drawnIn(grid.top, all.top), drawnIn(grid.right, all.right), drawnIn(grid.bottom, all.bottom))
        fun part(band: RectF, see: Float) {
            if (see <= 0 || !band.intersect(out)) return
            canvas.saved {
                clipRect(band)
                drawBitmap(sheet, null, all, picture.apply { alpha = alpha(see.toDouble()) })
            }
        }
        part(RectF(grid), 1f)
        part(RectF(all.left, all.top, all.right, grid.top), past.top)
        part(RectF(all.left, grid.bottom, all.right, all.bottom), past.bottom)
        part(RectF(all.left, grid.top, grid.left, grid.bottom), past.left)
        part(RectF(grid.right, grid.top, all.right, grid.bottom), past.right)
    }

    /** A rim of the squares' own colour round what is written. [letters] are the rows of [LetterRims] to be seen, this
     *  [solid], and [numberFoot] is how far under the top of its square a number stands. */
    internal fun rim(canvas: Canvas, ground: GridGround, letters: List<Path>, solid: Float, numberFoot: Float) {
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
