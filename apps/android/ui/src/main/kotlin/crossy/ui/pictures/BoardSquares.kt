// The parts of a board that a picture lies between and that never change, as paths in module units down from the grid's
// corner, found once for a puzzle.

package crossy.ui.pictures

import android.graphics.Path
import android.graphics.RectF
import crossy.boards.ArtFrame
import crossy.boards.SquareGrid
import crossy.boards.SquaresKept
import crossy.ui.GridGeometry
import crossy.ui.GridModule

internal class BoardSquares(val geometry: GridGeometry) {
    val grid = SquareGrid(geometry.cols, geometry.rows)
    val bounds = RectF(0f, 0f, geometry.cols * GridModule.UNIT, geometry.rows * GridModule.UNIT)
    private val open = squares { it !in geometry.blocks }
    private val black = squares { it in geometry.blocks }

    /** The lines of the open squares. A picture runs over black ones that touch as over one. */
    val lines = Path().also(::ruleLines)

    fun path(kept: SquaresKept): Path = if (kept == SquaresKept.OPEN) open else black

    fun square(cell: Int): RectF = squareAt(column = cell % geometry.cols, row = cell / geometry.cols)

    private fun squares(isWanted: (Int) -> Boolean) = Path().apply {
        for (cell in 0 until geometry.cellCount) if (isWanted(cell)) addRect(square(cell), Path.Direction.CW)
    }

    private fun ruleLines(path: Path) {
        val (rows, cols) = geometry.rows to geometry.cols
        fun isOpen(row: Int, col: Int) = row in 0 until rows && col in 0 until cols && row * cols + col !in geometry.blocks

        /** One line for each run of edges. */
        fun rule(along: Int, isEdge: (Int) -> Boolean, toward: Path.(Int, Path.(Float, Float) -> Unit) -> Unit) {
            for (at in 0 until along) {
                if (!isEdge(at)) continue
                if (at == 0 || !isEdge(at - 1)) path.toward(at, Path::moveTo)
                if (at == along - 1 || !isEdge(at + 1)) path.toward(at + 1, Path::lineTo)
            }
        }
        for (row in 0..rows) rule(cols, { isOpen(row - 1, it) || isOpen(row, it) }) { at, go -> go(at * GridModule.UNIT, row * GridModule.UNIT) }
        for (col in 0..cols) rule(rows, { isOpen(it, col - 1) || isOpen(it, col) }) { at, go -> go(col * GridModule.UNIT, at * GridModule.UNIT) }
    }
}

/** The square at a place, on the grid or past it. */
internal fun squareAt(column: Int, row: Int): RectF {
    val (x, y) = column * GridModule.UNIT to row * GridModule.UNIT
    return RectF(x, y, x + GridModule.UNIT, y + GridModule.UNIT)
}

/** In module units. */
internal val ArtFrame.rect: RectF
    get() = RectF(
        (x * GridModule.UNIT).toFloat(), (y * GridModule.UNIT).toFloat(), ((x + w) * GridModule.UNIT).toFloat(), ((y + h) * GridModule.UNIT).toFloat(),
    )

/** Whether any of it is on the grid. */
internal fun ArtFrame.isOn(grid: SquareGrid): Boolean = x < grid.cols && y < grid.rows && x + w > 0 && y + h > 0
